# Signal AI Terminal

Signal AI is a high-performance, terminal-inspired web application designed to act as an intelligence aggregator for financial markets. It combines real-time news feeds, trading signals, social media sentiment (Discord, X/Twitter), and automated AI analysis into a single, cohesive interface.

![Signal AI Terminal Look](<img width="2871" height="1933" alt="image" src="https://github.com/user-attachments/assets/52fffe42-27ca-4656-8985-44e93ec01526" />
)

## Features

- **Multi-Source Intelligence Feed**: Ingests data from RSS feeds, Discord channels, and direct external API requests.
- **AI-Powered Analysis**: Uses advanced AI models to instantly analyze chart screenshots, news articles, and raw data streams, summarizing the sentiment and identifying key market movers.
- **Trading Signals**: Dedicated endpoint and UI for ingesting and displaying algorithmic trading signals.
- **Rich Media Support**: Automatically embeds and formats YouTube videos, audio files, Twitter/X posts, and images.
- **Dynamic Tag & Ticker Clouds**: Automatically extracts cashtags (e.g., $SPY, $NVDA) and hashtags (e.g., #bullish) to build interactive word clouds indicating market focus.
- **Admin Cron Job Manager**: Built-in UI to schedule, run, and pause automated data ingestion tasks (e.g., fetching RSS news every hour).
- **Discord Integration**: Seamlessly pulls messages and media from Discord channels, with OAuth support.
- **Terminal Aesthetics**: A heavily stylized, hacker-themed terminal UI with masonry layouts, interactive modals, and real-time pulse animations.

## Architecture

Signal AI uses a lightweight Node.js/Express backend communicating with a Firebase Firestore database.

- **Backend**: Express.js server (`server.js`) handling API routing, rate limiting, and session management.
- **Frontend**: Vanilla HTML/JS/CSS (`public/app.js`, `public/index.html`) using TailwindCSS for rapid styling.
- **Database**: Firebase Firestore (`firebase.store.js`) for real-time data persistence.
- **Agents**: Specialized worker modules:
  - `ai.analyze.js`: Interfaces with AI vision/language models to analyze text and screenshots.
  - `discord.news.js` & `auth.discord.js`: Handles Discord OAuth and channel message harvesting.
  - `rss.fetch.js`: Parses standard web RSS feeds.
  - `screenshot.fetch.js` & `html.fetch.js`: Headless scraping and rendering for external links.
  - `cron.scheduler.js`: Manages automated interval tasks.

## Setup & Installation

### Prerequisites
- Node.js (v18+ recommended)
- Firebase Account & Project
- (Optional) Discord Developer App for OAuth/Bots
- (Optional) OpenAI / Anthropics API keys for AI capabilities

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/tienqnguyen/Ai-skynet.git
   cd Ai-skynet
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Copy the provided `.env.example` file to `.env`:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and fill in your actual API keys, Firebase configuration, and custom security credentials. **Do not commit your `.env` file to version control.**

4. **Start the server:**
   ```bash
   npm start
   # or for development with auto-restart:
   npm run dev
   ```

5. **Access the Application:**
   Open your browser and navigate to `http://localhost:3000`.

## API Documentation

Signal AI provides a robust REST API for pushing data into the terminal. Refer to the specific markdown files for detailed endpoints:

- `API_DOCUMENTATION.md`: Comprehensive API details and parameters.
- `API_QUICK_REFERENCE.md`: Short, concise summaries of endpoints for quick access.
- `API_SAMPLES.md`: Example payloads for various post types (news, charts, signals).

**Authentication:** 
Most external endpoints require an `x-api-key` header (or `apiKey` in the POST body), which should match the `API_KEY` defined in your `.env` file.

## Admin Tools

Access the Admin Cron Manager by navigating to `http://localhost:3000/admin.html`. 
You will be prompted for an admin password, which corresponds to the `ADMIN_PASSWORD` defined in your `.env` file. From there, you can schedule fetching from Discord, RSS endpoints, or any custom API endpoints.

## Contributing

Pull requests are welcome. For major changes, please open an issue first to discuss what you would like to change.

## License

[MIT](https://choosealicense.com/licenses/mit/)
