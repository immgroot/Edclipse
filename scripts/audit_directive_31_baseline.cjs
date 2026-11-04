const { spawnSync } = require('child_process');

function runHost(cmd) {
  const result = spawnSync('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'BatchMode=yes',
    'edclipse@169.58.74.10',
    cmd
  ], { encoding: 'utf-8', timeout: 30000 });
  return result.stdout ? result.stdout.trim() : result.stderr;
}

console.log('=== DIRECTIVE 31: PRODUCTION BASELINE VALIDATION (READ-ONLY) ===\n');

console.log('1. Active Web Container State:');
console.log(runHost(`docker inspect edclipse_web --format 'ID: {{.Id}} | Image: {{.Config.Image}} | Status: {{.State.Status}} | StartedAt: {{.State.StartedAt}} | Restarts: {{.RestartCount}} | Health: {{.State.Health.Status}}'`));

console.log('\n2. Image Digest Verification:');
console.log(runHost(`docker image inspect edclipse-web:candidate-v1.28.1-057a296 --format 'RepoTags: {{.RepoTags}} | RepoDigests: {{.RepoDigests}} | Id: {{.Id}}'`));

console.log('\n3. Production Migrations Count & Rollback Check:');
console.log(runHost(`docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "SELECT count(*) as total_migrations, count(rolled_back_at) as rolled_back, count(CASE WHEN finished_at IS NULL THEN 1 END) as pending_or_failed FROM _prisma_migrations;"`));

console.log('\n4. Production PostgreSQL 16 Connection Pool & Locks:');
console.log(runHost(`docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "SELECT count(*) as total_connections, state FROM pg_stat_activity WHERE datname='edclipse_prod' GROUP BY state;"`));
console.log(runHost(`docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "SELECT count(*) as ungranted_locks FROM pg_locks WHERE NOT granted;"`));
console.log(runHost(`docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "SELECT round(sum(heap_blks_hit) / (sum(heap_blks_hit) + sum(heap_blks_read)) * 100, 2) as hit_ratio_pct FROM pg_statio_user_tables;"`));

console.log('\n5. Dormant DLQ Worker State in Container & Host:');
console.log(runHost(`docker exec edclipse_web env | grep -i DLQ || echo "DLQ env vars in edclipse_web: NONE (unset/fail-closed)"`));
console.log(runHost(`ps aux | grep -i '[d]lq' || echo "Host DLQ processes: 0"`));
console.log(runHost(`systemctl is-active edclipse-dlq-worker.service 2>&1 || echo "systemd unit inactive"`));
console.log(runHost(`systemctl list-timers | grep -i dlq || echo "systemd DLQ timers: NONE"`));
