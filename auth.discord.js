const axios = require('axios');

const DISCORD_API_URL = 'https://discord.com/api/v10';
const CLIENT_ID = process.env.DISCORD_CLIENT_ID;
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
const REDIRECT_URI = `http://localhost:${process.env.PORT || 3000}/auth/discord/callback`;

/**
 * Generates the Discord OAuth2 authorization URL.
 */
function getAuthUrl() {
    const params = new URLSearchParams({
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
        response_type: 'code',
        scope: 'identify'
    });
    return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

/**
 * Exchanges an authorization code for an access token.
 */
async function exchangeCode(code) {
    const data = new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: REDIRECT_URI
    });

    const response = await axios.post(`${DISCORD_API_URL}/oauth2/token`, data.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    return response.data; // { access_token, token_type, expires_in, refresh_token, scope }
}

/**
 * Fetches the current user's Discord profile.
 */
async function getUserInfo(accessToken) {
    const response = await axios.get(`${DISCORD_API_URL}/users/@me`, {
        headers: { Authorization: `Bearer ${accessToken}` }
    });
    return response.data; // { id, username, discriminator, avatar, ... }
}

/**
 * Helper to get avatar URL.
 */
function getAvatarUrl(user) {
    if (user.avatar) {
        return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`;
    }
    // Default avatar
    const defaultIndex = parseInt(user.discriminator) % 5;
    return `https://cdn.discordapp.com/embed/avatars/${defaultIndex}.png`;
}

module.exports = { getAuthUrl, exchangeCode, getUserInfo, getAvatarUrl };
