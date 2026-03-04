# Cron Job Admin Page

## Access
- **URL**: `http://localhost:3000/admin.html`
- **Password**: `YOUR_ADMIN_PASSWORD`

## Features

### 1. Job Management
- **Add Jobs**: Create new scheduled tasks
- **Edit Jobs**: Modify existing cron jobs
- **Delete Jobs**: Remove cron jobs
- **Pause/Resume**: Toggle job status

### 2. Manual Triggers
- Run any job immediately with the "Run Now" button
- See response from the endpoint

### 3. Cron Schedule Format
Format: `minute hour day month weekday`

**Examples:**
```
0 9 * * *        - Every day at 9:00 AM
*/15 * * * *     - Every 15 minutes
0 */6 * * *      - Every 6 hours
0 0 * * 0        - Every Sunday at midnight
30 14 * * 1-5    - Weekdays at 2:30 PM
```

### 4. Common Signal Endpoints

**Raw Content:**
```
http://localhost:3000/api/signal?signal=raw_content&content=Your+message&tag=tag1,tag2
```

**Screenshot:**
```
http://localhost:3000/api/signal?signal=screenshot&url=https://example.com&prompt=Analyze+this
```

**Analyze:**
```
http://localhost:3000/api/signal?signal=analyze&url=https://example.com&prompt=Summarize
```

**RSS Feed:**
```
http://localhost:3000/api/signal?signal=rss
```

**Discord:**
```
http://localhost:3000/api/signal?signal=discord&channel_id=YOUR_CHANNEL_ID&prompt=Summarize
```

## Example Cron Jobs

### Daily Market Analysis
- **Name**: Daily Market Analysis
- **Schedule**: `0 9 * * 1-5` (Weekdays at 9 AM)
- **URL**: `http://localhost:3000/api/signal?signal=analyze&url=https://finance.yahoo.com&prompt=Summarize+market+news`

### Hourly RSS Check
- **Name**: Hourly RSS Feed
- **Schedule**: `0 * * * *` (Every hour)
- **URL**: `http://localhost:3000/api/signal?signal=rss`

### Screenshot Trading Charts
- **Name**: Chart Screenshot
- **Schedule**: `0 16 * * 1-5` (Weekdays at 4 PM)
- **URL**: `http://localhost:3000/api/signal?signal=screenshot&url=https://www.tradingview.com/chart/&prompt=Capture+charts`

## Data Storage
- Cron jobs are stored in browser's `localStorage`
- Data persists across sessions
- Export/import functionality can be added if needed

## Notes
- This is a frontend-only scheduler (jobs are stored locally)
- For actual server-side cron execution, you'll need to integrate with a cron library like `node-cron`
- The "Run Now" button triggers jobs immediately for testing
- Jobs marked as "Paused" won't execute (when server-side execution is implemented)

## Future Enhancements
- Server-side cron execution with `node-cron`
- Job execution history/logs
- Email notifications on job completion
- Retry logic for failed jobs
- Export/import job configurations
