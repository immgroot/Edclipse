const { spawnSync } = require('child_process');

const script = `
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c '
  SELECT column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
  WHERE table_name = '"'"'PaymentDeadLetterJob'"'"'
  ORDER BY ordinal_position;
'

docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c '
  SELECT conname, contype, pg_get_constraintdef(oid)
  FROM pg_constraint
  WHERE conrelid = '"'"'"PaymentDeadLetterJob"'"'"'::regclass;
'
`;

const res = spawnSync('ssh', [
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'bash -s'
], { input: script, encoding: 'utf-8', timeout: 15000 });

console.log('STDOUT:\n', res.stdout);
console.log('STDERR:\n', res.stderr);
