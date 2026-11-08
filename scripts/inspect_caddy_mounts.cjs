const { spawnSync } = require('child_process');

const res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  'edclipse@169.58.74.10',
  'docker inspect edclipse_caddy --format "{{json .NetworkSettings.Networks}}"'
], { encoding: 'utf-8' });

try {
  console.log('NETWORKS:', Object.keys(JSON.parse(res.stdout)));
} catch (e) {
  console.log('RAW:', res.stdout, res.stderr);
}
