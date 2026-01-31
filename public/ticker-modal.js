// ========== TICKER DETAIL MODAL ==========

const CORS_PROXY = (url) => `https://fetch-html.tienqnguyen95.workers.dev/?url=${encodeURIComponent(url)}`;

let currentTickerData = null;
let currentChartMode = 'TV';
let currentChartInterval = 'D';

// Open ticker modal
window.openTickerModal = async function (ticker) {
    // Clean ticker symbol (remove $ if present)
    const cleanTicker = ticker.replace('$', '').toUpperCase();

    const modal = document.getElementById('ticker-modal');
    const symbolEl = document.getElementById('ticker-modal-symbol');
    const bodyEl = document.getElementById('ticker-modal-body');

    if (!modal || !symbolEl || !bodyEl) return;

    // Set symbol and show modal
    symbolEl.textContent = `$${cleanTicker}`;
    modal.classList.add('active');

    // Show loading state
    bodyEl.innerHTML = `
        <div class="ticker-loading">
            <div class="ticker-loading-spinner"></div>
            <span style="font-size: 0.75rem; color: #888; text-transform: uppercase; letter-spacing: 0.1em;">Loading Intelligence...</span>
        </div>
    `;

    // Fetch ticker data
    try {
        await fetchTickerData(cleanTicker);
    } catch (error) {
        bodyEl.innerHTML = `
            <div class="ticker-loading">
                <span style="color: #ef4444; font-size: 0.85rem;">⚠️ Failed to load ticker data</span>
                <span style="font-size: 0.7rem; color: #666;">${error.message}</span>
            </div>
        `;
    }
};

// Close ticker modal
window.closeTickerModal = function () {
    const modal = document.getElementById('ticker-modal');
    if (modal) {
        modal.classList.remove('active');
        currentTickerData = null;
    }
};

// Fetch ticker data from Finviz
async function fetchTickerData(ticker) {
    try {
        const url = `https://finviz.com/quote.ashx?t=${ticker}&p=d`;
        const response = await fetch(CORS_PROXY(url));

        if (!response.ok) throw new Error("Terminal Link Unstable");

        const html = await response.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        // Extract metrics
        const metrics = {};
        const rows = doc.querySelectorAll('.snapshot-table2 tr');
        rows.forEach(row => {
            const cells = row.querySelectorAll('td');
            for (let i = 0; i < cells.length; i += 2) {
                const key = cells[i]?.textContent?.trim() || '';
                const val = cells[i + 1]?.textContent?.trim() || '';
                if (key) metrics[key] = val;
            }
        });

        // Extract news
        const news = [];
        const newsRows = doc.querySelectorAll('#news-table tr');
        newsRows.forEach(row => {
            const dateCell = row.querySelector('td:first-child');
            const linkCell = row.querySelector('a.tab-link-news');
            if (dateCell && linkCell) {
                news.push({
                    date: dateCell.textContent?.trim(),
                    title: linkCell.textContent?.trim(),
                    link: linkCell.getAttribute('href')
                });
            }
        });

        const description = doc.querySelector('.fullview-profile')?.textContent?.trim() || '';

        currentTickerData = {
            ticker,
            metrics,
            news: news.slice(0, 30),
            description
        };

        renderTickerModal();
    } catch (error) {
        console.error('Error fetching ticker data:', error);
        throw error;
    }
}

// Render ticker modal content
function renderTickerModal() {
    if (!currentTickerData) return;

    const bodyEl = document.getElementById('ticker-modal-body');
    if (!bodyEl) return;

    const { ticker, metrics, news, description } = currentTickerData;

    bodyEl.innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr 350px; gap: 1.5rem; height: 100%;">
            <!-- Main Content -->
            <div style="display: flex; flex-direction: column; gap: 1.5rem; overflow-y: auto;">
                
                <!-- Chart Section -->
                <div style="background: #0a0a0a; border: 1px solid var(--border-color); border-radius: 4px; overflow: hidden;">
                    <div style="background: rgba(0, 0, 0, 0.8); padding: 0.75rem 1rem; border-bottom: 1px solid rgba(255, 255, 255, 0.05); display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem;">
                        <div style="display: flex; align-items: center; gap: 0.75rem;">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--neon-cyan)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                            <span style="color: var(--neon-cyan); font-size: 0.85rem; font-weight: bold; font-family: 'JetBrains Mono', monospace;">${ticker} LIVE CHART</span>
                        </div>
                        <div style="display: flex; gap: 0.5rem; align-items: center;">
                            <div style="display: flex; gap: 0.25rem; background: black; padding: 0.25rem; border: 1px solid rgba(255, 255, 255, 0.05); border-radius: 4px;">
                                ${['1', '5', '15', '60', 'D', 'W'].map(tf => `
                                    <button onclick="switchChartInterval('${tf}')" class="ticker-tab-button" style="padding: 0.25rem 0.5rem; font-size: 0.65rem; ${currentChartInterval === tf ? 'background: var(--neon-green); color: black;' : ''}">${tf === '1' ? '1m' : tf === '5' ? '5m' : tf === '15' ? '15m' : tf === '60' ? '1h' : tf}</button>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                    <div class="ticker-chart-container" id="ticker-chart-container">
                        ${renderChart()}
                    </div>
                </div>
                
                <!-- Metrics Grid -->
                <div style="background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.05); border-radius: 4px; padding: 1rem;">
                    <div class="ticker-section-header">
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--neon-green)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="20" x2="12" y2="10"></line><line x1="18" y1="20" x2="18" y2="4"></line><line x1="6" y1="20" x2="6" y2="16"></line></svg>
                        <span class="ticker-section-title">Finviz Fundamental Spectrum</span>
                    </div>
                    <div class="ticker-metrics-grid">
                        ${Object.entries(metrics).map(([key, val]) => `
                            <div class="ticker-metric-card">
                                <div class="ticker-metric-label">${key}</div>
                                <div class="ticker-metric-value ${getMetricClass(key, val)}">${val}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
                
                <!-- External Links -->
                <div style="background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.05); border-radius: 4px; padding: 1rem;">
                    <div class="ticker-section-header">
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6b7280" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                        <span class="ticker-section-title" style="color: #111827;">Global Platform Uplinks</span>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.5rem;">
                        ${[
            { name: "Yahoo Finance", url: `https://finance.yahoo.com/quote/${ticker}` },
            { name: "Finviz", url: `https://finviz.com/quote.ashx?t=${ticker}` },
            { name: "TradingView", url: `https://www.tradingview.com/symbols/${ticker}/` },
            { name: "Gurufocus", url: `https://www.gurufocus.com/stock/${ticker}/summary` }
        ].map(link => `
                            <a href="${link.url}" target="_blank" class="ticker-external-link">
                                ${link.name}
                                <span style="font-size: 0.7rem;">↗</span>
                            </a>
                        `).join('')}
                    </div>
                </div>
            </div>
            
            <!-- Sidebar -->
            <div style="display: flex; flex-direction: column; gap: 1.5rem; overflow-y: auto; max-height: 80vh;">
                <!-- News Feed -->
                <div style="background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.05); border-radius: 4px; overflow: hidden; flex: 1;">
                    <div style="background: rgba(255, 255, 255, 0.03); padding: 0.75rem 1rem; border-bottom: 1px solid rgba(255, 255, 255, 0.05); display: flex; align-items: center; justify-content: space-between;">
                        <div style="display: flex; align-items: center; gap: 0.5rem;">
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--neon-cyan)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"></path><path d="M18 14h-8"></path><path d="M15 18h-5"></path><path d="M10 6h8v4h-8V6Z"></path></svg>
                            <span class="ticker-section-title" style="color: var(--neon-cyan);">Finviz Intelligence Feed</span>
                        </div>
                        <div style="width: 6px; height: 6px; background: var(--neon-green); border-radius: 50%; animation: pulse 2s infinite;"></div>
                    </div>
                    <div style="overflow-y: auto; max-height: 600px;">
                        ${news.length > 0 ? news.map(n => `
                            <a href="${n.link}" target="_blank" class="ticker-news-item" style="display: block; text-decoration: none;">
                                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem;">
                                    <span class="ticker-news-date">${n.date}</span>
                                    <span style="font-size: 0.65rem; color: var(--neon-cyan); opacity: 0;">↗</span>
                                </div>
                                <div class="ticker-news-title">${n.title}</div>
                            </a>
                        `).join('') : `
                            <div style="padding: 3rem; text-align: center; color: #666; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.1em;">
                                Standby: Waiting for uplink...
                            </div>
                        `}
                    </div>
                </div>
            </div>
        </div>
    `;
}

// Render chart (TradingView Only)
function renderChart() {
    const { ticker } = currentTickerData;

    return `
        <div style="background: #000; border-radius: 4px; overflow: hidden; height: 600px;">
            <iframe 
                src="https://s.tradingview.com/widgetembed/?frameElementId=tradingview_chart&symbol=${ticker}&interval=${currentChartInterval}&hidesidetoolbar=0&symboledit=0&saveimage=1&toolbarbg=f1f3f6&studies=[]&theme=${document.body.classList.contains('bright-mode') ? 'light' : 'dark'}&style=1&timezone=Etc%2FUTC&withdateranges=1&studies_overrides={}&overrides={}&enabled_features=[]&disabled_features=[]&locale=en&utm_source=localhost&utm_medium=widget&utm_campaign=chart&utm_term=${ticker}"
                style="width: 100%; height: 100%; border: none;"
            ></iframe>
        </div>
    `;
}

// Switch chart mode
window.switchChartMode = function (mode) {
    currentChartMode = mode;
    renderTickerModal();
};

// Switch chart interval
window.switchChartInterval = function (interval) {
    currentChartInterval = interval;
    renderTickerModal();
};

// Helper function to determine metric value class
function getMetricClass(key, val) {
    if (val.includes('-') && !key.toLowerCase().includes('range') && !key.toLowerCase().includes('date')) {
        return 'negative';
    }
    if ((val.includes('%') && !val.includes('-')) || val === 'Yes') {
        return 'positive';
    }
    return '';
}

// Initialize ticker modal event listeners
document.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('ticker-modal');
    const closeBtn = document.getElementById('ticker-modal-close');

    if (closeBtn) {
        closeBtn.addEventListener('click', closeTickerModal);
    }

    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeTickerModal();
            }
        });
    }

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal && modal.classList.contains('active')) {
            closeTickerModal();
        }
    });
});
