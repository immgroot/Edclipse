const cli = require('@tauri-apps/cli/main');

const args = process.argv.slice(2);
cli.run(args, 'tauri').catch((err) => {
  cli.logError(err?.message || String(err));
  process.exit(1);
});
