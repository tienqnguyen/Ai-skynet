const axios = require('axios');
const { logProcess } = require('./logger');

const SCREENSHOT_SERVICE_URL = 'https://api.microlink.io';

/**
 * Executes the screenshot fetching process using Microlink.
 * @param {string} url - The URL to screenshot.
 * @param {string} prompt - The prompt for analysis.
 * @returns {Promise<object>} - Result with image URL.
 */
async function execute(url, prompt) {
    // Microlink requires screenshot=true to return a screenshot metadata
    const fetchUrl = `${SCREENSHOT_SERVICE_URL}/?url=${encodeURIComponent(url)}&screenshot=true&meta=false`;

    logProcess('FETCH_SCREENSHOT', { url }, `Requesting from Microlink`, 'START');

    try {
        const response = await axios.get(fetchUrl);

        // Microlink returns screenshot metadata including a URL
        const screenshotUrl = response.data.data.screenshot.url;

        logProcess('FETCH_SCREENSHOT', { url }, { screenshotUrl }, 'SUCCESS');

        return {
            type: 'screenshot',
            sourceUrl: url,
            screenshotUrl: screenshotUrl,
            prompt: prompt
        };
    } catch (error) {
        logProcess('FETCH_SCREENSHOT', { url }, error.message, 'ERROR');
        throw new Error(`Failed to fetch screenshot from Microlink: ${error.message}`);
    }
}

module.exports = { execute };
