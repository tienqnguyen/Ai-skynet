const OpenAI = require('openai');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { logProcess } = require('./logger');

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_CHAT_KEY = process.env.OPENROUTER_CHAT_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// --- MODEL CONFIGURATION ---
// Configurable models per signal type
const MODEL_CONFIG = {
    'quick_chat': {
        primary: "nvidia/nemotron-nano-12b-v2-vl:free",
        backup1: "meta-llama/llama-3-8b-instruct:free",
        backup2: "mistralai/mixtral-8x7b-instruct"
    },
    'discord_news': {
        primary: "google/gemini-2.0-flash-001",
        backup1: "meta-llama/llama-3-8b-instruct",
        backup2: "gemini-pro" // Direct Google
    },
    'analyze': { // Web Analysis
        primary: "google/gemini-2.0-flash-001",
        backup1: "anthropic/claude-3-haiku",
        backup2: "gemini-pro"
    },
    'screenshot': {
        primary: "google/gemini-2.0-flash-001",
        backup1: "meta-llama/llama-3.2-11b-vision-instruct",
        backup2: "gemini-1.5-flash"
    },
    'chart_analysis': { // For Post-Image Analysis
        primary: "google/gemini-2.0-flash-001",
        backup1: "meta-llama/llama-3.2-11b-vision-instruct",
        backup2: "gemini-1.5-flash"
    },
    'default': {
        primary: "google/gemini-2.0-flash-001",
        backup1: "meta-llama/llama-3-8b-instruct",
        backup2: "gemini-pro"
    }
};

const openRouter = OPENROUTER_API_KEY ? new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: OPENROUTER_API_KEY,
}) : null;

const chatRouter = OPENROUTER_CHAT_KEY ? new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: OPENROUTER_CHAT_KEY,
}) : null;

// Direct Gemini Client
const googleAI = GEMINI_API_KEY ? new GoogleGenerativeAI(GEMINI_API_KEY) : null;

// Helper: Try models in sequence
async function tryModels(data, prompt, isImage = false, signalType = 'default') {
    const errors = [];
    const config = MODEL_CONFIG[signalType] || MODEL_CONFIG['default'];

    // Select router based on signal type
    const router = (signalType === 'quick_chat' && chatRouter) ? chatRouter : openRouter;

    // --- STRATEGY 1: OpenRouter (Primary) ---
    if (router) {
        try {
            logProcess('AI_TRY', { model: `OpenRouter/${config.primary}`, type: signalType }, 'Attempting Primary Model...', 'START');
            const response = await router.chat.completions.create({
                model: config.primary,
                messages: buildMessages(data, prompt, isImage),
            });
            return response.choices[0].message.content;
        } catch (e) {
            logProcess('AI_FAIL', { model: 'Primary' }, e.message, 'WARNING');
            errors.push(`Primary: ${e.message}`);
        }
    }

    // --- STRATEGY 2: OpenRouter (Backup - Configured) ---
    if (router) {
        try {
            logProcess('AI_TRY', { model: `OpenRouter/${config.backup1}`, type: signalType }, 'Attempting Backup Model 1...', 'START');
            const response = await router.chat.completions.create({
                model: config.backup1,
                messages: buildMessages(data, prompt, isImage),
            });
            return response.choices[0].message.content;
        } catch (e) {
            logProcess('AI_FAIL', { model: 'Backup 1' }, e.message, 'WARNING');
            errors.push(`Backup 1: ${e.message}`);
        }
    }

    // --- STRATEGY 3: Google Gemini Direct API (Ultimate Backup) ---
    if (googleAI) {
        try {
            logProcess('AI_TRY', { model: `Google/${config.backup2}`, type: signalType }, 'Attempting Direct Gemini API...', 'START');
            const model = googleAI.getGenerativeModel({ model: config.backup2 });

            let result;
            if (isImage) {
                if (data && typeof data === 'string' && data.startsWith('data:image')) {
                    const base64Data = data.split(',')[1];
                    const mimeType = data.split(';')[0].split(':')[1];

                    result = await model.generateContent([
                        prompt,
                        { inlineData: { data: base64Data, mimeType: mimeType } }
                    ]);
                } else {
                    throw new Error("Direct Gemini Image URL not implemented yet, enables base64 only");
                }
            } else {
                result = await model.generateContent(prompt + JSON.stringify(data));
            }

            return result.response.text();

        } catch (e) {
            logProcess('AI_FAIL', { model: 'Google Direct' }, e.message, 'WARNING');
            errors.push(`Google Direct: ${e.message}`);
        }
    }

    throw new Error(`All AI models failed for ${signalType}. Errors: ${errors.join(' | ')}`);
}

function buildMessages(data, prompt, isImage) {
    if (isImage) {
        // Data is usually the image URL or base64
        return [{
            role: "user",
            content: [
                { type: "text", text: prompt || "Analyze this image." },
                { type: "image_url", image_url: { "url": data } } // data is the url/base64
            ]
        }];
    } else {
        // Data is an object (items, contentSnippet, etc.)
        const instruction = prompt || "Analyze the following data:";
        let combinedPrompt = `INSTRUCTION: ${instruction}\n\nDATA:\n${JSON.stringify(data, null, 2)}`;
        return [{ role: "user", content: combinedPrompt }];
    }
}


/**
 * Analyzes an image or content using AI.
 * @param {object} data - Data containing screenshotUrl or direct content.
 * @returns {Promise<object>} - Analysis result.
 */
async function execute(data) {
    const { screenshotUrl, prompt, type } = data;
    logProcess('AI_ANALYSIS', { type, prompt }, 'Starting Multi-Model Analysis...', 'START');

    try {
        let analysis = '';
        if (screenshotUrl) {
            analysis = await tryModels(screenshotUrl, prompt || "Analyze this image and provide market sentiment.", true, type);
        } else if (data.contentSnippet || data.items) {
            // Pass relevant data part
            const payload = data.contentSnippet ? { content: data.contentSnippet } : { items: data.items };
            // Use type from data (e.g., 'discord_news', 'analyze') 
            analysis = await tryModels(payload, prompt || "Analyze this data.", false, type);
        } else {
            analysis = "No content to analyze.";
        }

        logProcess('AI_ANALYSIS', { prompt }, { analysis: analysis.substring(0, 50) + '...' }, 'SUCCESS');

        return {
            ...data,
            analysis: analysis,
            timestamp: new Date().toISOString()
        };
    } catch (error) {
        logProcess('AI_ANALYSIS', { prompt }, error.message, 'ERROR');
        // Don't throw fatal error to keep app running, just return error state
        return {
            ...data,
            analysis: `⚠️ AI Analysis Unavailable: ${error.message}`,
            timestamp: new Date().toISOString()
        };
    }
}

/**
 * Analyzes a chart image (base64) for technical analysis using AI.
 * @param {string} base64Image - The base64-encoded image data URL.
 * @param {string} prompt - The prompt for the AI.
 * @returns {Promise<string>} - The AI analysis result.
 */
async function analyzeChartImage(base64Image, prompt) {
    try {
        logProcess('CHART_ANALYSIS', {}, 'Starting Multi-Model Analysis...', 'START');
        // Use 'chart_analysis' config
        return await tryModels(base64Image, prompt, true, 'chart_analysis');
    } catch (e) {
        logProcess('CHART_ANALYSIS', {}, e.message, 'ERROR');
        return `⚠️ Analysis Failed: ${e.message}`;
    }
}

module.exports = { execute, analyzeChartImage };
