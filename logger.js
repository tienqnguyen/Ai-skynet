const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, 'process.log');

/**
 * Logs a message to process.log
 * @param {string} step - The step name (e.g., 'SIGNAL', 'FETCH', 'ANALYSIS')
 * @param {any} input - The input data
 * @param {any} output - The output data or result
 * @param {string} status - status code or message (e.g., 'SUCCESS', 'ERROR')
 */
function logProcess(step, input, output, status) {
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    
    const inputStr = typeof input === 'object' ? JSON.stringify(input) : input;
    const outputStr = typeof output === 'object' ? JSON.stringify(output) : output;
    
    const logEntry = `[${timestamp}] [${step}] IN: ${inputStr} | OUT: ${outputStr} | STATUS: ${status}\n`;
    
    console.log(logEntry.trim()); // Also log to console for dev visibility
    
    fs.appendFileSync(LOG_FILE, logEntry, 'utf8');
}

module.exports = {
    logProcess
};
