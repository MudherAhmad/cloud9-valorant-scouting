import { spawnSync } from 'node:child_process';
import { argv, execPath } from 'node:process';

const cwd = new URL('.', import.meta.url);
const port = argv[2] ?? '4177';
if (argv.length > 3 || !/^\d+$/.test(port) || Number(port) > 65535) {
  throw new Error('Use node judge-demo.mjs [port]');
}
console.log('Rebuilding the fixed historical cases from the official GRID starter archive.');
console.log('Review the data terms at https://github.com/cloud9esports/stl-hackathon-2026-grid-starter/blob/main/LICENSE.md');

const build = spawnSync(execPath, ['coach-data.mjs'], { cwd, stdio: 'inherit' });
if (build.error) throw build.error;
if (build.status === 0) {
  const server = spawnSync(execPath, ['coach-server.mjs', port], { cwd, stdio: 'inherit' });
  if (server.error) throw server.error;
  process.exitCode = server.status ?? 1;
} else {
  process.exitCode = build.status ?? 1;
}
