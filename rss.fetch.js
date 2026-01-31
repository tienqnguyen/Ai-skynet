const Parser = require('rss-parser');
const { logProcess } = require('./logger');

const parser = new Parser();
const RSS_URL = 'https://www.financialjuice.com/feed.ashx?xy=rss';

/**
 * Fetches and parses the FinancialJuice RSS feed.
 * @returns {Promise<object>} - Clean news data.
 */
async function execute() {
    logProcess('RSS_FETCH', { url: RSS_URL }, 'Initiating RSS fetch...', 'START');

    try {
        const feed = await parser.parseURL(RSS_URL);

        // Map to standard format
        const items = feed.items.map(item => ({
            title: item.title,
            link: item.link,
            pubDate: item.pubDate,
            content: item.contentSnippet || item.content || '',
            id: item.guid || item.link
        }));

        logProcess('RSS_FETCH', null, `Successfully fetched ${items.length} news items`, 'SUCCESS');

        return {
            type: 'rss_news',
            source: 'FinancialJuice',
            items: items.slice(0, 10), // Limit to top 10 for terminal display
            count: items.length
        };
    } catch (error) {
        logProcess('RSS_FETCH', null, `RSS Fetch failed: ${error.message}`, 'ERROR');
        throw new Error(`RSS fetch failed: ${error.message}`);
    }
}

module.exports = { execute };
