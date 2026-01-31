const axios = require('axios');
const { logProcess } = require('./logger');

/**
 * Fetches HTML content using a Cloudflare worker.
 * @param {string} url - The URL to fetch HTML from.
 * @returns {Promise<string>} - The fetched HTML/text content.
 */
async function execute(url, regex = null) {
    const fetchUrl = `https://fetch-html.tienqnguyen95.workers.dev/?url=${encodeURIComponent(url)}`;

    logProcess('FETCH_HTML', { url }, `Requesting from fetch-html worker`, 'START');

    try {
        const response = await axios.get(fetchUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9'
            }
        });

        // Helper to strip HTML tags and normalize whitespace
        const stripHtml = (html) => {
            return html
                .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // Remove scripts
                .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')   // Remove styles
                .replace(/<[^>]+>/g, ' ')                                           // Remove all other tags
                .replace(/\s+/g, ' ')                                               // Normalize whitespace
                .trim();
        };

        // Assuming the worker returns raw text or a JSON with a 'content' field.
        let rawContent = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);

        // Apply Regex Filter if provided
        if (regex) {
            try {
                const match = rawContent.match(new RegExp(regex, 'is'));
                if (match) {
                    rawContent = match[1] || match[0];
                    logProcess('HTML_FILTER', { regex }, 'Successfully filtered content with regex', 'INFO');
                } else {
                    logProcess('HTML_FILTER', { regex }, 'No match found for regex, using full content', 'WARNING');
                }
            } catch (error) {
                logProcess('HTML_FILTER', { regex }, `Regex error: ${error.message}`, 'ERROR');
            }
        }

        const cleanContent = stripHtml(rawContent);

        logProcess('FETCH_HTML', { url }, { contentSnippet: cleanContent.substring(0, 100) + '...' }, 'SUCCESS');

        return cleanContent;
    } catch (error) {
        logProcess('FETCH_HTML', { url }, error.message, 'ERROR');
        throw new Error(`Failed to fetch HTML: ${error.message}`);
    }
}

module.exports = { execute };
