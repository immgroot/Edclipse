const fs = require('fs');
const { spawnSync } = require('child_process');

const content = fs.readFileSync('scripts/rehearse_directive_34_isolated.sh', 'utf-8');
const res = spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'cat > /home/edclipse/Edclipse/scripts/rehearse_directive_34_isolated.sh'
], { input: content, encoding: 'utf-8' });

if (res.status === 0) {
  console.log('[OK] Synced scripts/rehearse_directive_34_isolated.sh to VPS');
} else {
  console.error('[FAIL]', res.stderr);
}
