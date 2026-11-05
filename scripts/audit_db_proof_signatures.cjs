const { spawnSync } = require('child_process');

function runSql(query) {
  const res = spawnSync('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    'docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod'
  ], { input: query, encoding: 'utf-8' });
  return res.stdout || res.stderr;
}

console.log('--- Checking AuditLog for proof or signature ---');
console.log(runSql(`SELECT count(*) FROM "AuditLog" WHERE metadata LIKE '%proof%' OR metadata LIKE '%signature%' OR metadata LIKE '%hmac%';`));

console.log('--- Checking all text/json columns across DB for proofSignature ---');
console.log(runSql(`
DO $$
DECLARE
    r RECORD;
    cnt INT;
BEGIN
    FOR r IN (
        SELECT table_name, column_name 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
          AND data_type IN ('text', 'character varying', 'json', 'jsonb')
          AND table_name NOT IN ('_prisma_migrations')
    ) LOOP
        EXECUTE format('SELECT count(*) FROM %I WHERE %I::text LIKE ''%%proofSignature%%'' OR %I::text LIKE ''%%paymentProofHmac%%''', r.table_name, r.column_name, r.column_name) INTO cnt;
        IF cnt > 0 THEN
            RAISE NOTICE 'FOUND in %.%: % rows', r.table_name, r.column_name, cnt;
        END IF;
    END LOOP;
END $$;
`));
