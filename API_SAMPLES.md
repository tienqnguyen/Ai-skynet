# Signal AI - API Endpoint Samples

This document provides a comprehensive list of all available API endpoints with request and response samples.

---

## Table of Contents
1. [External API](#1-external-api)
2. [SKYNET Intelligence API](#2-skynet-intelligence-api)
3. [Trading Signal API](#3-trading-signal-api)
4. [Signal Agent API](#4-signal-agent-api)
5. [Cron Job Management API](#5-cron-job-management-api)
6. [Utility & Data Endpoints](#6-utility--data-endpoints)

---

## 1. External API
Manage general messages and posts.

### POST /api/external/post
Post data to the database.

**Required Headers:**
- `x-api-key: YOUR_API_KEY` (or include `apiKey` in body)

**Sample Request Body:**
```json
{
  "apiKey": "YOUR_API_KEY",
  "type": "market_update",
  "message": "Strong bullish momentum on $NVDA. Resistance at $140.",
  "username": "TradingBot_v1",
  "tags": ["trading", "bullish"],
  "tickers": ["NVDA"],
  "metadata": { "source": "external_scanner" }
}
```

**Sample Response:**
```json
{
  "status": "success",
  "message": "Data posted successfully",
  "data": {
    "type": "market_update",
    "analysis": "Strong bullish momentum on $NVDA. Resistance at $140.",
    "screenshotUrl": null,
    "metadata": { "source": "external_scanner" },
    "source": "external_api",
    "author": "TradingBot_v1",
    "timestamp": "2026-01-31T17:30:47.000Z",
    "id": "firebase_doc_id",
    "tickers": ["NVDA"],
    "tags": ["trading", "bullish"]
  }
}
```

### GET /api/external/messages
Retrieve recent messages with filters.

**Parameters:** `tag`, `ticker`, `keyword`, `limit` (max 20)

**Sample Request:**
`GET /api/external/messages?ticker=NVDA&limit=5`

**Sample Response:**
```json
{
  "status": "success",
  "count": 1,
  "data": [
    {
      "id": "firebase_doc_id",
      "type": "market_update",
      "analysis": "Strong bullish momentum on $NVDA...",
      "author": "TradingBot_v1",
      "createdAt": "2026-01-31T17:30:47.000Z"
    }
  ]
}
```

### DELETE /api/external/delete/:postId
Delete a specific post (Admin only).

**Requirements:** Admin session (visit `?admin=ON`) and confirmation key.

**Sample Request Body:**
```json
{
  "confirmKey": "YOUR_API_KEY"
}
```

---

## 2. SKYNET Intelligence API
Dedicated endpoints for AI intelligence feeds.

### POST /api/skynet/post
**Sample Request Body:**
```json
{
  "apiKey": "YOUR_API_KEY",
  "message": "Abnormal volume detected in $TSLA call options.",
  "source": "skynet_scanner",
  "metadata": { "priority": "high" }
}
```

### GET /api/skynet/messages
**Sample Request:** `GET /api/skynet/messages?limit=10`

---

## 3. Trading Signal API
Specific for algorithmic trading signals.

### POST /api/trading-signals
**Sample Request Body:**
```json
{
  "apiKey": "YOUR_API_KEY",
  "signal": "BUY",
  "ticker": "AAPL",
  "price": 185.50,
  "entry": 185.00,
  "pnl": "+2.5%",
  "metadata": { "strategy": "RSI_Oversold" }
}
```

---

## 4. Signal Agent API
Trigger automated agents (Screenshot, Analyze, RSS, Discord).

### GET /api/signal
General triggers for different signal types.

**Available Signals:** `screenshot`, `analyze`, `discord`, `raw_content`, `rss`

#### Example: Screenshot Signal
`GET /api/signal?signal=screenshot&url=https://tradingview.com&prompt=Analyze+chart`

#### Example: Analyze Signal (HTML Scraper)
`GET /api/signal?signal=analyze&url=https://reuters.com&regex=article-body`

#### Example: Raw Content (Direct Post)
`GET /api/signal?signal=raw_content&content=Manual+Update&tag=test,manual`

#### Example: Discord Signal
`GET /api/signal?signal=discord&channel_id=123456789012345678&prompt=Analyze+latest+news`

---

## 5. Cron Job Management API
CRUD operations for scheduled tasks.

### GET /api/cron
Retrieve all scheduled jobs.

### POST /api/cron
Create a new cron job.
```json
{
  "id": "nvda-daily-scan",
  "name": "Daily NVDA Chart Scan",
  "schedule": "0 9 * * 1-5",
  "url": "http://localhost:3000/api/signal?signal=screenshot&url=https://finance.yahoo.com/quote/NVDA"
}
```

### POST /api/cron/:id/run
Force run a job immediately.

---

## 6. Utility & Data Endpoints

### GET /api/tickers
Returns the global ticker cloud (most frequent tickers).

### GET /api/tags
Returns the global tag cloud.

### GET /api/updates
Returns a list of the most recent 20 events stored in local cache.

### GET /api/me
Check current authentication status and session user details.
