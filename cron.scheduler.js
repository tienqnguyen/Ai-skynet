const cron = require('node-cron');
const fs = require('fs');
const path = require('path');
const fetch = (...args) => import('node-fetch').then(({ default: fetch }) => fetch(...args));

// Path to store cron jobs
const JOBS_FILE = path.join(__dirname, 'cron-jobs.json');
const PORT = process.env.PORT || 3000;

class CronScheduler {
    constructor() {
        this.jobs = {}; // Map of id -> cronTask (the running node-cron task)
        this.definitions = []; // Array of job definitions
        this.init();
    }

    init() {
        this.loadDefinitions();
        this.startAll();
    }

    loadDefinitions() {
        try {
            if (fs.existsSync(JOBS_FILE)) {
                this.definitions = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8'));
            } else {
                // Default jobs if file doesn't exist
                this.definitions = this.getDefaultJobs();
                this.saveDefinitions();
            }
        } catch (error) {
            console.error('Error loading cron definitions:', error);
            this.definitions = [];
        }
    }

    saveDefinitions() {
        try {
            fs.writeFileSync(JOBS_FILE, JSON.stringify(this.definitions, null, 2));
        } catch (error) {
            console.error('Error saving cron definitions:', error);
        }
    }

    getDefaultJobs() {
        return [
            {
                id: 'default_1',
                name: "RSS Feed Check",
                schedule: "*/5 * * * *",
                url: `http://localhost:${PORT}/api/signal?signal=rss`,
                description: "Check RSS feeds every 5 minutes",
                status: "active"
            },
            {
                id: 'default_2',
                name: "Market News Analysis",
                schedule: "*/10 * * * *",
                url: `http://localhost:${PORT}/api/signal?signal=analyze&url=https://finance.yahoo.com/news&prompt=Summarize+latest+market+news`,
                description: "Analyze Yahoo Finance news every 10 minutes",
                status: "active"
            },
            {
                id: 'default_3',
                name: "TradingView Screenshot",
                schedule: "*/15 * * * *",
                url: `http://localhost:${PORT}/api/signal?signal=screenshot&url=https://www.tradingview.com/chart/&prompt=Capture+market+charts`,
                description: "Screenshot TradingView charts every 15 minutes",
                status: "active"
            },
            {
                id: 'default_4',
                name: "Crypto Market Update",
                schedule: "*/20 * * * *",
                url: `http://localhost:${PORT}/api/signal?signal=analyze&url=https://www.investing.com/crypto/&prompt=Analyze+crypto+market+trends`,
                description: "Analyze crypto market every 20 minutes",
                status: "active"
            },
            {
                id: 'default_5',
                name: "Stock Screener",
                schedule: "*/30 * * * *",
                url: `http://localhost:${PORT}/api/signal?signal=analyze&url=https://finviz.com/screener.ashx&prompt=Find+top+gainers+and+losers`,
                description: "Screen stocks every 30 minutes",
                status: "active"
            },
            {
                id: 'default_6',
                name: "Economic Calendar",
                schedule: "0 */1 * * *",
                url: `http://localhost:${PORT}/api/signal?signal=analyze&url=https://www.investing.com/economic-calendar/&prompt=Check+upcoming+economic+events`,
                description: "Check economic calendar hourly",
                status: "active"
            },
            {
                id: 'default_7',
                name: "Sector Performance",
                schedule: "15 */1 * * *",
                url: `http://localhost:${PORT}/api/signal?signal=screenshot&url=https://finviz.com/groups.ashx&prompt=Capture+sector+performance`,
                description: "Check sector performance hourly at :15",
                status: "active"
            },
            {
                id: 'default_8',
                name: "Trending Stocks",
                schedule: "30 */1 * * *",
                url: `http://localhost:${PORT}/api/signal?signal=analyze&url=https://finance.yahoo.com/trending-tickers&prompt=Analyze+trending+stocks`,
                description: "Check trending stocks hourly at :30",
                status: "active"
            },
            {
                id: 'default_9',
                name: "Market Sentiment",
                schedule: "45 */1 * * *",
                url: `http://localhost:${PORT}/api/signal?signal=analyze&url=https://www.marketwatch.com/&prompt=Gauge+market+sentiment`,
                description: "Analyze market sentiment hourly at :45",
                status: "active"
            },
            {
                id: 'default_10',
                name: "Futures Overview",
                schedule: "0 */1 * * *",
                url: `http://localhost:${PORT}/api/signal?signal=screenshot&url=https://www.investing.com/indices/indices-futures&prompt=Capture+futures+data`,
                description: "Capture futures data hourly",
                status: "paused"
            }
        ];
    }

    startAll() {
        this.definitions.forEach(jobDef => {
            this.scheduleJob(jobDef);
        });
        console.log(`[CronScheduler] Started ${Object.keys(this.jobs).length} jobs`);
    }

    scheduleJob(jobDef) {
        // Stop existing execution if any
        if (this.jobs[jobDef.id]) {
            this.jobs[jobDef.id].stop();
            delete this.jobs[jobDef.id];
        }

        if (jobDef.status === 'paused') {
            return;
        }

        // Validate schedule
        if (!cron.validate(jobDef.schedule)) {
            console.error(`Invalid cron schedule for job ${jobDef.name}: ${jobDef.schedule}`);
            return;
        }

        // Schedule new task
        const task = cron.schedule(jobDef.schedule, async () => {
            console.log(`[CronScheduler] Executing job: ${jobDef.name}`);
            try {
                // Replace localhost URL with current port if needed
                let targetUrl = jobDef.url;
                if (targetUrl.includes('localhost:3000') && PORT !== 3000) {
                    targetUrl = targetUrl.replace('localhost:3000', `localhost:${PORT}`);
                }

                const response = await fetch(targetUrl);
                const data = await response.json();
                console.log(`[CronScheduler] Job ${jobDef.name} completed:`, data.status);

                // Update last run time (optional, could persist if needed)
                jobDef.lastRun = new Date().toISOString();
                this.saveDefinitions();
            } catch (error) {
                console.error(`[CronScheduler] Job ${jobDef.name} failed:`, error.message);
            }
        });

        this.jobs[jobDef.id] = task;
    }

    // API Methods
    getAllJobs() {
        return this.definitions;
    }

    addJob(jobData) {
        const newJob = {
            id: Date.now().toString(),
            name: jobData.name,
            schedule: jobData.schedule,
            url: jobData.url,
            description: jobData.description || '',
            status: jobData.status || 'active',
            lastRun: null
        };
        this.definitions.push(newJob);
        this.saveDefinitions();
        this.scheduleJob(newJob);
        return newJob;
    }

    updateJob(id, jobData) {
        const index = this.definitions.findIndex(j => j.id === id);
        if (index !== -1) {
            const updatedJob = { ...this.definitions[index], ...jobData };
            this.definitions[index] = updatedJob;
            this.saveDefinitions();
            this.scheduleJob(updatedJob);
            return updatedJob;
        }
        return null;
    }

    deleteJob(id) {
        const index = this.definitions.findIndex(j => j.id === id);
        if (index !== -1) {
            // Stop running task
            if (this.jobs[id]) {
                this.jobs[id].stop();
                delete this.jobs[id];
            }
            const deleted = this.definitions.splice(index, 1);
            this.saveDefinitions();
            return deleted[0];
        }
        return null;
    }

    async runJob(id) {
        const jobDef = this.definitions.find(j => j.id === id);
        if (jobDef) {
            console.log(`[CronScheduler] Manually executing job: ${jobDef.name}`);
            try {
                let targetUrl = jobDef.url;
                if (targetUrl.includes('localhost:3000') && PORT !== 3000) {
                    targetUrl = targetUrl.replace('localhost:3000', `localhost:${PORT}`);
                }
                const response = await fetch(targetUrl);
                const data = await response.json();

                // Update last run
                jobDef.lastRun = new Date().toISOString();
                this.saveDefinitions();
                return { status: 'success', data };
            } catch (error) {
                console.error(`[CronScheduler] Manual execution failed:`, error.message);
                throw error;
            }
        }
        return null;
    }

    toggleJob(id) {
        const job = this.definitions.find(j => j.id === id);
        if (job) {
            job.status = job.status === 'active' ? 'paused' : 'active';
            this.saveDefinitions();
            this.scheduleJob(job);
            return job;
        }
        return null;
    }
}

module.exports = new CronScheduler();
