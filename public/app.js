// ========== LIGHTBOX LOGIC ==========
window.openModal = function (src) {
    const modal = document.getElementById('media-modal');
    const modalImg = document.getElementById('modal-content');
    if (modal && modalImg) {
        modalImg.src = src;
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
};

window.closeModal = function () {
    const modal = document.getElementById('media-modal');
    if (modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }
};

// Initialize Modal Close Listeners
document.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('media-modal');
    const closeBtn = document.getElementById('modal-close');

    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
    }

    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeModal();
        });
    }
});

const firebaseConfig = {
    apiKey: "YOUR_FIREBASE_API_KEY",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
    messagingSenderId: "YOUR_SENDER_ID",
    appId: "YOUR_APP_ID",
    measurementId: "YOUR_MEASUREMENT_ID"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const blogStream = document.getElementById('blog-stream');
const feedContainer = document.getElementById('terminal-content'); // Updated scroll target
const loadingEl = document.getElementById('loading-history');

let count = 0;
let oldestVisible = null;
let newestTimestamp = 0;
let isLoadingHistory = false;
let currentUser = null;
let useAI = false;
let prependToggle = false; // Alternates real-time posts between columns
let historyToggle = false; // Tie-breaker for batch history loads
const processedPosts = new Set(); // Guard against duplicates
let columnMode = parseInt(localStorage.getItem('columnMode')) || 2; // 1 or 2 columns
let selectedImages = []; // Array to upload images


// Badge colors by type
const badgeTypes = {
    'discord_news': 'badge-discord',
    'rss_news': 'badge-rss',
    'screenshot': 'badge-screenshot',
    'analyze': 'badge-analyze',
    'user_idea': 'badge-user',
    'raw': 'badge-analyze'
};

// Feed container for scroll
// Feed container for scroll


// 1. Listen for REAL-TIME updates (New messages at TOP)
db.collection('signal_events')
    .orderBy('createdAt', 'desc')
    .limit(10)
    .onSnapshot((snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === "added") {
                // Fix: Include doc.id in data object so analysis works
                const data = { ...change.doc.data(), id: change.doc.id };

                if (data.createdAt && data.createdAt.seconds > newestTimestamp) {
                    newestTimestamp = data.createdAt.seconds;
                    // Real-time: Add to TOP
                    try {
                        addPost(data, true, true);
                    } catch (e) {
                        console.error("Realtime Render Error:", e);
                    }
                }
            }
        });
    });

// 2. Load older messages (scroll DOWN to see history)
async function loadOlderHistory() {
    if (isLoadingHistory) return;
    isLoadingHistory = true;

    // Reset loader to active state
    if (loadingEl) {
        loadingEl.innerHTML = `
            <span class="inline-block animate-spin w-4 h-4 border-2 border-[var(--neon-cyan)] border-t-transparent rounded-full mr-2"></span>
            <span class="text-xs text-[var(--neon-cyan)] terminal-font uppercase tracking-widest">RETRIEVING_ARCHIVES...</span>
        `;
        loadingEl.classList.remove('hidden');
    }

    // Ensure loader is at bottom of the main stream container (after columns)
    if (loadingEl && blogStream && loadingEl.parentNode !== blogStream) {
        blogStream.appendChild(loadingEl);
    }

    try {
        let query = db.collection('signal_events')
            .orderBy('createdAt', 'desc')
            .limit(20);

        if (oldestVisible) {
            query = query.startAfter(oldestVisible);
        }

        const snapshot = await query.get();

        if (!snapshot.empty) {
            oldestVisible = snapshot.docs[snapshot.docs.length - 1];

            // Add posts in sequence
            snapshot.docs.forEach(doc => {
                const data = { ...doc.data(), id: doc.id };
                try {
                    addPost(data, false, false);
                } catch (err) {
                    console.error(`FAILED_TO_LOAD_POST [${doc.id}]:`, err);
                    // Continue to next post
                }
            });

            // Hide loader after a short delay
            setTimeout(() => {
                if (loadingEl) loadingEl.classList.add('hidden');
            }, 500);
        } else {
            // End of history
            if (loadingEl) {
                loadingEl.innerHTML = "<span class='text-[var(--neon-cyan)] opacity-40 terminal-font text-[10px] tracking-[0.3em] uppercase'>— EOF: SYSTEM_HISTORY_COMPLETE —</span>";
                loadingEl.classList.remove('hidden');
            }
        }
    } catch (e) {
        console.error("History Load Error:", e);
        if (loadingEl) {
            loadingEl.innerHTML = "<span class='text-red-500 terminal-font text-[10px] uppercase'>[SIGNAL_ERROR]: TERMINATED_UNEXPECTEDLY</span>";
            loadingEl.classList.remove('hidden');
        }
    } finally {
        isLoadingHistory = false;
    }
}

// Configure Marked.js to open links in new tab
if (typeof marked !== 'undefined') {
    const renderer = new marked.Renderer();
    const linkRenderer = renderer.link;
    renderer.link = (href, title, text) => {
        const html = linkRenderer.call(renderer, href, title, text);
        return html.replace(/^<a /, '<a target="_blank" rel="noopener noreferrer" ');
    };
    marked.use({ renderer });
}

// Safe markdown parser with error handling
function safeMarkdownParse(text) {
    if (!text) return '';
    if (typeof marked === 'undefined') return text;

    try {
        return marked.parse(text);
    } catch (e) {
        console.warn('Marked.js parse error:', e.message, 'Falling back to plain text');
        // Fallback: convert basic markdown manually
        return text
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.+?)\*/g, '<em>$1</em>')
            .replace(/\n/g, '<br>');
    }
}



// Initial fetch
loadOlderHistory().then(() => {
    // Check Status for Admin Bypass or Normal Login
    const urlParams = new URLSearchParams(window.location.search);
    const isAdmin = urlParams.get('admin') === 'ON';

    fetch('/api/me').then(res => res.json()).then(data => {
        if (data.loggedIn) {
            updateUserUI(data.user);
        } else if (isAdmin) {
            console.log("Admin Bypass Active");
            updateUserUI({
                id: 'admin-bypass',
                username: 'ADMINISTRATOR',
                avatar: 'https://cdn.discordapp.com/embed/avatars/0.png'
            });
        }
    });
});

// ========== SEARCH FILTERING ==========
const searchInput = document.getElementById('feed-search');
if (searchInput) {
    searchInput.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase().trim();
        const cards = document.querySelectorAll('.message-card');

        cards.forEach(card => {
            const text = card.innerText.toLowerCase();
            if (text.includes(query)) {
                card.style.display = '';
                // Optional: Highlight match?
            } else {
                card.style.display = 'none';
            }
        });
    });
}

// Lazy Loading on Scroll DOWN (Infinite Scroll)
if (feedContainer) {
    feedContainer.addEventListener('scroll', (e) => {
        const threshold = 100; // pixels from bottom
        const position = feedContainer.scrollTop + feedContainer.clientHeight;
        const height = feedContainer.scrollHeight;

        if (height - position < threshold) {
            loadOlderHistory();
        }
    });
}

// Legacy scrollToBottom removed
function scrollToBottom(force = false) { }

// ========== RICH MEDIA DETECTION ==========

// Detect and create audio player
function detectAudio(text) {
    const audioRegex = /https?:\/\/[^\s]+\.(mp3|wav|ogg|m4a|flac|aac)(\?[^\s]*)?/gi;
    const matches = text.match(audioRegex);
    if (!matches) return '';

    return matches.map(url => `
        <div class="my-3 p-3 bg-black/40 border border-[var(--neon-cyan)]/30 rounded">
            <div class="text-xs text-[var(--neon-cyan)] mb-2 terminal-font">🎵 AUDIO_FILE</div>
            <audio controls class="w-full" style="height: 32px;">
                <source src="${url}" type="audio/${url.match(/\.(mp3|wav|ogg|m4a|flac|aac)/i)[1]}">
            </audio>
        </div>
    `).join('');
}

// Detect and create YouTube embed
function detectYouTube(text) {
    // Improved regex to handle more youtube formats (www, non-www, https, http)
    const youtubeRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/gi;
    const matches = [...text.matchAll(youtubeRegex)];
    if (!matches.length) return '';

    return matches.map(match => `
        <div class="my-3 relative" style="padding-bottom: 56.25%; height: 0;">
            <iframe 
                src="https://www.youtube.com/embed/${match[1]}?origin=${window.location.origin}" 
                class="absolute top-0 left-0 w-full h-full border border-[var(--neon-green)]/30 rounded"
                frameborder="0" 
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
                allowfullscreen>
            </iframe>
        </div>
    `).join('');
}

// Detect and create TikTok embed
function detectTikTok(text) {
    const tiktokRegex = /https?:\/\/(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/(\d+)/gi;
    const matches = [...text.matchAll(tiktokRegex)];
    if (!matches.length) return '';

    return matches.map(match => `
        <div class="my-3">
            <blockquote class="tiktok-embed" cite="${match[0]}" data-video-id="${match[1]}" style="max-width: 605px; min-width: 325px;">
                <section></section>
            </blockquote>
            <script async src="https://www.tiktok.com/embed.js"></script>
        </div>
    `).join('');
}

// Detect and create Twitter/X embed
function detectTwitter(text) {
    const twitterRegex = /https?:\/\/(?:twitter\.com|x\.com)\/\w+\/status\/(\d+)/gi;
    const matches = [...text.matchAll(twitterRegex)];
    if (!matches.length) return '';

    return matches.map(match => `
        <div class="my-3 flex justify-center">
            <blockquote class="twitter-tweet" data-theme="dark" data-dnt="true">
                <a href="${match[0]}"></a>
            </blockquote>
        </div>
    `).join('');
}

// Detect and display images
function detectImages(text) {
    const imageRegex = /https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp|bmp)(\?[^\s]*)?/gi;
    const matches = text.match(imageRegex);
    if (!matches) return '';

    return matches.map(url => `
        <div class="my-3">
            <img src="${url}" class="max-w-full h-auto border border-[var(--neon-green)]/30 rounded cursor-pointer hover:border-[var(--neon-green)] transition-colors zoomable-image" 
                 onclick="window.open('${url}', '_blank')" 
                 onerror="this.style.display='none'; this.parentElement.innerHTML += '<div class=\'text-red-500 text-xs border border-red-500/30 p-2 rounded bg-red-900/10\'>⚠️ BROKEN_IMAGE_LINK</div>'"
                 alt="Embedded image">
        </div>
    `).join('');
}

// Detect regular links (not media) and create preview placeholders
function detectLinks(text) {
    // Exclude URLs that are already handled by other detectors
    const linkRegex = /https?:\/\/[^\s]+/gi;
    const allLinks = text.match(linkRegex) || [];

    const filteredLinks = allLinks.filter(url => {
        const u = url.toLowerCase();
        // Exclude only media files and Twitter (which has its own embed)
        if (u.match(/\.(mp3|wav|ogg|m4a|flac|aac|jpg|jpeg|png|gif|webp|bmp)(\?.*)?$/)) return false;
        if (u.includes('twitter.com') || u.includes('x.com')) return false;
        // YouTube and TikTok will now show as link previews since iframe embeds are disabled
        return true;
    });

    if (!filteredLinks.length) return '';

    // Return placeholders for async fetching
    return filteredLinks.map(url => `
        <div class="link-preview-placeholder my-2" data-url="${url}">
            <div class="p-2 bg-black/20 border-l-2 border-[var(--neon-cyan)] text-xs flex items-center gap-2">
                <span class="animate-spin h-3 w-3 border-2 border-[var(--neon-cyan)] border-t-transparent rounded-full"></span>
                <span class="text-[var(--neon-cyan)] opacity-70">FETCHING_METADATA...</span>
            </div>
        </div>
    `).join('');
}

// Fetch and render link preview
async function enrichLinkPreviews(container) {
    const placeholders = container.querySelectorAll('.link-preview-placeholder');

    for (const el of placeholders) {
        const url = el.dataset.url;
        try {
            const res = await fetch(`/api/link-preview?url=${encodeURIComponent(url)}`);
            const data = await res.json();

            if (data.status === 'success') {
                const { title, description, image, domain } = data.meta;
                el.innerHTML = `
                    <div class="bg-black/40 border border-[var(--border-color)] rounded overflow-hidden hover:border-[var(--neon-cyan)] transition-colors">
                        <a href="${url}" target="_blank" class="block">
                            ${image ? `<div class="h-32 w-full bg-cover bg-center" style="background-image: url('${image}');"></div>` : ''}
                            <div class="p-3">
                                <h4 class="text-[var(--neon-green)] font-bold text-xs mb-1 line-clamp-1 hover:underline">${title || domain}</h4>
                                ${description ? `<p class="text-gray-400 text-[10px] line-clamp-2 mb-2 terminal-font">${description}</p>` : ''}
                                <div class="text-[10px] text-[var(--neon-cyan)] opacity-70">🔗 ${domain}</div>
                            </div>
                        </a>
                    </div>
                `;
            } else {
                // Fallback to simple link
                el.innerHTML = `
                    <div class="p-2 bg-black/20 border-l-2 border-[var(--neon-cyan)] text-xs">
                        <a href="${url}" target="_blank" class="text-[var(--neon-cyan)] hover:text-[var(--neon-green)] break-all">
                            🔗 ${url}
                        </a>
                    </div>
                `;
            }
        } catch (e) {
            // Error fallback
            el.innerHTML = `
                <div class="p-2 bg-black/20 border-l-2 border-[var(--neon-cyan)] text-xs">
                    <a href="${url}" target="_blank" class="text-[var(--neon-cyan)] hover:text-[var(--neon-green)] break-all">
                        🔗 ${url}
                    </a>
                </div>
            `;
        }
        el.classList.remove('link-preview-placeholder'); // Prevent re-fetching
    }
}

// Main function to process all media in text
// Main function to process all media in text (Appends Embeds, keeps original text)
function processRichMedia(text) {
    if (!text) return { cleanText: text, mediaHtml: '' };

    let mediaHtml = '';
    // We no longer strip the URL from text, as per user request
    // "display mesage as normal for any link ( don't hide raw message)"
    const cleanText = text;

    // Helper to find matches and generate HTML (without stripping text)
    const appendMedia = (regex, processor) => {
        const matches = [...text.matchAll(regex)];
        matches.forEach(match => {
            const html = processor(match);
            if (html) mediaHtml += html;
        });
    };

    // YouTube - DISABLED iframe embeds due to CSP blocking
    // YouTube links will be shown as clickable links with preview cards instead
    // If you want to enable embeds, you need to configure CSP properly on your hosting
    /*
    appendMedia(/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[^\s]*)?/gi, match => {
        const videoId = match[1];
        const originalUrl = match[0];
        return `
        <div class="my-3 relative youtube-embed-container" style="padding-bottom: 56.25%; height: 0; overflow: hidden; background: #000;" data-video-id="${videoId}" data-url="${originalUrl}">
            <iframe 
                src="https://www.youtube-nocookie.com/embed/${videoId}" 
                class="absolute top-0 left-0 w-full h-full border border-[var(--neon-green)]/30 rounded"
                frameborder="0" 
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" 
                referrerpolicy="strict-origin-when-cross-origin"
                allowfullscreen
                loading="lazy">
            </iframe>
        </div>`;
    });
    */


    // Audio - Fixed regex to handle query parameters
    appendMedia(/https?:\/\/[^\s]+\.(mp3|wav|ogg|m4a|flac|aac)(\?[^\s]*)?/gi, match => {
        return `
        <div class="my-3 p-3 bg-black/40 border border-[var(--neon-cyan)]/30 rounded">
            <div class="text-xs text-[var(--neon-cyan)] mb-2 terminal-font">🎵 AUDIO_FILE</div>
            <audio controls class="w-full" style="height: 32px;">
                <source src="${match[0]}" type="audio/${match[1]}">
                Your browser does not support the audio element.
            </audio>
        </div>`;
    });

    // TikTok (Placeholder)
    if (/tiktok\.com\/@[\w.-]+\/video\//i.test(text)) {
        mediaHtml += detectTikTok(text);
    }

    // Twitter (Placeholder)
    if (/(?:twitter\.com|x\.com)\/\w+\/status\//i.test(text)) {
        mediaHtml += detectTwitter(text);
    }

    // Images
    appendMedia(/https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp|bmp)(\?.*)?$/gi, match => {
        return `
        <div class="my-3 flex justify-center items-center">
            <img src="${match[0]}" class="max-w-full h-auto border border-[var(--neon-green)]/30 rounded cursor-pointer hover:border-[var(--neon-green)] transition-colors zoomable-image" 
                 onclick="window.open('${match[0]}', '_blank')" 
                 onerror="this.style.display='none'"
                 alt="Embedded image">
        </div>`;
    });

    // Generic Links (Append)
    mediaHtml += detectLinks(text);

    return { cleanText, mediaHtml };
}

function addImageToPreview(file) {
    if (!file.type.startsWith('image/')) {
        alert('File is not an image');
        return;
    }

    if (selectedImages.length >= 5) {
        alert('Maximum 5 images allowed');
        return;
    }

    const imageId = 'img-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    selectedImages.push({ id: imageId, file });

    const reader = new FileReader();
    reader.onload = (ev) => {
        const previewContainer = document.getElementById('image-previews');

        const previewItem = document.createElement('div');
        previewItem.id = imageId;
        previewItem.className = 'relative group shrink-0 w-16 h-16'; // Fixed size container

        // Create elements programmatically to ensure event handlers work
        const img = document.createElement('img');
        img.src = ev.target.result;
        img.className = 'w-full h-full object-cover rounded border border-[var(--neon-green)]/30 group-hover:border-[var(--neon-green)] transition-colors';

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'absolute -top-2 -right-2 bg-black text-red-500 border border-red-500 rounded-full w-5 h-5 flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity z-50 hover:bg-red-500 hover:text-white cursor-pointer';
        deleteBtn.innerHTML = '×';
        deleteBtn.onclick = (e) => {
            e.stopPropagation(); // Prevent bubbling
            removeImage(imageId);
        };

        previewItem.appendChild(img);
        previewItem.appendChild(deleteBtn);

        previewContainer.appendChild(previewItem);
        previewContainer.classList.remove('hidden');
        previewContainer.classList.add('flex');

        // Auto-scroll input area to show new image if needed
        const inputArea = document.getElementById('terminal-input-area');
        if (inputArea) inputArea.scrollTop = 0;
    };
    reader.readAsDataURL(file);
}

function removeImage(imageId) {
    selectedImages = selectedImages.filter(img => img.id !== imageId);
    const previewItem = document.getElementById(imageId);
    if (previewItem) previewItem.remove();

    const previewContainer = document.getElementById('image-previews');
    if (selectedImages.length === 0 && previewContainer) {
        previewContainer.classList.add('hidden');
        previewContainer.classList.remove('flex');
    }
}

// Make removeImage global for inline onclick handlers
window.removeImage = removeImage;

// ========== POST RENDERING ==========

function addPost(data, isNew = false, prepend = false) {
    if (!data || !data.id) return;

    // Deduplication Guard
    if (processedPosts.has(data.id)) {
        console.log(`>>> [SYSTEM]: Skipping duplicate post ${data.id}`);
        return;
    }
    processedPosts.add(data.id);

    count++;

    const post = document.createElement('div');
    post.className = 'message-card p-4 flex flex-col rounded bg-[var(--bg-tertiary)] border border-[var(--border-color)] hover:border-[var(--neon-green)] transition-all';

    // Add "Scan" animation for REAL-TIME new posts
    if (isNew) {
        post.classList.add('new-message-pulse');
        const scanLine = document.createElement('div');
        scanLine.className = 'scan-line-v2';
        post.appendChild(scanLine);

        // Remove scan line after animation (e.g., 4s)
        setTimeout(() => {
            scanLine.remove();
            post.classList.remove('new-message-pulse');
        }, 4000);
    }

    const timestamp = data.createdAt ? new Date(data.createdAt.seconds * 1000) : new Date();
    const timeLog = `[${timestamp.toLocaleTimeString()}]`;

    let rawContent = data.analysis || data.message || '';
    if (typeof rawContent !== 'string') rawContent = String(rawContent);

    // Filter Bot Spam (on RAW content)
    const isBotTweetCheck = /\$BOT\$: Tweeted/i.test(rawContent) || /Tweeted/i.test(rawContent);
    if (isBotTweetCheck && data.tweetEmbed) {
        rawContent = '';
    }

    // Process Rich Media on RAW content first!
    // This generates richMediaHtml (embeds) while keeping original text in cleanText
    const { cleanText, mediaHtml: richMediaHtml } = processRichMedia(rawContent);

    // Check emptyness - If everything is empty, don't render (unless it's a Tweet or Screenshot)
    if (!cleanText && !richMediaHtml && !data.tweetEmbed && !data.screenshotUrl) return;

    // AI Analysis Logic / Markdown Parsing
    let finalHtmlContent = '';
    let analysisId = 'ai-' + Math.random().toString(36).substr(2, 9);

    if (data.type === 'analyze' || data.type === 'discord_news' || data.type === 'screenshot') {
        const fullText = cleanText; // Cleaned text
        if (fullText.length > 150 || fullText.includes('#') || fullText.includes('**')) {
            finalHtmlContent = `
                <div class="ai-summary">
                    <div class="flex items-center gap-2 mb-2">
                        <span class="text-[var(--neon-green)] font-bold terminal-font">>> AI_ANALYSIS_DETECTED</span>
                        <button data-target="${analysisId}" class="toggle-analysis-btn text-xs bg-[var(--bg-tertiary)] border border-[var(--neon-cyan)] text-[var(--neon-cyan)] px-2 py-1 hover:bg-[var(--neon-cyan)] hover:text-black transition-colors terminal-font uppercase">
                            [COLLAPSE DATA]
                        </button>
                    </div>
                    <div id="${analysisId}" class="mt-2 p-3 border-t border-dashed border-[var(--border-color)] prose prose-invert max-w-none text-sm terminal-font text-gray-300">
                        ${safeMarkdownParse(fullText)}
                    </div>
                </div>
             `;
        } else {
            finalHtmlContent = `<div class="prose prose-invert text-sm terminal-font text-gray-300">${safeMarkdownParse(fullText)}</div>`;
        }
    } else {
        // Regular message
        finalHtmlContent = `<div class="prose prose-invert text-sm terminal-font text-gray-300">${safeMarkdownParse(cleanText)}</div>`;
    }

    let mediaHtml = '';
    if (data.screenshotUrl) {
        mediaHtml += `
            <div class="mt-3 w-full rounded border border-white/5 bg-black/40 overflow-hidden flex justify-center items-center p-2">
                <img src="${data.screenshotUrl}" class="zoomable-image max-w-full h-auto max-h-[400px] object-contain cursor-zoom-in hover:opacity-90 transition-opacity">
            </div>`;
    }
    if (data.tweetEmbed) {
        mediaHtml += `
            <div class="mt-3 w-full rounded border border-white/5 bg-black/30 p-2 flex justify-center overflow-x-hidden">
                <div class="w-full max-w-[550px]">${data.tweetEmbed}</div>
            </div>`;
    }

    // Avatar Logic
    let authorName = data.author || 'SYSTEM';

    // Check if admin mode is active
    const urlParams = new URLSearchParams(window.location.search);
    const isAdmin = urlParams.get('admin') === 'ON';

    post.innerHTML = `
        <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2 text-xs terminal-font justify-between">
                <div class="flex items-center gap-2">
                    <span class="text-[var(--neon-cyan)]">${timeLog}</span>
                    <span class="font-bold text-[var(--neon-green)]">${authorName}</span>
                    <span class="text-gray-600">::</span>
                </div>
                ${isAdmin ? `
                <button class="delete-post-btn text-red-500 hover:text-red-400 font-bold" data-post-id="${data.id}">
                    [DELETE]
                </button>
                ` : ''}
            </div>

            <div class="pl-0 mt-1 flex-1">
                ${finalHtmlContent ? `<div class="mb-2">${finalHtmlContent}</div>` : ''}
                ${richMediaHtml}
                ${mediaHtml}
            </div>
            
            ${data.screenshotUrl && !data.aiAnalysis ? `
            <div class="flex items-center gap-4 mt-2 border-t border-white/5 pt-2">
                 <button class="analyze-image-btn text-[10px] text-gray-500 hover:text-[var(--neon-green)] flex items-center gap-1 transition-colors">
                    <span class="text-xs">⚡</span> AI ANALYZE
                </button>
            </div>` : ''}
        </div>
    `;

    // Event Delegation for this specific post
    const toggleBtn = post.querySelector('.toggle-analysis-btn');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', function (e) {
            const targetId = this.dataset.target;
            const targetEl = document.getElementById(targetId);
            if (targetEl) {
                if (targetEl.classList.contains('hidden')) {
                    targetEl.classList.remove('hidden');
                    this.innerText = "[COLLAPSE DATA]";
                } else {
                    targetEl.classList.add('hidden');
                    this.innerText = "[EXPAND DATA]";
                }
            }
        });
    }

    const analyzeBtn = post.querySelector('.analyze-image-btn');
    if (analyzeBtn) {
        analyzeBtn.addEventListener('click', () => {
            // Find image in this post (either uploaded or embedded)
            let imgToAnalyze = data.screenshotUrl;
            if (!imgToAnalyze) {
                const embeddedImg = post.querySelector('img.zoomable-image');
                if (embeddedImg) imgToAnalyze = embeddedImg.src;
            }

            if (imgToAnalyze) {
                handleImageAnalyze(post, data.id, imgToAnalyze);
            } else {
                alert('No image found to analyze');
            }
        });
    }

    const deleteBtn = post.querySelector('.delete-post-btn');
    if (deleteBtn) {
        deleteBtn.addEventListener('click', async () => {
            const confirmKey = prompt('Enter confirmation key to delete this post:');
            if (!confirmKey) {
                return;
            }

            deleteBtn.disabled = true;
            deleteBtn.innerText = '[DELETING...]';

            try {
                const res = await fetch(`/api/external/delete/${data.id}`, {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ confirmKey }),
                    credentials: 'include'
                });

                const result = await res.json();

                if (result.status === 'success') {
                    // Remove post from UI with fade out
                    post.style.transition = 'opacity 0.3s ease';
                    post.style.opacity = '0';
                    setTimeout(() => {
                        post.remove();
                        processedPosts.delete(data.id);
                    }, 300);
                } else {
                    alert('Delete failed: ' + result.message);
                    deleteBtn.disabled = false;
                    deleteBtn.innerText = '[DELETE]';
                }
            } catch (error) {
                alert('Delete failed: ' + error.message);
                deleteBtn.disabled = false;
                deleteBtn.innerText = '[DELETE]';
            }
        });
    }

    const zoomImg = post.querySelector('.zoomable-image');
    if (zoomImg) {
        zoomImg.addEventListener('click', () => {
            if (typeof window.openModal === 'function') {
                window.openModal(zoomImg.src);
            }
        });
    }

    // Execute Twitter widgets and Enrich Links
    setTimeout(() => {
        if (window.twttr) window.twttr.widgets.load(post);
        enrichLinkPreviews(post);
    }, 100);

    const colLeft = document.getElementById('col-left');
    const colRight = document.getElementById('col-right');

    if (!colLeft || !colRight) {
        if (blogStream) blogStream.appendChild(post);
        return;
    }

    // Column mode: 1 = single column, 2 = masonry
    if (columnMode === 1) {
        // Single column mode - always use left column
        if (prepend) {
            colLeft.prepend(post);
        } else {
            colLeft.appendChild(post);
        }
    } else {
        // Two column masonry mode
        if (prepend) {
            // Real-time: Alternate prepending (simple toggle ok for top)
            if (prependToggle) colRight.prepend(post);
            else colLeft.prepend(post);
            prependToggle = !prependToggle;
        } else {
            // Appending (History Batch): Smart Masonry (Append to Shortest)
            if (colRight.offsetHeight < colLeft.offsetHeight) {
                colRight.appendChild(post);
            } else {
                colLeft.appendChild(post);
            }
        }
    }
}

function getTimeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);
    if (seconds < 60) return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return date.toLocaleDateString();
}

// ... existing code ...

// ========== COLUMN TOGGLE ==========
function toggleColumnMode() {
    columnMode = columnMode === 1 ? 2 : 1;
    localStorage.setItem('columnMode', columnMode);

    const colRight = document.getElementById('col-right');
    const toggleBtn = document.getElementById('column-toggle-btn');

    if (columnMode === 1) {
        // Single column mode
        if (colRight) colRight.classList.add('hidden');
        if (toggleBtn) toggleBtn.innerHTML = '[▮ 1-COL]';
    } else {
        // Two column mode
        if (colRight) colRight.classList.remove('hidden');
        if (toggleBtn) toggleBtn.innerHTML = '[⚏ 2-COL]';
    }
}

// ========== THEME TOGGLE ==========
function toggleTheme() {
    const body = document.body;
    const toggleBtn = document.getElementById('theme-toggle-btn');

    if (body.classList.contains('bright-mode')) {
        body.classList.remove('bright-mode');
        localStorage.setItem('theme', 'dark');
        if (toggleBtn) toggleBtn.innerHTML = '[☼ BRIGHT]';
    } else {
        body.classList.add('bright-mode');
        localStorage.setItem('theme', 'bright');
        if (toggleBtn) toggleBtn.innerHTML = '[☾ DARK]';
    }
}

// Initialize theme on load
function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    const body = document.body;
    const toggleBtn = document.getElementById('theme-toggle-btn');

    if (savedTheme === 'bright') {
        body.classList.add('bright-mode');
        if (toggleBtn) toggleBtn.innerHTML = '[☾ DARK]';
    }

    if (toggleBtn) {
        toggleBtn.addEventListener('click', toggleTheme);
    }
}

// Initialize column mode on load
function initColumnMode() {
    const colRight = document.getElementById('col-right');
    const toggleBtn = document.getElementById('column-toggle-btn');

    if (toggleBtn) {
        toggleBtn.addEventListener('click', toggleColumnMode);
    }

    if (columnMode === 1) {
        if (colRight) colRight.classList.add('hidden');
        if (toggleBtn) toggleBtn.innerHTML = '[▮ 1-COL]';
    } else {
        if (toggleBtn) toggleBtn.innerHTML = '[⚏ 2-COL]';
    }
}

// ========== TICKER & TAG CLOUD ==========
async function loadClouds() {
    try {
        let tickers = [];
        const tickerRes = await fetch('/api/tickers');
        const tickerData = await tickerRes.json();
        if (tickerData.status === 'success' && tickerData.data.length > 0) {
            tickers = tickerData.data;
            renderTickerCloud(tickers);
        }

        const tagRes = await fetch('/api/tags');
        const tagData = await tagRes.json();
        if (tagData.status === 'success' && tagData.data.length > 0) {
            // Pass tickers to help filter them out of tags
            renderTagCloud(tagData.data, tickers);
        }
    } catch (e) {
        console.error('Failed to load clouds', e);
    }
}

// ========== SKYNET INTELLIGENCE FEED ==========
async function fetchAndRenderSkynet() {
    try {
        const response = await fetch('/api/skynet/messages?limit=20');

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        if (result.status === 'success' && result.data) {
            renderSkynetFeed(result.data);
        } else {
            console.warn('SKYNET API returned success=false', result);
        }
    } catch (err) {
        console.error('Error fetching SKYNET feed:', err);
        const container = document.getElementById('skynet-feed');
        if (container) {
            container.innerHTML = `<span class="text-red-500/50 text-[10px] terminal-font">CONNECTION_LOST: ${err.message}</span>`;
        }
    }
}

function renderSkynetFeed(messages) {
    const container = document.getElementById('skynet-feed');
    if (!container) return;

    if (messages.length === 0) {
        container.innerHTML = '<span class="text-gray-700 text-[10px] lowercase italic terminal-font">awaiting uplink...</span>';
        return;
    }

    container.innerHTML = messages.map(msg => {
        const date = msg.createdAt ? new Date(msg.createdAt).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }) : 'Unknown';

        const source = msg.source || 'external';

        return `
            <div class="card-skynet rounded p-3 transition-all hover:opacity-90">
                <div class="flex justify-between items-center mb-2">
                    <span class="text-[8px] opacity-70 uppercase tracking-wider terminal-font" style="color: inherit">${source}</span>
                    <span class="text-[8px] opacity-60 terminal-font" style="color: inherit">${date}</span>
                </div>
                <div class="text-[11px] leading-relaxed" style="color: inherit">${escapeHtml(msg.message)}</div>
                ${msg.metadata && Object.keys(msg.metadata).length > 0 ? `
                    <div class="mt-2 pt-2 border-t border-current opacity-50">
                        <div class="text-[8px] opacity-70 uppercase tracking-wider mb-1">Metadata</div>
                        <div class="text-[9px] terminal-font">${JSON.stringify(msg.metadata, null, 2).substring(0, 100)}...</div>
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function renderTickerCloud(tickers) {
    const container = document.getElementById('ticker-cloud');
    if (!container) return;

    // Convert to Ticker Tape
    container.className = 'ticker-wrap';

    // Sort by count descending
    tickers.sort((a, b) => b.count - a.count);

    const tooltip = document.getElementById('ticker-tooltip');

    // Create the moving part
    const move = document.createElement('div');
    move.className = 'ticker-move';

    // Generate content (repeat to ensure gapless loop if short)
    const itemsHtml = tickers.slice(0, 30).map(t => {
        const cleanTicker = t.ticker.replace('$', '').toUpperCase();
        const color = t.count > 5 ? 'var(--neon-green)' : 'var(--text-muted)';
        return `
            <div class="ticker-tape-item cursor-pointer hover:text-white" data-ticker="${cleanTicker}" style="color: ${color}">
                $${cleanTicker} <span class="text-[8px] opacity-40 ml-1">${t.count}</span>
            </div>
        `;
    }).join('');

    move.innerHTML = itemsHtml + itemsHtml; // Repeat for seamless loop
    container.innerHTML = '';
    container.appendChild(move);

    // Add event delegation for ticker clicks
    move.querySelectorAll('.ticker-tape-item').forEach(el => {
        const ticker = el.getAttribute('data-ticker');
        el.addEventListener('click', () => {
            if (ticker && typeof window.openTickerModal === 'function') {
                window.openTickerModal(ticker);
            }
        });

        // Hover -> Show Tooltip Chart (optional for tape, but let's keep it)
        el.addEventListener('mouseenter', (e) => {
            if (!tooltip) return;
            const chartUrl = `https://charts2-node.finviz.com/chart.ashx?cs=&t=${ticker}&tf=d&s=linear&pm=240&am=1200&ct=candle_stick&tm=d&o[0][ot]=sma&o[0][op]=50&o[0][oc]=FF8F33C6&o[1][ot]=sma&o[1][op]=200&o[1][oc]=DCB3326D&o[2][ot]=patterns&o[2][op]=&o[2][oc]=000&sf=2`;
            tooltip.innerHTML = `<img src="${chartUrl}" style="width: 300px; height: auto; display: block;" alt="${ticker} Chart">`;
            tooltip.style.display = 'block';
            const rect = el.getBoundingClientRect();
            let top = rect.top - 160;
            let left = rect.left;
            if (top < 10) top = rect.bottom + 10;
            if (left + 300 > window.innerWidth) left = window.innerWidth - 320;
            tooltip.style.top = `${top}px`;
            tooltip.style.left = `${left}px`;
        });
        el.addEventListener('mouseleave', () => {
            if (tooltip) tooltip.style.display = 'none';
        });
    });
}

function renderTagCloud(tags, tickers = []) {
    const container = document.getElementById('tag-cloud');
    if (!container) return;

    // Filter Logic
    const knownTickers = new Set(tickers.map(t => t.ticker.replace('$', '').toUpperCase()));
    let validTags = tags.filter(t => {
        const cleanTag = t.tag.trim();
        if (cleanTag.startsWith('$')) return false;
        const potentialTicker = cleanTag.replace('#', '').toUpperCase();
        if (knownTickers.has(potentialTicker)) return false;
        return true;
    });

    // Sort by count descending
    validTags.sort((a, b) => b.count - a.count);

    container.innerHTML = validTags.slice(0, 40).map(t => {
        // Distinct sizing: Base 0.65rem, Max 1.4rem for very popular tags
        const size = Math.min(1.4, 0.65 + Math.sqrt(t.count) * 0.15);

        // Opacity and color weighting
        const opacity = 0.4 + Math.min(0.6, t.count * 0.1);
        const isHot = t.count > 10;
        const color = isHot ? 'var(--neon-green)' : 'var(--neon-cyan)';

        const text = t.tag.startsWith('#') ? t.tag : `#${t.tag}`;

        return `<span class="tag-pill inline-block px-2 py-0.5 m-1 rounded-full border border-white/5 bg-white/5 cursor-pointer font-mono font-bold" 
            style="font-size: ${size}rem; opacity: ${opacity}; color: ${color};">
            ${text}
        </span>`;
    }).join(' ');
}

let lastSignalCount = 0;

async function loadTradingSignals() {
    const container = document.getElementById('trading-signals-container');
    if (!container) return;

    try {
        const res = await fetch('/api/trading-signals?limit=20');
        const data = await res.json();

        if (data.status === 'success' && data.data && data.data.length > 0) {
            // Signal Alert Logic
            if (lastSignalCount > 0 && data.data.length > lastSignalCount) {
                const audio = document.getElementById('signal-sound');
                if (audio) {
                    audio.volume = 0.4;
                    audio.play().catch(e => console.log("Audio play blocked", e));
                }

                // Visual Alert
                const sidebar = document.querySelector('aside');
                if (sidebar) {
                    sidebar.classList.add('border-[var(--neon-green)]');
                    setTimeout(() => sidebar.classList.remove('border-[var(--neon-green)]'), 2000);
                }
            }
            lastSignalCount = data.data.length;
            container.innerHTML = data.data.map(signal => {
                // Determine color based on signal type (BUY/LONG vs SELL/SHORT)
                const isBullish = /BUY|LONG|CALL/i.test(signal.signal);
                const colorClass = isBullish ? 'text-[var(--neon-green)]' : 'text-red-400';
                const borderColor = isBullish ? 'border-[var(--neon-green)]' : 'border-red-400';

                // Format price if present
                const priceDisplay = signal.price ? `@ <span class="text-white">${signal.price}</span>` : '';
                const entryPrice = signal.entry || signal.price || 'N/A';
                const pnl = signal.pnl ? `${signal.pnl}%` : '0.00%';
                const timeStr = new Date(signal.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

                return `
                <div class="signal-card flex flex-col p-3 rounded bg-white/5 border-l-2 ${borderColor} hover:bg-white/10 transition-colors cursor-default relative"
                     data-entry="${entryPrice}" data-pnl="${pnl}" data-bullish="${isBullish}" data-time="${timeStr}">
                    <div class="flex justify-between items-center mb-1">
                        <span class="font-bold text-[10px] tracking-wider ${colorClass}">${signal.signal.toUpperCase()}</span>
                        <span class="text-[9px] text-gray-500 font-mono">${timeStr}</span>
                    </div>
                    <div class="text-xs font-mono text-gray-300">
                        <strong class="text-white">${signal.ticker}</strong> ${priceDisplay}
                    </div>
                </div>`;
            }).join('');

            // Add Hover Listeners
            const tooltip = document.getElementById('signal-tooltip');
            container.querySelectorAll('.signal-card').forEach(el => {
                el.addEventListener('mouseenter', (e) => {
                    const entry = el.getAttribute('data-entry');
                    const pnl = el.getAttribute('data-pnl');
                    const time = el.getAttribute('data-time');
                    const isBullish = el.getAttribute('data-bullish') === 'true';

                    const pnlColor = pnl.includes('-') ? 'text-red-400' : 'text-[var(--neon-green)]';
                    const prefix = pnl.includes('-') ? '' : '+';

                    tooltip.innerHTML = `
                        <div class="flex flex-col gap-1 min-w-[120px]">
                            <div class="flex justify-between text-[10px] text-gray-400 uppercase tracking-wider">
                                <span>Time:</span> <span class="text-white font-mono">${time}</span>
                            </div>
                            <div class="flex justify-between text-[10px] text-gray-400 uppercase tracking-wider border-t border-white/10 pt-1 mt-1">
                                <span>Entry:</span> <span class="text-white font-mono">$${entry}</span>
                            </div>
                            <div class="flex justify-between text-[10px] text-gray-400 uppercase tracking-wider border-t border-white/10 pt-1 mt-1">
                                <span>P&L:</span> <span class="${pnlColor} font-mono font-bold">${prefix}${pnl}</span>
                            </div>
                        </div>
                    `;

                    tooltip.style.display = 'block';

                    // Initial Position
                    const rect = el.getBoundingClientRect();
                    tooltip.style.left = `${rect.left - 140}px`; // Show to the left
                    tooltip.style.top = `${rect.top}px`;
                });

                el.addEventListener('mousemove', (e) => {
                    // Keep it static or move it? Use static relative to element is better for stability
                });

                el.addEventListener('mouseleave', () => {
                    tooltip.style.display = 'none';
                });
            });

        } else {
            container.innerHTML = '<span class="text-gray-700 text-[10px] lowercase italic terminal-font">no active signals...</span>';
        }
    } catch (e) {
        console.error('Failed to load trading signals:', e);
        container.innerHTML = '<span class="text-red-900/50 text-[10px] lowercase italic terminal-font">signal error</span>';
    }
}

loadClouds();
loadTradingSignals();
// Poll for signals every 30s
setInterval(loadTradingSignals, 30000);

// ========== CHAT & AUTH ==========
async function checkLoginStatus() {
    try {
        const res = await fetch('/api/me', { credentials: 'include' });
        const data = await res.json();

        // Also check if we just did an admin bypass in this session
        const urlParams = new URLSearchParams(window.location.search);
        const isAdmin = urlParams.get('admin') === 'ON';

        if (data.loggedIn) {
            updateUserUI(data.user);
        } else if (isAdmin) {
            // If we are here, middleware set the session but /api/me didn't pick it up yet?
            // Or browser didn't send cookie.
            console.log("Admin param detected, attempting force UI update if cookie lags");
            // Fallback for immediate UI feedback if cookie lags
            updateUserUI({
                id: 'admin-bypass-temp',
                username: 'SYSTEM ADMIN',
                avatar: 'https://cdn.discordapp.com/embed/avatars/0.png'
            });
        }
    } catch (e) {
        console.error('Failed to check login status', e);
    }
}

function updateUserUI(user) {
    currentUser = user;

    // Auth Headers
    const loginBtn = document.getElementById('login-btn-header');
    const userInfo = document.getElementById('user-info-header');

    if (loginBtn) loginBtn.classList.add('hidden');
    if (userInfo) {
        userInfo.classList.remove('hidden');
        userInfo.classList.add('flex');
        document.getElementById('username-header').innerText = user.username;
        document.getElementById('avatar-header').src = user.avatar;
    }

    // Input Area
    const input = document.getElementById('chat-input');
    const submitBtn = document.getElementById('submit-btn');
    const uploadBtn = document.getElementById('upload-btn');
    const aiToggle = document.getElementById('ai-toggle');
    const imageInput = document.getElementById('image-input');

    if (input) {
        input.disabled = false;
        input.placeholder = "Enter command or analysis request...";
    }
    if (submitBtn) submitBtn.disabled = false;
    if (uploadBtn) {
        uploadBtn.classList.remove('opacity-60', 'pointer-events-none');
        uploadBtn.classList.add('opacity-100');
    }
    if (aiToggle) aiToggle.disabled = false;
    if (imageInput) {
        imageInput.disabled = false;
        // Also ensure label isn't blocking
        if (uploadBtn) uploadBtn.style.cursor = 'pointer';
    }
}

// Multiple image handling
// selectedImages is declared globally at the top
// (Functions addImageToPreview and removeImage are defined earlier in file)


function clearAllImages() {
    selectedImages = [];
    const previewContainer = document.getElementById('image-previews');
    if (previewContainer) {
        previewContainer.innerHTML = '';
        previewContainer.classList.add('hidden');
        previewContainer.classList.remove('flex');
    }
    const imageInput = document.getElementById('image-input');
    if (imageInput) imageInput.value = '';
}

function initInputHandlers() {
    const chatInput = document.getElementById('chat-input');
    const imageInput = document.getElementById('image-input');
    const charCounter = document.getElementById('char-counter');
    const charCount = document.getElementById('char-count');

    // Image Upload
    imageInput?.addEventListener('change', (e) => {
        console.log(">>> [IMG_EVENT]: Input change detected");
        if (e.target.files && e.target.files.length > 0) {
            Array.from(e.target.files).forEach(file => addImageToPreview(file));
            e.target.value = ''; // Reset input to allow re-uploading same file if needed
        }
    });

    // Handle paste events for images
    chatInput?.addEventListener('paste', (e) => {
        const items = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (let index in items) {
            const item = items[index];
            if (item.kind === 'file' && item.type.startsWith('image/')) {
                const file = item.getAsFile();
                addImageToPreview(file);
                e.preventDefault(); // Prevent pasting the image binary into text
            }
        }
    });

    // Character counter and auto-resize
    chatInput?.addEventListener('input', function () {
        // Counter
        const length = this.value.length;
        if (charCount) charCount.innerText = length;

        if (length > 0) {
            charCounter?.classList.remove('hidden');
        } else {
            charCounter?.classList.add('hidden');
        }

        if (length > 1800) {
            charCounter?.classList.add('text-red-500');
            charCounter?.classList.remove('text-gray-600');
        } else {
            charCounter?.classList.remove('text-red-500');
            charCounter?.classList.add('text-gray-600');
        }

        // Auto-resize
        this.style.height = 'auto';
        const newHeight = Math.min(this.scrollHeight, 200); // 200px Max Height
        this.style.height = (newHeight > 24 ? newHeight : 24) + 'px';

        if (this.scrollHeight > 200) {
            this.style.overflowY = 'auto';
        } else {
            this.style.overflowY = 'hidden';
        }
    });
}

// Readiness check for handlers
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInputHandlers);
} else {
    initInputHandlers();
}

// AI Toggle
document.getElementById('ai-toggle')?.addEventListener('click', () => {
    useAI = !useAI;
    const btn = document.getElementById('ai-toggle');
    if (useAI) {
        btn.innerText = "[AI: ON]";
        btn.classList.add('text-[var(--neon-green)]', 'animate-pulse');
        btn.classList.remove('text-gray-500', 'text-gray-600'); // Remove both to be safe
    } else {
        btn.innerText = "[AI: OFF]";
        btn.classList.remove('text-[var(--neon-green)]', 'animate-pulse');
        btn.classList.add('text-gray-500'); // Revert to initial gray-500
    }
});

// Submit post
document.getElementById('submit-btn')?.addEventListener('click', async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const isAdmin = urlParams.get('admin') === 'ON';

    if (!currentUser && !isAdmin) {
        alert('ACCESS_DENIED: Login required.');
        return;
    }

    const input = document.getElementById('chat-input');
    const message = input.value.trim();

    if (!message && selectedImages.length === 0) return;

    const btn = document.getElementById('submit-btn');
    console.log(">>> [SUBMIT]: Clicked. Message length:", message.length, "Images:", selectedImages.length);

    if (!message && selectedImages.length === 0) {
        console.warn(">>> [SUBMIT]: Blocked - Empty message and no images");
        return;
    }

    btn.disabled = true;
    btn.innerText = "Processing...";

    try {
        console.log(">>> [SUBMIT]: Sending payload...");
        const formData = new FormData();
        formData.append('message', message);
        formData.append('useAI', useAI.toString());

        // Append all selected images
        selectedImages.forEach((img, index) => {
            formData.append('image', img.file);
        });

        // Append admin param to bypass backend middleware
        const fetchUrl = isAdmin ? '/api/chat?admin=ON' : '/api/chat';

        const res = await fetch(fetchUrl, { method: 'POST', body: formData, credentials: 'include' });
        console.log(">>> [SUBMIT]: Response status:", res.status);

        const data = await res.json();
        console.log(">>> [SUBMIT]: Data:", data);

        if (data.status === 'success') {
            input.value = '';
            input.style.height = 'auto';
            clearAllImages();

            // Hide character counter
            const charCounter = document.getElementById('char-counter');
            if (charCounter) charCounter.classList.add('hidden');

            // Reset AI
            useAI = false;
            const aiBtn = document.getElementById('ai-toggle');
            if (aiBtn) {
                aiBtn.innerText = "[AI: OFF]";
                aiBtn.classList.remove('text-[var(--neon-green)]', 'animate-pulse');
                aiBtn.classList.add('text-gray-600');
            }
        } else {
            alert('EXECUTION_FAILED: ' + (data.error || 'Unknown Error'));
        }
    } catch (e) {
        alert('EXECUTION_FAILED: ' + e.message);
    } finally {
        btn.disabled = false;
        btn.innerText = "[EXECUTE]";
    }
});

// Remove old auto-resize listener (now handled in initInputHandlers)



// Initialize
checkLoginStatus();
initColumnMode();

// ========== POST IMAGE ANALYSIS HELPERS ==========

async function handleImageAnalyze(postElement, postId, imageUrl) {
    const urlParams = new URLSearchParams(window.location.search);
    const isAdmin = urlParams.get('admin') === 'ON';

    if (!currentUser && !isAdmin) {
        alert('ACCESS_DENIED: Login required');
        return;
    }

    const btn = postElement.querySelector('.analyze-image-btn');
    if (btn) { btn.innerText = "Analyzing..."; btn.disabled = true; }

    try {
        const fetchUrl = isAdmin ? '/api/analyze-post-image?admin=ON' : '/api/analyze-post-image';

        const res = await fetch(fetchUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ postId, imageUrl }),
            credentials: 'include'
        });
        const data = await res.json();
        if (btn) btn.remove(); // Remove button on success

        if (data.status === 'success') {
            // Create analysis block
            const analysisDiv = document.createElement('div');
            analysisDiv.className = 'mt-2 p-2 border-t border-dashed border-gray-700 text-xs text-gray-300 terminal-font';
            analysisDiv.innerHTML = `<span class="text-[var(--neon-green)]">>>> DIAGNOSTIC_RESULT:</span><br>${safeMarkdownParse(data.analysis)}`;
            postElement.querySelector('.pl-0').appendChild(analysisDiv);
        } else {
            alert('Analysis Failed: ' + data.error);
            if (btn) { btn.innerText = "[RETRY]"; btn.disabled = false; }
        }
    } catch (e) {
        if (btn) { btn.innerText = "[RETRY]"; btn.disabled = false; }
        alert('Analysis failed');
    }
}

function showAnalysisModal(markdownText) {
    const formattedHtml = safeMarkdownParse(markdownText);

    // Create modal if it doesn't exist
    let modal = document.getElementById('analysis-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'analysis-modal';
        modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 opacity-0 pointer-events-none transition-opacity duration-200';
        modal.innerHTML = `
            <div class="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col shadow-2xl scale-95 transition-transform duration-200" id="analysis-modal-content">
                <div class="flex items-center justify-between p-4 border-b border-[var(--border-color)]">
                    <h3 class="font-semibold text-lg flex items-center gap-2">
                        <span class="text-emerald-500">📊</span> AI Technical Analysis
                    </h3>
                    <button id="close-modal-btn" class="p-1 hover:bg-[var(--bg-tertiary)] rounded-full transition-colors">
                        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                    </button>
                </div>
                <div class="p-6 overflow-y-auto prose prose-invert max-w-none text-[var(--text-secondary)] leading-relaxed" id="analysis-modal-body">
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        // Close handlers
        modal.querySelector('#close-modal-btn').addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });

        // Trigger open
        requestAnimationFrame(() => {
            modal.classList.remove('opacity-0', 'pointer-events-none');
            modal.querySelector('#analysis-modal-content').classList.remove('scale-95');
        });

        function closeModal() {
            modal.classList.add('opacity-0', 'pointer-events-none');
            modal.querySelector('#analysis-modal-content').classList.add('scale-95');
            setTimeout(() => modal.remove(), 200);
        }
    }

    const body = document.getElementById('analysis-modal-body');
    body.innerHTML = formattedHtml;

    // Show modal
    requestAnimationFrame(() => {
        if (modal) {
            modal.classList.remove('opacity-0', 'pointer-events-none');
            const content = modal.querySelector('#analysis-modal-content');
            if (content) content.classList.remove('scale-95');
        }
    });
}

// Handler for URL Signals
(async function handleUrlSignals() {
    const run = async () => {
        const urlParams = new URLSearchParams(window.location.search);
        const signalType = urlParams.get('signal');
        if (signalType) {
            // Simplified Toast for Terminal
            const toast = document.createElement('div');
            toast.className = 'fixed top-4 right-4 bg-black border border-[var(--neon-green)] text-[var(--neon-green)] px-4 py-2 text-xs terminal-font shadow-lg z-50';
            toast.innerText = `>>> EXEC_SIGNAL: ${signalType}`;
            document.body.appendChild(toast);

            try {
                await fetch(`/api/signal${window.location.search}`);
                toast.innerText = `>>> SIGNAL_COMPLETE: ${signalType}`;
                setTimeout(() => toast.remove(), 2000);
            } catch (e) {
                toast.innerText = `>>> ERROR: ${e.message}`;
                toast.classList.add('text-red-500');
            }
        }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();

    // Fetch SKYNET messages on load and refresh every 60 seconds
    fetchAndRenderSkynet();
    setInterval(fetchAndRenderSkynet, 60 * 1000);

    // Initialize theme and column mode
    initTheme();
    initColumnMode();
})();


// ========== AI QUICK CHAT WIDGET ==========
let quickChatImage = null;

function initQuickChat() {
    const toggleBtn = document.getElementById('ai-chat-toggle');
    const closeBtn = document.getElementById('ai-chat-close');
    const windowEl = document.getElementById('ai-chat-window');
    const inputEl = document.getElementById('ai-chat-input');
    const submitBtn = document.getElementById('ai-chat-submit');
    const messagesEl = document.getElementById('ai-chat-messages');

    if (!toggleBtn || !windowEl) return;

    // Toggle Visibility
    const toggleChat = () => {
        const isHidden = windowEl.classList.contains('hidden');
        if (isHidden) {
            windowEl.classList.remove('hidden');
            requestAnimationFrame(() => {
                windowEl.classList.remove('opacity-0', 'translate-y-4');
            });
            inputEl?.focus();
        } else {
            windowEl.classList.add('opacity-0', 'translate-y-4');
            setTimeout(() => windowEl.classList.add('hidden'), 300);
        }
    };

    toggleBtn.addEventListener('click', toggleChat);
    closeBtn?.addEventListener('click', toggleChat);

    // Paste handler for images
    inputEl?.addEventListener('paste', (e) => {
        const items = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (let item of items) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
                const file = item.getAsFile();
                setQuickChatImage(file);
                e.preventDefault();
            }
        }
    });

    // Enter key submit
    inputEl?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') submitQuickChat();
    });

    submitBtn?.addEventListener('click', submitQuickChat);
}

function setQuickChatImage(file) {
    quickChatImage = file;
    const previewEl = document.getElementById('ai-chat-preview');
    const imgEl = document.getElementById('ai-chat-preview-img');

    if (previewEl && imgEl) {
        imgEl.src = URL.createObjectURL(file);
        previewEl.classList.remove('hidden');
    }
}

window.clearQuickChatImage = function () {
    quickChatImage = null;
    const previewEl = document.getElementById('ai-chat-preview');
    if (previewEl) previewEl.classList.add('hidden');
    document.getElementById('ai-chat-input').focus();
};

async function submitQuickChat() {
    const inputEl = document.getElementById('ai-chat-input');
    const messagesEl = document.getElementById('ai-chat-messages');

    const message = inputEl.value.trim();
    if (!message && !quickChatImage) return;

    // UI: Add User Message
    const userMsgDiv = document.createElement('div');
    userMsgDiv.className = 'text-right mb-2';
    userMsgDiv.innerHTML = `<span class="inline-block bg-[var(--neon-cyan)]/20 text-[var(--neon-cyan)] px-2 py-1 rounded text-[10px] terminal-font border border-[var(--neon-cyan)]/30">${escapeHtml(message || '[Image]')}</span>`;
    messagesEl.appendChild(userMsgDiv);

    // Clear Input
    inputEl.value = '';
    const currentImage = quickChatImage;
    window.clearQuickChatImage(); // Clear UI image state immediately

    // UI: Add Bot Loading
    const botMsgDiv = document.createElement('div');
    botMsgDiv.className = 'text-left mb-2';
    botMsgDiv.innerHTML = `<span class="inline-block text-gray-400 text-[10px] terminal-font animate-pulse">Analyzing via OpenRouter...</span>`;
    messagesEl.appendChild(botMsgDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    try {
        const formData = new FormData();
        formData.append('message', message);
        if (currentImage) formData.append('image', currentImage);

        const res = await fetch('/api/ai-chat-quick', {
            method: 'POST',
            body: formData
        });

        const data = await res.json();

        if (data.status === 'success') {
            botMsgDiv.innerHTML = `<div class="bg-[var(--bg-tertiary)] border border-gray-700 p-2 rounded text-[10px] terminal-font text-gray-300 prose prose-invert max-w-none leading-relaxed">
                ${safeMarkdownParse(data.analysis)}
            </div>`;
        } else {
            botMsgDiv.innerHTML = `<span class="text-red-400 text-[10px]">Error: ${data.message || 'Unknown error'}</span>`;
        }

    } catch (e) {
        botMsgDiv.innerHTML = `<span class="text-red-400 text-[10px]">Connection Failed: ${e.message}</span>`;
    }

    messagesEl.scrollTop = messagesEl.scrollHeight;
}

// Init call
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initQuickChat);
} else {
    initQuickChat();
}
