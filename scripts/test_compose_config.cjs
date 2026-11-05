const { spawnSync } = require('child_process');

const res = spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'cd /home/edclipse/Edclipse && docker compose -f docker-compose.prod.yml -f docker-compose.candidate-v1.28.1.yml config'
], { encoding: 'utf-8' });

console.log('STDOUT length:', res.stdout.length);
// Print service web definition from config
const lines = res.stdout.split('\n');
let inWeb = false;
let webLines = [];
for (const line of lines) {
  if (line.trim().startsWith('web:')) {
    inWeb = true;
  } else if (inWeb && /^\s{2}[a-zA-Z0-9_\-]+:/.test(line)) {
    inWeb = false;
  }
  if (inWeb) {
    webLines.push(line);
  }
}
console.log(webLines.join('\n'));
