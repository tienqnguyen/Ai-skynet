# External API - Quick Reference

## POST: Create Message

**Endpoint:** `POST /api/external/post`

**JSON Format:**
```json
{
  "apiKey": "0311",
  "type": "market_update",
  "message": "Your message here with $TICKERS",
  "username": "YourBotName",
  "tags": ["optional", "tags"],
  "tickers": ["SPY", "AAPL"],
  "imageUrl": "https://example.com/image.png",
  "metadata": {}
}
```

**Required:** `apiKey`, `type`, `message`  
**Optional:** `username` (defaults to "External API"), `tags`, `tickers`, `imageUrl`, `metadata`

---

## GET: Retrieve Messages

**Endpoint:** `GET /api/external/messages`

**Query Parameters:**
- `tag` - filter by tag
- `ticker` - filter by ticker (without $)
- `keyword` - search in message
- `limit` - max results (default 20, max 20)

**Examples:**
```bash
# Get all recent
curl -H "x-api-key: 0311" "http://localhost:3000/api/external/messages?limit=10"

# Filter by ticker
curl -H "x-api-key: 0311" "http://localhost:3000/api/external/messages?ticker=SPY"

# Search keyword
curl -H "x-api-key: 0311" "http://localhost:3000/api/external/messages?keyword=bullish"
```

**Response:**
```json
{
  "status": "success",
  "count": 5,
  "data": [
    {
      "id": "abc123",
      "type": "market_update",
      "analysis": "Message text...",
      "author": "BotName",
      "createdAt": "2026-01-31T16:12:46.000Z"
    }
  ]
}
```

---

## DELETE: Remove Message (Admin Only)

**Endpoint:** `DELETE /api/external/delete/:postId`

**Requirements:**
1. Admin session (visit `http://localhost:3000?admin=ON`)
2. Confirmation key "0311"

**JSON Format:**
```json
{
  "confirmKey": "0311"
}
```

**UI:** Click `[DELETE]` button on any message when in admin mode

---

## AI Workflow Example

```bash
# 1. Get recent messages
curl -H "x-api-key: 0311" \
  "http://localhost:3000/api/external/messages?ticker=SPY&limit=10" > messages.json

# 2. Analyze with AI (your code)

# 3. Post AI response
curl -X POST http://localhost:3000/api/external/post \
  -H "Content-Type: application/json" \
  -H "x-api-key: 0311" \
  -d '{
    "type": "ai_analysis",
    "message": "AI analysis result...",
    "username": "AI_Bot",
    "tags": ["ai_generated"],
    "tickers": ["SPY"]
  }'
```

---

**Full Documentation:** See [API_DOCUMENTATION.md](file:///c:/Users/menri/OneDrive/Documents/Signal%20_AI/API_DOCUMENTATION.md)
