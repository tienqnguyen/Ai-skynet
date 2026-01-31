const admin = require('firebase-admin');
const { logProcess } = require('./logger');

const normalizeKey = (key) => {
    if (!key) return undefined;
    let cleaned = key.trim().replace(/^"|"$/g, '');
    cleaned = cleaned.replace(/\\n/g, '\n');
    return cleaned;
};

const serviceAccount = {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: normalizeKey(process.env.FIREBASE_PRIVATE_KEY),
};

if (serviceAccount.projectId && serviceAccount.clientEmail && serviceAccount.privateKey) {
    try {
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            databaseURL: `https://${serviceAccount.projectId}.firebaseio.com`
        });
        console.log('[FIREBASE] Admin SDK initialized successfully.');
    } catch (e) {
        console.error('[FIREBASE] Initialization error:', e.message);
    }
} else {
    console.warn('[FIREBASE] Configuration incomplete. Firebase service will be mocked.');
}

const db = admin.apps.length ? admin.firestore() : null;

/**
 * Stores data into Firebase Firestore and returns the result.
 * @param {object} data - Data to store.
 * @returns {Promise<object>} - Result of storage operation.
 */
async function store(data) {
    logProcess('FIREBASE_STORE', { type: data.type }, 'Initiating storage...', 'START');

    if (!db) {
        logProcess('FIREBASE_STORE', { type: data.type }, 'Firebase not initialized, mocking success', 'WARN');
        return { ...data, stored: true, id: 'mock-id-' + Date.now() };
    }

    try {
        const collectionName = 'signal_events';
        const docRef = await db.collection(collectionName).add({
            ...data,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        logProcess('FIREBASE_STORE', { type: data.type }, { docId: docRef.id }, 'SUCCESS');

        return {
            ...data,
            stored: true,
            id: docRef.id
        };
    } catch (error) {
        logProcess('FIREBASE_STORE', { type: data.type }, error.message, 'ERROR');
        throw new Error(`Firebase storage failed: ${error.message}`);
    }
}

/**
 * Extracts tickers ($SYMBOL) from text and stores them in a separate collection.
 * @param {string} text - Text to extract tickers from.
 * @param {string} signalId - Reference to the parent signal.
 * @param {string} signalType - Type of signal.
 */
async function storeTickers(text, signalId, signalType) {
    if (!db || !text) return [];

    // Extract tickers like $AAPL, $BTC, $C
    const tickerRegex = /\$([A-Z]{1,5})/gi;
    const matches = text.match(tickerRegex) || [];

    // Strip the '$' to get clean ticker symbol
    const tickers = [...new Set(matches.map(t => t.replace('$', '').toUpperCase()))];

    if (tickers.length === 0) return [];

    try {
        const batch = db.batch();
        for (const ticker of tickers) {
            const tickerRef = db.collection('tickers').doc();
            batch.set(tickerRef, {
                ticker: ticker, // Saved without $
                signalId: signalId,
                signalType: signalType,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        await batch.commit();

        // Removed duplicate storage to Tags per newer requirement:
        // System_Tags should only be hasthtags (#), not tickers ($)
        // await storeTags(tickers, signalId, signalType);

        logProcess('TICKER_STORE', { count: tickers.length }, tickers.join(', '), 'SUCCESS');
        return tickers;
    } catch (error) {
        logProcess('TICKER_STORE', {}, error.message, 'ERROR');
        return [];
    }
}

/**
 * Extracts hashtags (#TAG) from text and stores them in a separate collection.
 * @param {string} text - Text to extract tags from.
 * @param {string} signalId - Reference to the parent signal.
 * @param {string} signalType - Type of signal.
 */
async function storeHashtags(text, signalId, signalType) {
    if (!db || !text) return [];

    // Extract hashtags like #AI, #Crypto, #Tech
    const tagRegex = /#([a-zA-Z0-9_]+)/gi;
    const matches = text.match(tagRegex) || [];

    // Keep unique matches including #
    const tags = [...new Set(matches)];

    if (tags.length === 0) return [];

    try {
        await storeTags(tags, signalId, signalType);
        logProcess('HASHTAG_STORE', { count: tags.length }, tags.join(', '), 'SUCCESS');
        return tags;
    } catch (error) {
        logProcess('HASHTAG_STORE', {}, error.message, 'ERROR');
        return [];
    }
}

/**
 * Stores tags in a separate collection for later analysis.
 * @param {string[]} tags - Array of tags.
 * @param {string} signalId - Reference to the parent signal.
 * @param {string} signalType - Type of signal.
 */
async function storeTags(tags, signalId, signalType) {
    if (!db || !tags || tags.length === 0) return [];

    try {
        const batch = db.batch();
        for (const tag of tags) {
            const tagRef = db.collection('tags').doc();
            batch.set(tagRef, {
                tag: tag.trim(),
                isTicker: tag.startsWith('$'),
                signalId: signalId,
                signalType: signalType,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        await batch.commit();
        logProcess('TAG_STORE', { count: tags.length }, tags.join(', '), 'SUCCESS');
        return tags;
    } catch (error) {
        logProcess('TAG_STORE', {}, error.message, 'ERROR');
        return [];
    }
}

/**
 * Gets all tickers with their counts for display.
 */
async function getTickerCloud() {
    if (!db) return [];

    try {
        const snapshot = await db.collection('tickers')
            .orderBy('createdAt', 'desc')
            .limit(100)
            .get();

        const tickerCounts = {};
        snapshot.docs.forEach(doc => {
            const t = doc.data().ticker;
            tickerCounts[t] = (tickerCounts[t] || 0) + 1;
        });

        return Object.entries(tickerCounts)
            .map(([ticker, count]) => ({ ticker, count }))
            .sort((a, b) => b.count - a.count);
    } catch (error) {
        return [];
    }
}

/**
 * Gets all tags with their counts for display.
 */
async function getTagCloud() {
    if (!db) return [];

    try {
        const snapshot = await db.collection('tags')
            .orderBy('createdAt', 'desc')
            .limit(200)
            .get();

        const tagCounts = {};
        snapshot.docs.forEach(doc => {
            const t = doc.data().tag;
            tagCounts[t] = (tagCounts[t] || 0) + 1;
        });

        return Object.entries(tagCounts)
            .map(([tag, count]) => ({ tag, count }))
            .sort((a, b) => b.count - a.count);
    } catch (error) {
        return [];
    }
}

/**
 * Updates a post with AI analysis results.
 * @param {string} postId - The document ID of the post.
 * @param {string} analysis - The AI analysis text.
 */
async function updatePostAnalysis(postId, analysis) {
    if (!db || !postId) return null;

    try {
        const docRef = db.collection('signal_events').doc(postId);
        await docRef.update({
            aiAnalysis: analysis,
            aiAnalyzedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        logProcess('POST_ANALYSIS_UPDATE', { postId }, 'Analysis saved', 'SUCCESS');
        return { postId, analysis };
    } catch (error) {
        logProcess('POST_ANALYSIS_UPDATE', { postId }, error.message, 'ERROR');
        throw error;
    }
}

/**
 * Gets AI analysis for a specific post.
 * @param {string} postId - The document ID of the post.
 */
async function getPostAnalysis(postId) {
    if (!db || !postId) return null;

    try {
        const doc = await db.collection('signal_events').doc(postId).get();
        if (doc.exists) {
            const data = doc.data();
            return data.aiAnalysis || null;
        }
        return null;
    } catch (error) {
        return null;
    }
}

/**
 * Retrieves messages from Firebase with optional filtering.
 * @param {object} filters - Filter options { tag, ticker, keyword, limit }
 * @returns {Promise<array>} - Array of messages
 */
async function getMessages(filters = {}) {
    if (!db) {
        logProcess('GET_MESSAGES', filters, 'Firebase not initialized', 'WARN');
        return [];
    }

    try {
        const { tag, ticker, keyword, limit = 20 } = filters;
        const maxLimit = Math.min(limit, 20); // Enforce max 20

        let query = db.collection('signal_events')
            .orderBy('createdAt', 'desc')
            .limit(maxLimit);

        const snapshot = await query.get();
        let messages = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data(),
            createdAt: doc.data().createdAt?.toDate?.()?.toISOString() || null
        }));

        // Apply filters in-memory (since Firestore has limitations on complex queries)
        if (tag) {
            // Get signal IDs that have this tag
            const tagSnapshot = await db.collection('tags')
                .where('tag', '==', tag)
                .get();
            const signalIds = new Set(tagSnapshot.docs.map(doc => doc.data().signalId));
            messages = messages.filter(msg => signalIds.has(msg.id));
        }

        if (ticker) {
            // Get signal IDs that have this ticker
            const tickerSnapshot = await db.collection('tickers')
                .where('ticker', '==', ticker.toUpperCase())
                .get();
            const signalIds = new Set(tickerSnapshot.docs.map(doc => doc.data().signalId));
            messages = messages.filter(msg => signalIds.has(msg.id));
        }

        if (keyword) {
            // Search in analysis field
            const keywordLower = keyword.toLowerCase();
            messages = messages.filter(msg =>
                msg.analysis?.toLowerCase().includes(keywordLower)
            );
        }

        // Limit again after filtering
        messages = messages.slice(0, maxLimit);

        logProcess('GET_MESSAGES', { count: messages.length, filters }, 'Messages retrieved', 'SUCCESS');
        return messages;
    } catch (error) {
        logProcess('GET_MESSAGES', filters, error.message, 'ERROR');
        return [];
    }
}

/**
 * Deletes a post and all related data (tags, tickers).
 * @param {string} postId - The document ID to delete.
 * @returns {Promise<object>} - Result of deletion.
 */
async function deletePost(postId) {
    if (!db || !postId) {
        throw new Error('Firebase not initialized or invalid post ID');
    }

    try {
        // Delete the main document
        await db.collection('signal_events').doc(postId).delete();

        // Delete related tags
        const tagSnapshot = await db.collection('tags')
            .where('signalId', '==', postId)
            .get();
        const tagBatch = db.batch();
        tagSnapshot.docs.forEach(doc => tagBatch.delete(doc.ref));
        await tagBatch.commit();

        // Delete related tickers
        const tickerSnapshot = await db.collection('tickers')
            .where('signalId', '==', postId)
            .get();
        const tickerBatch = db.batch();
        tickerSnapshot.docs.forEach(doc => tickerBatch.delete(doc.ref));
        await tickerBatch.commit();

        logProcess('DELETE_POST', { postId }, 'Post and related data deleted', 'SUCCESS');
        return { success: true, postId };
    } catch (error) {
        logProcess('DELETE_POST', { postId }, error.message, 'ERROR');
        throw error;
    }
}

/**
 * Stores SKYNET intelligence message from external analysis server.
 * @param {object} data - SKYNET message data { message, metadata, timestamp }
 * @returns {Promise<object>} - Result of storage operation
 */
async function storeSkynetMessage(data) {
    if (!db) {
        logProcess('SKYNET_STORE', {}, 'Firebase not initialized', 'WARN');
        return { ...data, stored: false };
    }

    try {
        const docRef = await db.collection('skynet').add({
            message: data.message || '',
            metadata: data.metadata || {},
            source: data.source || 'external_analysis',
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        logProcess('SKYNET_STORE', { id: docRef.id }, 'SKYNET message stored', 'SUCCESS');

        return {
            ...data,
            stored: true,
            id: docRef.id
        };
    } catch (error) {
        logProcess('SKYNET_STORE', {}, error.message, 'ERROR');
        throw new Error(`SKYNET storage failed: ${error.message}`);
    }
}

/**
 * Gets recent SKYNET messages for display.
 * @param {number} limit - Number of messages to retrieve (default 10)
 * @returns {Promise<array>} - Array of SKYNET messages
 */
async function getSkynetMessages(limit = 10) {
    if (!db) return [];

    try {
        const snapshot = await db.collection('skynet')
            .orderBy('createdAt', 'desc')
            .limit(limit)
            .get();

        const messages = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data(),
            createdAt: doc.data().createdAt?.toDate?.()?.toISOString() || null
        }));

        return messages;
    } catch (error) {
        logProcess('SKYNET_GET', {}, error.message, 'ERROR');
        return [];
    }
}

/**
 * Gets the last processed ID for a specific tracker.
 * @param {string} trackerName - Name of the tracker (e.g., 'rss_last_guid', 'discord_last_msg_id')
 * @returns {Promise<string|null>} - The last ID or null.
 */
async function getLastId(trackerName) {
    if (!db || !trackerName) return null;

    try {
        const doc = await db.collection('system_state').doc('ingestion_tracker').get();
        if (doc.exists) {
            return doc.data()[trackerName] || null;
        }
        return null;
    } catch (error) {
        logProcess('GET_LAST_ID', { trackerName }, error.message, 'ERROR');
        return null;
    }
}

/**
 * Updates the last processed ID for a specific tracker.
 * @param {string} trackerName - Name of the tracker.
 * @param {string} id - The ID to save.
 */
async function setLastId(trackerName, id) {
    if (!db || !trackerName || !id) return;

    try {
        const docRef = db.collection('system_state').doc('ingestion_tracker');
        await docRef.set({
            [trackerName]: id,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        // logProcess('SET_LAST_ID', { trackerName, id }, 'Tracker updated', 'SUCCESS');
    } catch (error) {
        logProcess('SET_LAST_ID', { trackerName }, error.message, 'ERROR');
    }
}

/**
 * Stores a Trading Signal.
 * @param {object} data - Signal data { signal, ticker, price, metadata, etc. }
 * @returns {Promise<object>}
 */
async function storeTradingSignal(data) {
    if (!db) {
        logProcess('SIGNAL_STORE', {}, 'Firebase not initialized', 'WARN');
        return { ...data, stored: false };
    }

    try {
        const docRef = await db.collection('trading_signals').add({
            ...data,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        logProcess('SIGNAL_STORE', { id: docRef.id, ticker: data.ticker }, 'Trading Signal stored', 'SUCCESS');
        return { ...data, stored: true, id: docRef.id };
    } catch (error) {
        logProcess('SIGNAL_STORE', {}, error.message, 'ERROR');
        throw error;
    }
}

/**
 * Gets recent Trading Signals.
 * @param {number} limit - Number of signals to retrieve (default 10)
 * @returns {Promise<array>}
 */
async function getTradingSignals(limit = 10) {
    if (!db) return [];

    try {
        const snapshot = await db.collection('trading_signals')
            .orderBy('createdAt', 'desc')
            .limit(limit)
            .get();

        return snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data(),
            createdAt: doc.data().createdAt?.toDate?.()?.toISOString() || null
        }));
    } catch (error) {
        logProcess('SIGNAL_GET', {}, error.message, 'ERROR');
        return [];
    }
}

module.exports = {
    store,
    storeTickers,
    storeHashtags,
    storeTags,
    getTickerCloud,
    getTagCloud,
    updatePostAnalysis,
    getPostAnalysis,
    getMessages,
    deletePost,
    storeSkynetMessage,
    getSkynetMessages,
    getLastId,
    setLastId,
    storeTradingSignal,
    getTradingSignals
};
