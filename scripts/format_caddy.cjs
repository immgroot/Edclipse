const { spawnSync } = require('child_process');
const fs = require('fs');

const content = fs.readFileSync('Caddyfile.staging', 'utf8').replace(/\r\n/g, '\n');

const testCmd = `
cat << 'EOF' > /tmp/caddy_to_fmt
${content}
EOF

docker cp /tmp/caddy_to_fmt edclipse_caddy:/tmp/caddy_to_fmt
rm -f /tmp/caddy_to_fmt

docker exec edclipse_caddy caddy fmt --overwrite /tmp/caddy_to_fmt >/dev/null
docker cp edclipse_caddy:/tmp/caddy_to_fmt /tmp/caddy_formatted
docker exec edclipse_caddy rm -f /tmp/caddy_to_fmt
cat /tmp/caddy_formatted
rm -f /tmp/caddy_formatted
`;

const res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  'edclipse@169.58.74.10',
  'bash -s'
], { input: testCmd, encoding: 'utf-8', timeout: 15000 });

if (res.status === 0 && res.stdout) {
  fs.writeFileSync('Caddyfile.staging', res.stdout, 'utf8');
  console.log('[OK] Formatted Caddyfile.staging successfully.');
} else {
  console.log('Error formatting:', res.stderr);
}
