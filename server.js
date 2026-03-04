require('dotenv').config();
const express = require('express');
const cors = require('cors');
const session = require('express-session');
const multer = require('multer');
const { logProcess } = require('./logger');

const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

// ... existing agents ...
const screenshotAgent = require('./screenshot.fetch');
const aiAgent = require('./ai.analyze');
const discordAgent = require('./discord.news');
const firebaseAgent = require('./firebase.store');
const htmlAgent = require('./html.fetch');
const rssAgent = require('./rss.fetch');
const discordAuth = require('./auth.discord');
const cronScheduler = require('./cron.scheduler');

const app = express();
const PORT = process.env.PORT || 3000;

// Security & Performance Middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https://platform.twitter.com", "https://cdn.jsdelivr.net", "https://cdn.tailwindcss.com", "https://www.gstatic.com", "https://s3.tradingview.com"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],

            fontSrc: ["'self'", "https://fonts.gstatic.com"],
            imgSrc: ["'self'", "data:", "https:", "blob:"],
            mediaSrc: ["'self'", "https:", "data:", "blob:"],
            frameSrc: ["'self'", "https://platform.twitter.com", "https://syndication.twitter.com", "https://www.youtube.com", "https://youtube.com", "https://www.youtube-nocookie.com", "https://www.tiktok.com", "https://s.tradingview.com", "https://www.tradingview.com"],
            childSrc: ["'self'", "https://www.youtube.com", "https://youtube.com", "https://www.youtube-nocookie.com", "https://platform.twitter.com", "https://www.tiktok.com"],
            connectSrc: ["'self'", "https://discord.com", "https://firestore.googleapis.com", "https://*.firebaseio.com", "wss://*.firebaseio.com", "https://www.gstatic.com", "https://fetch-html.tienqnguyen95.workers.dev", "https://s.tradingview.com", "https://s3.tradingview.com"],
        },
    },
}));
app.use(compression());

// Rate Limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // Limit each IP to 1000 requests per windowMs
    message: "Too many requests from this IP, please try again later."
});
app.use(limiter);

// Configure multer for in-memory image uploads (up to 5 images)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/bmp', 'image/svg+xml'];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only PNG, JPEG, GIF, WebP, BMP, and SVG allowed.'));
        }
    }
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

// Cache static assets (1 day)
// Serve static files (No caching for development)
app.use(express.static('public', {
    maxAge: 0, // Disable caching to ensure updates are seen immediately
    etag: false
}));

// API Cache for heavier endpoints (Tickers/Tags)
const cache = {
    tickers: { data: null, expires: 0 },
    tags: { data: null, expires: 0 }
};

const CACHE_duration = 5 * 60 * 1000; // 5 minutes

// Session middleware
app.use(session({
    secret: process.env.SESSION_SECRET || 'archangel-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: process.env.NODE_ENV === 'production', maxAge: 24 * 60 * 60 * 1000 } // 24 hours
}));

// Admin Bypass Middleware
app.use((req, res, next) => {
    if (req.query.admin === 'ON') {
        req.session.user = {
            id: 'admin-bypass',
            username: 'SYSTEM ADMIN',
            discriminator: '0000',
            avatar: 'https://cdn.discordapp.com/embed/avatars/0.png',
            admin: true
        };
        console.log('Admin bypass activated for session');
    }
    next();
});

// ========== CRON JOB MANAGEMENT API ==========
app.get('/api/cron', (req, res) => {
    res.json({ status: 'success', data: cronScheduler.getAllJobs() });
});

app.post('/api/cron', (req, res) => {
    try {
        const job = cronScheduler.addJob(req.body);
        res.json({ status: 'success', data: job });
    } catch (error) {
        res.status(400).json({ status: 'error', message: error.message });
    }
});

app.put('/api/cron/:id', (req, res) => {
    try {
        const job = cronScheduler.updateJob(req.params.id, req.body);
        if (job) res.json({ status: 'success', data: job });
        else res.status(404).json({ status: 'error', message: 'Job not found' });
    } catch (error) {
        res.status(400).json({ status: 'error', message: error.message });
    }
});

app.delete('/api/cron/:id', (req, res) => {
    const job = cronScheduler.deleteJob(req.params.id);
    if (job) res.json({ status: 'success', data: job });
    else res.status(404).json({ status: 'error', message: 'Job not found' });
});

app.post('/api/cron/:id/run', async (req, res) => {
    try {
        const result = await cronScheduler.runJob(req.params.id);
        if (result) res.json(result);
        else res.status(404).json({ status: 'error', message: 'Job not found' });
    } catch (error) {
        res.status(500).json({ status: 'error', message: error.message });
    }
});

app.post('/api/cron/:id/toggle', (req, res) => {
    const job = cronScheduler.toggleJob(req.params.id);
    if (job) res.json({ status: 'success', data: job });
    else res.status(404).json({ status: 'error', message: 'Job not found' });
});

// Stores recent events for local UI fallback
let recentEvents = [];

// ========== EXTERNAL API ENDPOINT WITH KEY AUTHENTICATION ==========
/**
 * POST /api/external/post
 * External endpoint for posting data to the database with API key authentication.
 * Required: API key configured in environment in header or body
 * Body format: JSON with type, message, and optional fields
 */
app.post('/api/external/post', async (req, res) => {
    // Check API key from header or body
    const apiKey = req.headers['x-api-key'] || req.body.apiKey;

    if (!process.env.API_KEY || apiKey !== process.env.API_KEY) {
        logProcess('EXTERNAL_POST', { ip: req.ip }, 'Invalid API key', 'ERROR');
        return res.status(401).json({
            status: 'error',
            message: 'Invalid API key'
        });
    }

    const { type, message, imageUrl, tags, tickers, metadata, username } = req.body;

    // Validate required fields
    if (!type || !message) {
        return res.status(400).json({
            status: 'error',
            message: 'Missing required fields: type and message are required'
        });
    }

    logProcess('EXTERNAL_POST', { type, username: username || 'External API' }, 'Processing external post...', 'INFO');

    try {
        // Store the data to Firebase
        const result = await firebaseAgent.store({
            type: type,
            analysis: message,
            screenshotUrl: imageUrl || null,
            metadata: metadata || {},
            source: 'external_api',
            author: username || 'External API',
            timestamp: new Date().toISOString()
        });

        // Store tags if provided
        if (tags && Array.isArray(tags) && tags.length > 0 && result.id) {
            await firebaseAgent.storeTags(tags, result.id, result.type);
            result.tags = tags;
        }

        // Store tickers if provided, or extract from message
        if (tickers && Array.isArray(tickers) && tickers.length > 0 && result.id) {
            // Manually provided tickers
            await firebaseAgent.storeTags(tickers, result.id, result.type);
            result.tickers = tickers;
        } else if (result.analysis && result.id) {
            // Auto-extract tickers from message
            const extractedTickers = await firebaseAgent.storeTickers(result.analysis, result.id, result.type);
            if (extractedTickers.length > 0) {
                result.tickers = extractedTickers;
            }
        }

        // Add to local cache for non-Firebase UI
        recentEvents.unshift({ ...result, createdAt: { seconds: Math.floor(Date.now() / 1000) } });
        if (recentEvents.length > 20) recentEvents.pop();

        logProcess('EXTERNAL_POST', { type, id: result.id }, 'Post stored successfully', 'SUCCESS');

        res.json({
            status: 'success',
            data: result,
            message: 'Data posted successfully'
        });

    } catch (error) {
        logProcess('EXTERNAL_POST', { type }, error.message, 'ERROR');
        res.status(500).json({
            status: 'error',
            message: error.message
        });
    }
});

// ========== EXTERNAL API: GET MESSAGES WITH FILTERS ==========
/**
 * GET /api/external/messages
 * Retrieve recent messages with optional filtering
 * Query params: tag, ticker, keyword, limit (max 20)
 */
app.get('/api/external/messages', async (req, res) => {
    // Check API key from header or query
    const apiKey = req.headers['x-api-key'] || req.query.apiKey;

    if (!process.env.API_KEY || apiKey !== process.env.API_KEY) {
        logProcess('EXTERNAL_GET', { ip: req.ip }, 'Invalid API key', 'ERROR');
        return res.status(401).json({
            status: 'error',
            message: 'Invalid API key'
        });
    }

    const { tag, ticker, keyword, limit } = req.query;

    logProcess('EXTERNAL_GET', { tag, ticker, keyword, limit }, 'Retrieving messages...', 'INFO');

    try {
        const messages = await firebaseAgent.getMessages({
            tag,
            ticker,
            keyword,
            limit: limit ? parseInt(limit) : 20
        });

        res.json({
            status: 'success',
            count: messages.length,
            data: messages
        });
    } catch (error) {
        logProcess('EXTERNAL_GET', { tag, ticker, keyword }, error.message, 'ERROR');
        res.status(500).json({
            status: 'error',
            message: error.message
        });
    }
});

// ========== SKYNET INTELLIGENCE API ==========
// ========== OLD ROUTE REMOVED ==========

// ========== SKYNET INTELLIGENCE API (Moved Up) ==========
app.post('/api/skynet/post', async (req, res) => {
    const apiKey = req.headers['x-api-key'] || req.body.apiKey;

    if (!process.env.API_KEY || apiKey !== process.env.API_KEY) {
        logProcess('SKYNET_POST', { ip: req.ip }, 'Invalid API key', 'ERROR');
        return res.status(401).json({ status: 'error', message: 'Invalid API key' });
    }

    const { message, metadata, source } = req.body;

    if (!message) {
        return res.status(400).json({ status: 'error', message: 'Missing required field: message' });
    }

    logProcess('SKYNET_POST', { source: source || 'external' }, 'Processing SKYNET intelligence...', 'INFO');

    try {
        const result = await firebaseAgent.storeSkynetMessage({
            message,
            metadata: metadata || {},
            source: source || 'external_analysis',
            timestamp: new Date().toISOString()
        });

        res.json({ status: 'success', data: result, message: 'SKYNET intelligence received' });
    } catch (error) {
        logProcess('SKYNET_POST', {}, error.message, 'ERROR');
        res.status(500).json({ status: 'error', message: error.message });
    }
});

app.get('/api/skynet/messages', async (req, res) => {
    try {
        const limit = req.query.limit ? parseInt(req.query.limit) : 10;
        const messages = await firebaseAgent.getSkynetMessages(Math.min(limit, 50));

        res.json({ status: 'success', count: messages.length, data: messages });
    } catch (error) {
        logProcess('SKYNET_GET', {}, error.message, 'ERROR');
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// ========== TRADING SIGNAL API ==========
app.post('/api/trading-signals', async (req, res) => {
    const apiKey = req.headers['x-api-key'] || req.body.apiKey;

    if (!process.env.API_KEY || apiKey !== process.env.API_KEY) {
        logProcess('SIGNAL_POST', { ip: req.ip }, 'Invalid API key', 'ERROR');
        return res.status(401).json({ status: 'error', message: 'Invalid API key' });
    }

    const { signal, ticker, price, entry, pnl, metadata } = req.body;

    if (!signal || !ticker) {
        return res.status(400).json({ status: 'error', message: 'Missing required fields: signal and ticker' });
    }

    logProcess('SIGNAL_POST', { ticker, signal }, 'Processing start...', 'INFO');

    try {
        const result = await firebaseAgent.storeTradingSignal({
            signal,
            ticker,
            price: price || null,
            entry: entry || null,
            pnl: pnl || null,
            metadata: metadata || {},
            source: 'external_algo',
            createdAt: new Date().toISOString()
        });

        // Invalidate cache if needed (though signals might be separate from main feed)

        res.json({ status: 'success', data: result, message: 'Trading signal received' });
    } catch (error) {
        logProcess('SIGNAL_POST', {}, error.message, 'ERROR');
        res.status(500).json({ status: 'error', message: error.message });
    }
});

app.get('/api/trading-signals', async (req, res) => {
    try {
        const limit = req.query.limit ? parseInt(req.query.limit) : 10;
        const signals = await firebaseAgent.getTradingSignals(Math.min(limit, 50));

        res.json({ status: 'success', count: signals.length, data: signals });
    } catch (error) {
        logProcess('SIGNAL_GET', {}, error.message, 'ERROR');
        res.status(500).json({ status: 'error', message: error.message });
    }
});


// ========== EXTERNAL API: DELETE POST (ADMIN ONLY) ==========
/**
 * DELETE /api/external/delete/:postId
 * Delete a post (requires admin session and confirmation key)
 */
app.delete('/api/external/delete/:postId', async (req, res) => {
    const { postId } = req.params;
    const { confirmKey } = req.body;

    // Check if user is admin
    if (!req.session.user || !req.session.user.admin) {
        return res.status(403).json({
            status: 'error',
            message: 'Admin access required. Use ?admin=ON to enable admin mode.'
        });
    }

    // Verify confirmation key
    if (!process.env.CONFIRM_KEY || confirmKey !== process.env.CONFIRM_KEY) {
        return res.status(401).json({
            status: 'error',
            message: 'Invalid confirmation key'
        });
    }

    logProcess('EXTERNAL_DELETE', { postId, admin: req.session.user.username }, 'Deleting post...', 'INFO');

    try {
        await firebaseAgent.deletePost(postId);

        // Remove from local cache
        recentEvents = recentEvents.filter(e => e.id !== postId);

        res.json({
            status: 'success',
            message: 'Post deleted successfully',
            postId
        });
    } catch (error) {
        logProcess('EXTERNAL_DELETE', { postId }, error.message, 'ERROR');
        res.status(500).json({
            status: 'error',
            message: error.message
        });
    }
});

app.get('/api/signal', async (req, res) => {
    const { signal, url, prompt, channel_id, tag, regex } = req.query;

    // Parse tags from comma-separated string
    const tags = tag ? tag.split(',').map(t => t.trim()).filter(t => t) : [];

    if (!signal) {
        return res.status(400).json({ error: 'Signal parameter missing' });
    }

    logProcess('SIGNAL_RECEIVED', { signal, url, prompt }, `Starting task... ${prompt ? '(WITH PROMPT: ' + prompt.substring(0, 30) + (prompt.length > 30 ? '...' : '') + ')' : '(NO PROMPT)'}`, 'INFO');

    try {
        let result = null;

        switch (signal) {
            case 'screenshot':
                if (!url) throw new Error('URL is required for screenshot signal');
                const screenshotData = await screenshotAgent.execute(url, prompt);
                const screenshotAnalysis = await aiAgent.execute(screenshotData);
                result = await firebaseAgent.store(screenshotAnalysis);
                break;

            case 'analyze':
                if (!url) throw new Error('URL is required for analyze signal');
                const htmlContent = await htmlAgent.execute(url, regex);
                const analysisData = await aiAgent.execute({
                    type: 'analyze',
                    sourceUrl: url,
                    contentSnippet: htmlContent.substring(0, 10000), // Limit payload for AI
                    prompt: prompt || 'Analyze this site content'
                });
                result = await firebaseAgent.store(analysisData);
                break;

            case 'discord':
                const discordData = await discordAgent.execute(channel_id);
                const lastDiscordId = await firebaseAgent.getLastId('discord_last_msg_id');
                const discordItems = discordData.items || [];
                let newDiscordItems = [];

                if (!lastDiscordId) {
                    // First run: take latest 5
                    newDiscordItems = discordItems.slice(0, 5);
                } else {
                    // Filter: Only messages with ID > lastDiscordId
                    // Note: Discord IDs are chronologically sortable (snowflakes)
                    // Assuming discordItems are sorted latest -> oldest by default from fetch
                    for (const item of discordItems) {
                        if (item.id === lastDiscordId || BigInt(item.id) <= BigInt(lastDiscordId)) {
                            // Stop if we hit an old message
                            // Using BigInt for safe comparison of snowflakes
                            break;
                        }
                        newDiscordItems.push(item);
                    }
                }

                if (newDiscordItems.length > 0) {
                    // Reverse to process oldest -> newest so they appear in order
                    newDiscordItems.reverse();

                    // Process each new message individually or as a batch?
                    // User preference: "same as discord endpoint" usually implies digest, BUT
                    // for real-time chat feel, separate posts are better.
                    // However, to prevent flooding on restart, let's do a digest IF count > 3, else individual?
                    // Let's stick to the current "digest" format but ONLY for new items to match the "RSS" logic 
                    // and keep it consistent unless user specifically asked for individual bubbles.
                    // Actually, the previous implementation did ONE storage call. Let's keep that but only for NEW items.

                    const axios = require('axios');

                    // Pre-fetch embeds for NEW items only
                    for (let item of newDiscordItems) {
                        if (item.tweetUrl) {
                            try {
                                const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(item.tweetUrl)}&omit_script=1&dnt=true&theme=dark`;
                                const response = await axios.get(oembedUrl);
                                item.tweetEmbed = response.data.html;

                                // EXTRACT IMAGE
                                try {
                                    const tweetPage = await axios.get(item.tweetUrl, {
                                        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) width=1024' },
                                        timeout: 3000
                                    });
                                    const match = tweetPage.data.match(/<meta\\s+property="og:image"\\s+content="([^"]+)"/i);
                                    if (match && match[1]) item.tweetImage = match[1];
                                } catch (err) { }
                            } catch (e) { }
                        }
                    }

                    if (prompt) {
                        const discordAnalysis = await aiAgent.execute({
                            type: 'discord_news',
                            items: newDiscordItems,
                            prompt
                        });
                        result = await firebaseAgent.store(discordAnalysis);
                    } else {
                        // Display raw new messages
                        const rawText = newDiscordItems.map(m => `**[${m.author}${m.isBot ? ' (BOT)' : ''}]**: ${m.content}`).join('\n\n');
                        const allEmbeds = newDiscordItems.filter(m => m.tweetEmbed).map(m => m.tweetEmbed).join('\n');
                        const firstTweetImage = newDiscordItems.find(m => m.tweetImage)?.tweetImage;

                        result = await firebaseAgent.store({
                            type: 'discord_news',
                            analysis: rawText,
                            tweetEmbed: allEmbeds,
                            screenshotUrl: firstTweetImage || null,
                            channelName: discordData.channelName,
                            timestamp: new Date().toISOString()
                        });
                    }

                    // Update checkpoint to the NEWEST item (which is now the LAST in our reversed list)
                    const newestItem = newDiscordItems[newDiscordItems.length - 1];
                    await firebaseAgent.setLastId('discord_last_msg_id', newestItem.id);
                    logProcess('DISCORD_PROCESS', { newCount: newDiscordItems.length }, 'New Discord messages posted', 'SUCCESS');

                } else {
                    logProcess('DISCORD_PROCESS', { newCount: 0 }, 'No new Discord messages', 'INFO');
                    return res.json({ status: 'skipped', message: 'No new Discord messages' });
                }
                break;

            case 'raw_content':
                const { img, content } = req.query;
                result = await firebaseAgent.store({
                    type: 'raw',
                    message: content || '',
                    screenshotUrl: img || null,
                    timestamp: new Date().toISOString()
                });
                break;

            case 'rss':
                const rssData = await rssAgent.execute();
                const lastRssGuid = await firebaseAgent.getLastId('rss_last_guid');
                let newRssItems = [];

                if (!lastRssGuid) {
                    // First run: just take the latest 5 to avoid spam
                    newRssItems = rssData.items.slice(0, 5);
                } else {
                    // Filter: find items newer than lastRssGuid
                    // RSS feeds usually have newest first. We iterate until we find the lastGuid.
                    for (const item of rssData.items) {
                        if (item.id === lastRssGuid) break; // Found the checkpoint
                        newRssItems.push(item);
                    }
                }

                if (newRssItems.length > 0) {
                    // Reverse to post oldest -> newest if needed, or just post digest
                    // For RSS, a digest is fine, but let's post a summary of NEW items only
                    const rssAnalysis = newRssItems.map(i => `**[${i.pubDate}] ${i.title}**\n${i.content}`).join('\n\n');

                    result = await firebaseAgent.store({
                        type: 'rss_news',
                        analysis: rssAnalysis,
                        source: rssData.source,
                        timestamp: new Date().toISOString()
                    });

                    // Update checkpoint to the NEWEST item (first in list)
                    await firebaseAgent.setLastId('rss_last_guid', newRssItems[0].id);
                    logProcess('RSS_PROCESS', { newCount: newRssItems.length }, 'New RSS items posted', 'SUCCESS');
                } else {
                    logProcess('RSS_PROCESS', { newCount: 0 }, 'No new RSS items found', 'INFO');
                    // Return a "no-op" result so we don't crash but don't save empty data
                    return res.json({ status: 'skipped', message: 'No new RSS items' });
                }
                break;

            default:
                throw new Error(`Unknown signal: ${signal}`);
        }

        // Store tags if provided
        if (tags.length > 0 && result.id) {
            await firebaseAgent.storeTags(tags, result.id, result.type);
            result.tags = tags;
        }

        // Extract and store tickers from analysis text
        // Extract and store tickers from analysis text
        let contentToScan = result.analysis || result.message || '';

        if (contentToScan && result.id) {
            // Extract Tickers
            const extractedTickers = await firebaseAgent.storeTickers(contentToScan, result.id, result.type);
            if (extractedTickers && extractedTickers.length > 0) {
                result.tickers = extractedTickers;
            }

            // Extract Hashtags
            const extractedHashtags = await firebaseAgent.storeHashtags(contentToScan, result.id, result.type);
            if (extractedHashtags && extractedHashtags.length > 0) {
                if (!result.tags) result.tags = [];
                result.tags = [...result.tags, ...extractedHashtags];
            }
        }

        // Add to local cache for non-Firebase UI
        recentEvents.unshift({ ...result, createdAt: { seconds: Math.floor(Date.now() / 1000) } });
        if (recentEvents.length > 20) recentEvents.pop();

        logProcess('SIGNAL_PROCESSED', { signal, tags: tags.length }, result, 'SUCCESS');
        res.json({ status: 'success', data: result });

    } catch (error) {
        logProcess('SIGNAL_ERROR', { signal }, error.message, 'ERROR');
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// Endpoint for local UI to fetch recent events
app.get('/api/updates', (req, res) => {
    res.json(recentEvents);
});

// Cloud endpoints for tickers and tags
app.get('/api/tickers', async (req, res) => {
    try {
        if (cache.tickers.data && Date.now() < cache.tickers.expires) {
            return res.json({ status: 'success', data: cache.tickers.data, cached: true });
        }

        const tickers = await firebaseAgent.getTickerCloud();

        cache.tickers.data = tickers;
        cache.tickers.expires = Date.now() + CACHE_duration;

        res.json({ status: 'success', data: tickers });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/tags', async (req, res) => {
    try {
        if (cache.tags.data && Date.now() < cache.tags.expires) {
            return res.json({ status: 'success', data: cache.tags.data, cached: true });
        }

        const tags = await firebaseAgent.getTagCloud();

        cache.tags.data = tags;
        cache.tags.expires = Date.now() + CACHE_duration;

        res.json({ status: 'success', data: tags });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ========== AI QUICK CHAT WIDGET ==========
app.post('/api/ai-chat-quick', upload.single('image'), async (req, res) => {
    const { message } = req.body;

    try {
        let aiInput = {
            type: 'quick_chat',
            prompt: message || "Analyze this."
        };

        // 1. Handle Image (Memory)
        if (req.file) {
            const base64Image = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
            aiInput.screenshotUrl = base64Image;
            aiInput.prompt = message || "Analyze this image.";
        }

        // 2. Handle URL in message (only if no image, or alongside?)
        // Let's support URL extraction if message contains http
        const urlMatch = message ? message.match(/(https?:\/\/[^\s]+)/g) : null;
        if (urlMatch && urlMatch[0] && !req.file) {
            const targetUrl = urlMatch[0];
            try {
                // htmlAgent is already required at top level
                const htmlContent = await htmlAgent.execute(targetUrl);
                aiInput.contentSnippet = htmlContent;
                aiInput.prompt = `Analyze this content from ${targetUrl}: ${message}`;
            } catch (e) {
                // Return immediate error if link fetch failed, or proceed with just prompt?
                // User asked: "verified link fetch success or not"
                return res.json({
                    status: 'error',
                    stage: 'fetch_link',
                    message: `Link fetch failed: ${e.message}`,
                    analysis: `⚠️ Could not access ${targetUrl}. Is it a valid link?`
                });
            }
        }

        // 3. Execute AI
        const result = await aiAgent.execute(aiInput);

        res.json({
            status: 'success',
            analysis: result.analysis,
            timestamp: result.timestamp
        });

    } catch (error) {
        logProcess('AI_CHAT_QUICK', {}, error.message, 'ERROR');
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// ========== DISCORD OAUTH ROUTES ==========
app.get('/auth/discord', (req, res) => {
    res.redirect(discordAuth.getAuthUrl());
});

app.get('/auth/discord/callback', async (req, res) => {
    const { code } = req.query;
    if (!code) return res.status(400).send('Missing authorization code');

    try {
        const tokenData = await discordAuth.exchangeCode(code);
        const user = await discordAuth.getUserInfo(tokenData.access_token);
        req.session.user = {
            id: user.id,
            username: user.username,
            avatar: discordAuth.getAvatarUrl(user)
        };
        res.redirect('/');
    } catch (error) {
        logProcess('DISCORD_AUTH', {}, error.message, 'ERROR');
        res.status(500).send('Authentication failed');
    }
});

app.get('/auth/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

app.get('/api/me', (req, res) => {
    if (req.session.user) {
        res.json({ loggedIn: true, user: req.session.user });
    } else {
        res.json({ loggedIn: false });
    }
});

// ========== CHAT & IMAGE ANALYSIS ==========
const fs = require('fs');
const path = require('path');

// Helper to save image and return URL
function saveImage(buffer, mimetype) {
    const ext = mimetype.split('/')[1] || 'png';
    const filename = `img_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
    const filepath = path.join(__dirname, 'public', 'images', filename);
    fs.writeFileSync(filepath, buffer);
    return `/images/${filename}`;
}

app.post('/api/chat', upload.array('image', 5), async (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({ error: 'Login required' });
    }

    const { message, useAI } = req.body;
    const wantAI = useAI === 'true' || useAI === true;

    if (!message?.trim() && (!req.files || req.files.length === 0)) {
        return res.status(400).json({ error: 'Message or image is required' });
    }

    try {
        let imageUrls = [];
        let aiAnalysis = null;

        // Save all uploaded images
        if (req.files && req.files.length > 0) {
            imageUrls = req.files.map(file => saveImage(file.buffer, file.mimetype));

            // AI analysis on first image if toggled on
            if (wantAI && req.files[0]) {
                const base64Image = `data:${req.files[0].mimetype};base64,${req.files[0].buffer.toString('base64')}`;
                aiAnalysis = await aiAgent.analyzeChartImage(
                    base64Image,
                    message || 'Analyze this chart for technical analysis. Identify key support/resistance levels, trend direction, and any chart patterns.'
                );
            }
        }

        // Build the final content
        let finalContent = message || '';
        if (aiAnalysis) {
            finalContent = finalContent
                ? `${finalContent}\n\n---\n**📊 AI Technical Analysis:**\n${aiAnalysis}`
                : `**📊 AI Technical Analysis:**\n${aiAnalysis}`;
        }

        const result = await firebaseAgent.store({
            type: 'user_idea',
            analysis: finalContent,
            screenshotUrl: imageUrls[0] || null, // Store first image URL
            author: req.session.user.username,
            authorAvatar: req.session.user.avatar,
            hasAI: wantAI && aiAnalysis ? true : false,
            imageUrls: imageUrls, // Store all image URLs
            timestamp: new Date().toISOString()
        });

        // Extract tickers and hashtags from user content
        if (result.analysis && result.id) {
            await firebaseAgent.storeTickers(result.analysis, result.id, result.type);
            await firebaseAgent.storeHashtags(result.analysis, result.id, result.type);

            // Invalidate cache to show new tickers/tags immediately
            cache.tickers.expires = 0;
            cache.tags.expires = 0;
        }

        recentEvents.unshift({ ...result, createdAt: { seconds: Math.floor(Date.now() / 1000) } });
        if (recentEvents.length > 20) recentEvents.pop();

        res.json({ status: 'success', data: result });
    } catch (error) {
        logProcess('CHAT_POST', {}, error.message, 'ERROR');
        res.status(500).json({ error: error.message });
    }
});



// Link Preview Endpoint
app.get('/api/link-preview', async (req, res) => {
    // Only allow logged in users to use this proxy to prevent abuse
    if (!req.session.user) {
        return res.status(401).json({ error: 'Login required' });
    }

    const targetUrl = req.query.url;
    if (!targetUrl) return res.status(400).json({ error: 'URL required' });

    try {
        const response = await axios.get(targetUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; Signal-AI/1.0; +http://localhost)'
            },
            timeout: 5000 // 5 second timeout
        });

        const html = response.data;

        // Simple regex extraction for OG tags
        const getMeta = (prop) => {
            const regex = new RegExp(`<meta\\s+(?:name|property)=["'](?:og:)?${prop}["']\\s+content=["'](.*?)["']`, 'i');
            const match = html.match(regex);
            return match ? match[1] : null;
        };

        const title = getMeta('title') || html.match(/<title>(.*?)<\/title>/i)?.[1] || '';
        const description = getMeta('description') || '';
        const image = getMeta('image') || '';
        const url = new URL(targetUrl);

        res.json({
            status: 'success',
            meta: {
                title: title.replace(/&amp;/g, '&').replace(/&#039;/g, "'"),
                description: description.replace(/&amp;/g, '&').replace(/&#039;/g, "'"),
                image,
                domain: url.hostname
            }
        });
    } catch (error) {
        console.error('Link Preview Error:', error.message);
        res.status(500).json({ error: 'Failed to fetch preview' });
    }
});

// Standalone AI analysis endpoint (for preview before posting)
app.post('/api/analyze-chart', upload.single('image'), async (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({ error: 'Login required' });
    }

    if (!req.file) {
        return res.status(400).json({ error: 'Image is required' });
    }

    try {
        const base64Image = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
        const result = await aiAgent.analyzeChartImage(base64Image, req.body.prompt || 'Analyze this chart for technical analysis. Identify key support/resistance levels, trend direction, and any chart patterns.');
        res.json({ status: 'success', analysis: result });
    } catch (error) {
        logProcess('CHART_ANALYSIS', {}, error.message, 'ERROR');
        res.status(500).json({ error: error.message });
    }
});

// Analyze existing post image by URL and save to database
app.post('/api/analyze-post-image', async (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({ error: 'Login required' });
    }

    const { postId, imageUrl } = req.body;
    if (!postId || !imageUrl) {
        return res.status(400).json({ error: 'postId and imageUrl are required' });
    }

    try {
        // Read the image file from public folder
        const imagePath = path.join(__dirname, 'public', imageUrl);

        let base64Image;
        if (fs.existsSync(imagePath)) {
            // Local file
            const imageBuffer = fs.readFileSync(imagePath);
            const ext = path.extname(imageUrl).slice(1) || 'png';
            const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
            base64Image = `data:${mimeType};base64,${imageBuffer.toString('base64')}`;
        } else if (imageUrl.startsWith('http')) {
            // External URL - just pass it directly
            base64Image = imageUrl;
        } else {
            return res.status(404).json({ error: 'Image not found' });
        }

        // Run AI analysis
        const analysis = await aiAgent.analyzeChartImage(
            base64Image,
            'Analyze this chart for technical analysis. Identify key support/resistance levels, trend direction, any chart patterns, and provide a brief market outlook.'
        );

        // Update the post in Firebase with AI analysis
        await firebaseAgent.updatePostAnalysis(postId, analysis);

        res.json({ status: 'success', analysis, postId });
    } catch (error) {
        logProcess('POST_IMAGE_ANALYSIS', { postId }, error.message, 'ERROR');
        res.status(500).json({ error: error.message });
    }
});

// Get AI analysis for a specific post
app.get('/api/post-analysis/:postId', async (req, res) => {
    const { postId } = req.params;

    try {
        const analysis = await firebaseAgent.getPostAnalysis(postId);
        res.json({ status: 'success', analysis });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`[ARCHANGEL - OS] Server running at http://localhost:${PORT}`);
    logProcess('SYSTEM_START', null, `Server running on port ${PORT}`, 'READY');
});
