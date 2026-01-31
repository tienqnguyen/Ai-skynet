const { Client, GatewayIntentBits } = require('discord.js');
const { logProcess } = require('./logger');

/**
 * Fetches recent news from a specific Discord channel.
 * @param {string} [customChannelId] - Optional custom channel ID to fetch from.
 * @returns {Promise<object>} - News data.
 */
async function execute(customChannelId) {
    const token = process.env.DISCORD_TOKEN;
    const channelId = customChannelId || process.env.DISCORD_CHANNEL_ID;

    if (!token || !channelId) {
        logProcess('DISCORD_FETCH', null, 'Discord configuration incomplete', 'ERROR');
        return { message: 'Discord configuration incomplete', items: [] };
    }

    logProcess('DISCORD_FETCH', { channelId }, 'Connecting to Discord API...', 'START');

    const client = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.MessageContent
        ]
    });

    try {
        await client.login(token);

        const channel = await client.channels.fetch(channelId);
        if (!channel || !channel.isTextBased()) {
            throw new Error('Channel not found or is not text-based');
        }

        const messages = await channel.messages.fetch({ limit: 10 });

        // Map messages to a clean format
        const news = messages.map(msg => {
            const tweetMatch = msg.content.match(/https?:\/\/(?:www\.)?(?:twitter|x)\.com\/\w+\/status\/\d+/);
            return {
                id: msg.id,
                author: msg.author.username,
                isBot: msg.author.bot,
                content: msg.content,
                tweetUrl: tweetMatch ? tweetMatch[0] : null,
                timestamp: msg.createdAt.toISOString(),
                attachments: msg.attachments.map(a => a.url)
            };
        });

        logProcess('DISCORD_FETCH', { channelId, channelName: channel.name }, `Successfully fetched ${news.length} messages`, 'SUCCESS');

        client.destroy();

        return {
            type: 'discord_news',
            channelName: channel.name,
            items: news,
            count: news.length
        };
    } catch (error) {
        logProcess('DISCORD_FETCH', null, error.message, 'ERROR');
        if (client) client.destroy();
        throw new Error(`Discord fetch failed: ${error.message}`);
    }
}

module.exports = { execute };
