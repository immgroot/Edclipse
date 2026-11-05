const fs = require('fs');
const crypto = require('crypto');

const file = 'scripts/dist/run_dlq_worker.cjs';
const data = fs.readFileSync(file);
const hash = crypto.createHash('sha256').update(data).digest('hex');
console.log(`Local bundle SHA-256: ${hash}`);
console.log(`Size: ${data.length} bytes`);
