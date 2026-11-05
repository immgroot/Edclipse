const fs = require('fs');
const { spawnSync } = require('child_process');

const files = [
  'brain/EDCLIPSE_PHASE_4_2_PRODUCTION_CUTOVER_REPORT.md',
  'brain/00_DEVELOPMENT_MOTION_LOG.md',
  'brain/00_PROJECT_STATUS.md',
  'brain/EDCLIPSE_PHASE_HANDOFF.md',
  'brain/EDCLIPSE_PHASE_4_2_PRODUCTION_STABILIZATION_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_V1_28_1_FINAL_PRODUCTION_AUTHORIZATION_PACKAGE.md',
  'brain/EDCLIPSE_PHASE_4_2_V1_28_1_PRODUCTION_CUTOVER_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_DLQ_ACTIVATION_PREFLIGHT_PACKAGE.md',
  'brain/EDCLIPSE_PHASE_4_2_DLQ_RUNTIME_VERIFICATION_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_DLQ_BUNDLE_INTEGRITY_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_PAYMENT_PROOF_SECRET_COMPATIBILITY_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_KEY_SYNCHRONIZATION_AND_COORDINATED_ACTIVATION_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_COORDINATED_ACTIVATION_RUNBOOK_HARDENING_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md',
  'brain/EDCLIPSE_PHASE_4_2_COORDINATED_ACTIVATION_EXECUTION_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_POST_ACTIVATION_VERIFICATION_REPORT.md',
  'brain/EDCLIPSE_PHASE_4_2_DLQ_WORKER_REMEDIATION_REPORT.md',
  'EDCLIPSE_PHASE_4_2_V1_28_1_FINAL_PRODUCTION_AUTHORIZATION_PACKAGE.md',
  'EDCLIPSE_PHASE_4_2_V1_28_1_PRODUCTION_CUTOVER_REPORT.md',
  'EDCLIPSE_PHASE_4_2_DLQ_ACTIVATION_PREFLIGHT_PACKAGE.md',
  'EDCLIPSE_PHASE_4_2_DLQ_RUNTIME_VERIFICATION_REPORT.md',
  'EDCLIPSE_PHASE_4_2_DLQ_BUNDLE_INTEGRITY_REPORT.md',
  'EDCLIPSE_PHASE_4_2_PAYMENT_PROOF_SECRET_COMPATIBILITY_REPORT.md',
  'EDCLIPSE_PHASE_4_2_KEY_SYNCHRONIZATION_AND_COORDINATED_ACTIVATION_REPORT.md',
  'EDCLIPSE_PHASE_4_2_COORDINATED_ACTIVATION_RUNBOOK_HARDENING_REPORT.md',
  'EDCLIPSE_PHASE_4_2_FINAL_PRODUCTION_ACTIVATION_SPECIFICATION.md',
  'EDCLIPSE_PHASE_4_2_COORDINATED_ACTIVATION_EXECUTION_REPORT.md',
  'EDCLIPSE_PHASE_4_2_POST_ACTIVATION_VERIFICATION_REPORT.md',
  'EDCLIPSE_PHASE_4_2_DLQ_WORKER_REMEDIATION_REPORT.md'
];

for (const file of files) {
  if (!fs.existsSync(file)) {
    console.warn(`  [SKIP] Local file does not exist: ${file}`);
    continue;
  }
  const content = fs.readFileSync(file, 'utf-8').replace(/\r\n/g, '\n');
  const target = `/home/edclipse/Edclipse/${file}`;
  console.log(`Syncing ${file} -> ${target}...`);
  const res = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    `cat > ${target}`
  ], { 
    input: content, 
    encoding: 'utf-8',
    timeout: 15000 // 15-second hard timeout per file
  });
  if (res.status === 0) {
    console.log(`  [OK] Synced ${file}`);
  } else {
    console.error(`  [FAIL] Failed to sync ${file}:`, res.stderr || res.error);
  }
}
