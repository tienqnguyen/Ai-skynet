#!/usr/bin/env node

/**
 * Signal Endpoint Test Suite
 * Tests all /api/signal variations with different signal types and parameters
 */

const API_BASE = 'http://localhost:3000';

// Color codes for terminal output
const colors = {
    reset: '\x1b[0m',
    green: '\x1b[32m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m',
    magenta: '\x1b[35m'
};

function log(message, color = 'reset') {
    console.log(`${colors[color]}${message}${colors.reset}`);
}

function logTest(name, status, details = '') {
    const symbol = status === 'PASS' ? '✓' : status === 'FAIL' ? '✗' : '○';
    const color = status === 'PASS' ? 'green' : status === 'FAIL' ? 'red' : 'yellow';
    log(`${symbol} ${name}${details ? ': ' + details : ''}`, color);
}

async function testSignal(name, params) {
    const queryString = new URLSearchParams(params).toString();
    const url = `${API_BASE}/api/signal?${queryString}`;

    try {
        log(`\n  Testing: ${url}`, 'cyan');

        const response = await fetch(url);
        const data = await response.json();

        if (response.ok && data.status === 'success') {
            logTest(name, 'PASS', `Status: ${response.status}`);
            if (data.data) {
                log(`  → Type: ${data.data.type || 'N/A'}`, 'blue');
                log(`  → ID: ${data.data.id || 'N/A'}`, 'blue');
                if (data.data.tickers && data.data.tickers.length > 0) {
                    log(`  → Tickers: ${data.data.tickers.join(', ')}`, 'blue');
                }
                if (data.data.tags && data.data.tags.length > 0) {
                    log(`  → Tags: ${data.data.tags.join(', ')}`, 'blue');
                }
            }
            return { success: true, data };
        } else {
            logTest(name, 'FAIL', `Status: ${response.status}, Message: ${data.message || data.error || 'Unknown error'}`);
            return { success: false, data };
        }
    } catch (error) {
        logTest(name, 'FAIL', `Error: ${error.message}`);
        return { success: false, error: error.message };
    }
}

async function runTests() {
    log('\n=== SIGNAL ENDPOINT TEST SUITE ===\n', 'cyan');
    log('Testing all /api/signal variations with different parameters\n', 'yellow');

    const results = {
        passed: 0,
        failed: 0,
        total: 0
    };

    // Test 1: Raw Content Signal (Basic)
    log('\n--- RAW CONTENT SIGNALS ---', 'magenta');
    results.total++;
    const raw1 = await testSignal('Raw Content (Basic)', {
        signal: 'raw_content',
        content: 'Testing raw content signal with basic text'
    });
    if (raw1.success) results.passed++; else results.failed++;

    // Test 2: Raw Content with Image
    results.total++;
    const raw2 = await testSignal('Raw Content (With Image URL)', {
        signal: 'raw_content',
        content: 'Testing with image URL',
        img: 'https://example.com/chart.png'
    });
    if (raw2.success) results.passed++; else results.failed++;

    // Test 3: Raw Content with Tags
    results.total++;
    const raw3 = await testSignal('Raw Content (With Tags)', {
        signal: 'raw_content',
        content: 'Testing $NVDA and $TSLA with #AI #tech tags',
        tag: 'test,automation,signal'
    });
    if (raw3.success) results.passed++; else results.failed++;

    // Test 4: Screenshot Signal
    log('\n--- SCREENSHOT SIGNALS ---', 'magenta');
    results.total++;
    const screenshot1 = await testSignal('Screenshot (Basic URL)', {
        signal: 'screenshot',
        url: 'https://www.tradingview.com/chart/',
        prompt: 'Capture this trading chart'
    });
    if (screenshot1.success) results.passed++; else results.failed++;

    // Test 5: Screenshot with Tags
    results.total++;
    const screenshot2 = await testSignal('Screenshot (With Tags)', {
        signal: 'screenshot',
        url: 'https://finance.yahoo.com/quote/NVDA',
        prompt: 'Analyze NVDA stock page',
        tag: 'NVDA,stocks,analysis'
    });
    if (screenshot2.success) results.passed++; else results.failed++;

    // Test 6: Analyze Signal
    log('\n--- ANALYZE SIGNALS ---', 'magenta');
    results.total++;
    const analyze1 = await testSignal('Analyze (Basic)', {
        signal: 'analyze',
        url: 'https://www.investing.com/news/stock-market-news',
        prompt: 'Summarize the latest stock market news'
    });
    if (analyze1.success) results.passed++; else results.failed++;

    // Test 7: Analyze with Regex
    results.total++;
    const analyze2 = await testSignal('Analyze (With Regex)', {
        signal: 'analyze',
        url: 'https://www.reuters.com/markets/',
        regex: 'article.*?content',
        prompt: 'Extract and analyze market articles'
    });
    if (analyze2.success) results.passed++; else results.failed++;

    // Test 8: Analyze with Tags
    results.total++;
    const analyze3 = await testSignal('Analyze (With Tags)', {
        signal: 'analyze',
        url: 'https://www.bloomberg.com/markets',
        prompt: 'Analyze Bloomberg market data',
        tag: 'bloomberg,markets,news'
    });
    if (analyze3.success) results.passed++; else results.failed++;

    // Test 9: RSS Signal
    log('\n--- RSS SIGNALS ---', 'magenta');
    results.total++;
    const rss1 = await testSignal('RSS Feed', {
        signal: 'rss'
    });
    if (rss1.success) results.passed++; else results.failed++;

    // Test 10: RSS with Tags
    results.total++;
    const rss2 = await testSignal('RSS Feed (With Tags)', {
        signal: 'rss',
        tag: 'rss,news,feed'
    });
    if (rss2.success) results.passed++; else results.failed++;

    // Test 11: Discord Signal (requires channel_id)
    log('\n--- DISCORD SIGNALS ---', 'magenta');
    log('  Note: Discord tests require valid channel_id from environment', 'yellow');

    if (process.env.DISCORD_CHANNEL_ID) {
        results.total++;
        const discord1 = await testSignal('Discord (No Prompt)', {
            signal: 'discord',
            channel_id: process.env.DISCORD_CHANNEL_ID
        });
        if (discord1.success) results.passed++; else results.failed++;

        results.total++;
        const discord2 = await testSignal('Discord (With Prompt)', {
            signal: 'discord',
            channel_id: process.env.DISCORD_CHANNEL_ID,
            prompt: 'Summarize the latest Discord messages'
        });
        if (discord2.success) results.passed++; else results.failed++;

        results.total++;
        const discord3 = await testSignal('Discord (With Tags)', {
            signal: 'discord',
            channel_id: process.env.DISCORD_CHANNEL_ID,
            prompt: 'Analyze Discord feed',
            tag: 'discord,social,news'
        });
        if (discord3.success) results.passed++; else results.failed++;
    } else {
        log('  ○ Skipping Discord tests (no DISCORD_CHANNEL_ID in environment)', 'yellow');
    }

    // Test 12: Complex Multi-Parameter Test
    log('\n--- COMPLEX MULTI-PARAMETER TESTS ---', 'magenta');
    results.total++;
    const complex1 = await testSignal('Screenshot (All Parameters)', {
        signal: 'screenshot',
        url: 'https://www.tradingview.com/symbols/NASDAQ-NVDA/',
        prompt: 'Analyze NVDA chart with technical indicators, identify support/resistance levels',
        tag: 'NVDA,technical-analysis,chart'
    });
    if (complex1.success) results.passed++; else results.failed++;

    results.total++;
    const complex2 = await testSignal('Raw Content (Ticker Extraction)', {
        signal: 'raw_content',
        content: 'Market update: $NVDA up 5%, $TSLA down 2%, $AAPL sideways. #stocks #trading #AI',
        tag: 'market-update,daily'
    });
    if (complex2.success) results.passed++; else results.failed++;

    // Summary
    log('\n=== TEST SUMMARY ===', 'cyan');
    log(`Total Tests: ${results.total}`, 'blue');
    log(`Passed: ${results.passed}`, 'green');
    log(`Failed: ${results.failed}`, results.failed > 0 ? 'red' : 'green');
    log(`Success Rate: ${((results.passed / results.total) * 100).toFixed(1)}%\n`,
        results.failed === 0 ? 'green' : 'yellow');

    if (results.failed === 0) {
        log('✓ All signal endpoint tests passed!', 'green');
    } else {
        log(`✗ ${results.failed} test(s) failed`, 'red');
    }

    // Print example URLs
    log('\n=== EXAMPLE SIGNAL URLS ===', 'cyan');
    log('\n1. Raw Content:', 'yellow');
    log(`   ${API_BASE}/api/signal?signal=raw_content&content=Your+message+here`, 'blue');

    log('\n2. Screenshot:', 'yellow');
    log(`   ${API_BASE}/api/signal?signal=screenshot&url=https://example.com&prompt=Analyze+this`, 'blue');

    log('\n3. Analyze:', 'yellow');
    log(`   ${API_BASE}/api/signal?signal=analyze&url=https://example.com&prompt=Summarize+this`, 'blue');

    log('\n4. RSS:', 'yellow');
    log(`   ${API_BASE}/api/signal?signal=rss`, 'blue');

    log('\n5. With Tags:', 'yellow');
    log(`   ${API_BASE}/api/signal?signal=raw_content&content=Message&tag=tag1,tag2,tag3`, 'blue');

    log('\n6. Discord (requires channel_id):', 'yellow');
    log(`   ${API_BASE}/api/signal?signal=discord&channel_id=YOUR_CHANNEL_ID&prompt=Summarize`, 'blue');

    log('\n');
    process.exit(results.failed > 0 ? 1 : 0);
}

// Run tests
runTests().catch(error => {
    log(`\nFatal error: ${error.message}`, 'red');
    process.exit(1);
});
