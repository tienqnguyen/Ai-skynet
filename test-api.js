#!/usr/bin/env node

/**
 * API & Signal Endpoint Test Suite
 * Tests all endpoints in the Signal AI application
 */

require('dotenv').config();
const API_BASE = 'http://localhost:3000';
const API_KEY = process.env.API_KEY || 'YOUR_API_KEY';

// Color codes for terminal output
const colors = {
    reset: '\x1b[0m',
    green: '\x1b[32m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m'
};

function log(message, color = 'reset') {
    console.log(`${colors[color]}${message}${colors.reset}`);
}

function logTest(name, status, details = '') {
    const symbol = status === 'PASS' ? '✓' : status === 'FAIL' ? '✗' : '○';
    const color = status === 'PASS' ? 'green' : status === 'FAIL' ? 'red' : 'yellow';
    log(`${symbol} ${name}${details ? ': ' + details : ''}`, color);
}

async function testEndpoint(name, options) {
    try {
        const response = await fetch(options.url, {
            method: options.method || 'GET',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': API_KEY,
                ...options.headers
            },
            body: options.body ? JSON.stringify(options.body) : undefined
        });

        const data = await response.json();

        if (response.ok && (data.status === 'success' || response.status === 200)) {
            logTest(name, 'PASS', `Status: ${response.status}`);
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
    log('\n=== SIGNAL AI API TEST SUITE ===\n', 'cyan');

    const results = {
        passed: 0,
        failed: 0,
        total: 0
    };

    // Test 1: External API - Post Message
    log('\n--- External API Endpoints ---', 'blue');
    results.total++;
    const postResult = await testEndpoint('POST /api/external/post', {
        url: `${API_BASE}/api/external/post`,
        method: 'POST',
        body: {
            type: 'test_signal',
            message: 'Test message from API test suite',
            tags: ['#test', '#automation'],
            tickers: ['NVDA', 'TSLA'],
            metadata: { source: 'test_suite' }
        }
    });
    if (postResult.success) results.passed++; else results.failed++;

    // Test 2: External API - Get Messages
    results.total++;
    const getResult = await testEndpoint('GET /api/external/messages', {
        url: `${API_BASE}/api/external/messages?limit=5`
    });
    if (getResult.success) results.passed++; else results.failed++;

    // Test 3: SKYNET API - Post Intelligence
    log('\n--- SKYNET Intelligence Endpoints ---', 'blue');
    results.total++;
    const skynetPostResult = await testEndpoint('POST /api/skynet/post', {
        url: `${API_BASE}/api/skynet/post`,
        method: 'POST',
        body: {
            message: 'Test SKYNET intelligence feed',
            metadata: { priority: 'high' },
            source: 'test_automation'
        }
    });
    if (skynetPostResult.success) results.passed++; else results.failed++;

    // Test 4: SKYNET API - Get Messages
    results.total++;
    const skynetGetResult = await testEndpoint('GET /api/skynet/messages', {
        url: `${API_BASE}/api/skynet/messages?limit=5`
    });
    if (skynetGetResult.success) results.passed++; else results.failed++;

    // Test 5: Signal Endpoint - Raw Content
    log('\n--- Signal Endpoints ---', 'blue');
    results.total++;
    const rawSignalResult = await testEndpoint('GET /api/signal (raw_content)', {
        url: `${API_BASE}/api/signal?signal=raw_content&content=Test raw content signal&tag=test,automation`
    });
    if (rawSignalResult.success) results.passed++; else results.failed++;

    // Test 6: Tickers Cloud
    log('\n--- Cloud Data Endpoints ---', 'blue');
    results.total++;
    const tickersResult = await testEndpoint('GET /api/tickers', {
        url: `${API_BASE}/api/tickers`
    });
    if (tickersResult.success) results.passed++; else results.failed++;

    // Test 7: Tags Cloud
    results.total++;
    const tagsResult = await testEndpoint('GET /api/tags', {
        url: `${API_BASE}/api/tags`
    });
    if (tagsResult.success) results.passed++; else results.failed++;

    // Test 8: User Session Check
    log('\n--- Authentication Endpoints ---', 'blue');
    results.total++;
    const meResult = await testEndpoint('GET /api/me', {
        url: `${API_BASE}/api/me`
    });
    if (meResult.success || meResult.data) results.passed++; else results.failed++;

    // Test 9: Updates Feed
    log('\n--- Feed Endpoints ---', 'blue');
    results.total++;
    const updatesResult = await testEndpoint('GET /api/updates', {
        url: `${API_BASE}/api/updates`
    });
    if (updatesResult.success || Array.isArray(updatesResult.data)) results.passed++; else results.failed++;

    // Summary
    log('\n=== TEST SUMMARY ===', 'cyan');
    log(`Total Tests: ${results.total}`, 'blue');
    log(`Passed: ${results.passed}`, 'green');
    log(`Failed: ${results.failed}`, results.failed > 0 ? 'red' : 'green');
    log(`Success Rate: ${((results.passed / results.total) * 100).toFixed(1)}%\n`,
        results.failed === 0 ? 'green' : 'yellow');

    if (results.failed === 0) {
        log('✓ All tests passed!', 'green');
    } else {
        log(`✗ ${results.failed} test(s) failed`, 'red');
    }

    process.exit(results.failed > 0 ? 1 : 0);
}

// Run tests
runTests().catch(error => {
    log(`\nFatal error: ${error.message}`, 'red');
    process.exit(1);
});
