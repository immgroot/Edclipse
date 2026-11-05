const path = require('path');
const esbuildPath = require.resolve('esbuild', { paths: [require.resolve('tsx')] });
const esbuild = require(esbuildPath);

async function bundle() {
  console.log('Starting DLQ Worker compilation via esbuild (bundling pure JS dependencies)...');
  const result = await esbuild.build({
    entryPoints: [path.resolve(__dirname, 'run_dlq_worker.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    outfile: path.resolve(__dirname, 'dist', 'run_dlq_worker.cjs'),
    external: [
      '@prisma/client'
    ],
    alias: {
      '@': path.resolve(__dirname, '..', 'src'),
      '@edclipse/contracts': path.resolve(__dirname, '..', 'packages', 'contracts')
    },
    sourcemap: false,
    minify: false,
  });

  console.log('Build complete! Errors:', result.errors.length, 'Warnings:', result.warnings.length);
}

bundle().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
