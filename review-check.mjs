import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { argv, env, execPath, platform } from 'node:process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const root = new URL('.', import.meta.url);
const directory = new URL('.local/', root);
const pathInProject = name => fileURLToPath(new URL(name, root));
const readLocal = async name => JSON.parse(await readFile(new URL(name, directory), 'utf8'));
const rounds = 5;

async function node(args, options = {}) {
  const started = performance.now();
  const { stdout } = await execute(execPath, args, {
    cwd: root, windowsHide: true, timeout: 240_000, maxBuffer: 1024 * 1024, ...options
  });
  return { stdout, elapsedMs: Math.round(performance.now() - started) };
}

async function checkPacket() {
  const [packet, plan] = await Promise.all([
    readLocal('coach-workspace.json'),
    readLocal('prospective/plan.json').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    })
  ]);
  const reserved = new Set((plan?.candidates ?? []).flatMap(candidate => candidate.validation));
  assert.ok(packet.cases.length >= 3);
  if (argv.includes('--rebuild')) assert.equal(packet.casterPositionEvidence, 'grid-ability-supplement');
  const selfScouts = packet.cases.filter(entry => entry.selfScout);
  if (argv.includes('--self-scout')) assert.ok(selfScouts.length > 0);
  const selfScoutSeries = new Set();
  for (const entry of selfScouts) {
    assert.ok(['Cloud9', 'Cloud9 GC'].includes(entry.team));
    assert.ok(entry.previewDecision);
    assert.ok(entry.decision.startsWith('DEFER'));
    const before = new Set(entry.before.perSeries.map(row => row.id));
    assert.ok(entry.after.perSeries.every(row => !before.has(row.id)));
    for (const id of [...before, ...entry.after.perSeries.map(row => row.id)]) selfScoutSeries.add(id);
  }
  let samples = 0;
  let casterRounds = 0;
  for (const sample of packet.cases) {
    for (const period of ['before', 'exploration', 'after']) {
      const data = sample[period];
      if (!data) continue;
      assert.equal(data.evidence.length, data.n + data.unknown);
      assert.equal(data.evidence.filter(row => row.outcome === 'supporting').length, data.matched);
      assert.equal(data.evidence.filter(row => row.outcome === 'missing').length, data.unknown);
      const ids = data.evidence.map(row => JSON.stringify([row.id, row.game, row.session, row.number]));
      assert.equal(ids.length, new Set(ids).size);
      assert.ok(data.perSeries.every(row => !reserved.has(row.id)));
      assert.equal(data.cells.find(row => row.cell === sample.cell)?.rounds ?? 0, data.matched);
      if (packet.casterPositionEvidence === 'grid-ability-supplement') {
        const cellCm = sample.meters * 100;
        for (const row of data.evidence) {
          if (row.outcome === 'missing') {
            assert.equal(row.casterPositions, null);
            continue;
          }
          assert.ok(Array.isArray(row.casterPositions));
          assert.ok(row.casterPositions.every(point => point.length === 2 && point.every(Number.isFinite)));
          const cells = new Set(row.casterPositions.map(([x, y]) => `${Math.floor(x / cellCm)},${Math.floor(y / cellCm)}`));
          assert.deepEqual(cells, new Set(row.castCells));
          assert.equal(cells.has(sample.cell), row.outcome === 'supporting');
          if (row.casterPositions.length) casterRounds++;
        }
      }
      samples += data.evidence.length;
    }
  }
  if (packet.casterPositionEvidence) assert.ok(casterRounds > 0);
  return { cases: packet.cases.length, roundObservations: samples, casterRounds,
    selfScoutCases: selfScouts.length, selfScoutSeries: selfScoutSeries.size, reservedExcluded: plan ? reserved.size : null };
}

async function startServer() {
  const server = spawn(execPath, ['coach-server.mjs', '0'], {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  });
  const lines = createInterface({ input: server.stdout });
  let stderr = '';
  server.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-4096); });
  try {
    const url = await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(new Error('Local coach server startup timed out')), 10_000);
      server.once('error', error => { clearTimeout(timer); fail(error); });
      server.once('exit', code => { clearTimeout(timer); fail(new Error(`Coach server exited: ${code} ${stderr}`)); });
      lines.on('line', line => {
        const match = /Coach workspace: (http:\/\/127\.0\.0\.1:\d+\/)/.exec(line);
        if (match) { clearTimeout(timer); ok(match[1]); }
      });
    });
    return { server, lines, url };
  } catch (error) {
    lines.close();
    server.kill();
    throw error;
  }
}

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return { minMs: sorted[0], medianMs: sorted[Math.floor(sorted.length / 2)], maxMs: sorted.at(-1) };
}

const stages = {
  chromeStartup: 'Start a fresh Chrome profile',
  firstPageReady: 'Open the workspace and load the cases',
  verifyDecisionAndRound: 'Read the decision, check cast denominators, and open supporting and other-cell evidence',
  compareCasesAndSearch: 'Switch historical cases and find indexed coverage',
  saveFollowUp: 'Save the decision with an owner, status and a note',
  reloadAndReopen: 'Reload and return from the saved plan to its evidence',
  exportRunSheet: 'Export and verify the practice run sheet',
  additionalExplorationChecks: 'Verify the exploratory case label and decision',
  mobileAndMissingFeed: 'Check the mobile viewport and the unavailable-series state',
  findEvidence: 'Route an Arabic query to the coverage panel',
  verifyPracticeExample: 'Save a labeled example drill and render its decision card as PDF',
  reviewerTaskForm: 'Verify both reviewer methods, scoring, timing, and session export'
};

const start = performance.now();
await mkdir(directory, { recursive: true });
const engine = await node(['--test', 'coach-engine.test.mjs', 'evidence-model.test.cjs']);
console.log(engine.stdout.trim());

let rebuild = null;
if (argv.includes('--rebuild')) {
  const input = '.local/analyst-check.json';
  const hasAnalystCase = await access(pathInProject(input)).then(() => true, error => {
    if (error.code !== 'ENOENT') throw error;
    return false;
  });
  console.log('Rebuilding the reviewed workspace from the pinned GRID source.');
  rebuild = await node(['coach-data.mjs', ...(hasAnalystCase ? [input] : []),
    ...(argv.includes('--self-scout') ? ['--self-scout'] : [])], { timeout: 420_000 });
  console.log(rebuild.stdout.trim());
}

const data = await checkPacket();
const { server, lines, url } = await startServer();
const runs = [];
try {
  for (let index = 0; index < rounds; index++) {
    const result = await node(['workspace-smoke.cjs'], {
      env: { ...env, COACH_WORKSPACE_URL: url, COACH_CAPTURE_PREVIEW: index === rounds - 1 ? '1' : '0' },
      timeout: 60_000
    });
    const line = result.stdout.split(/\r?\n/).find(row => row.startsWith('COACH_TIMINGS '));
    if (!line) throw new Error('Browser check returned no checkpoint timings');
    const parsed = JSON.parse(line.slice('COACH_TIMINGS '.length));
    runs.push({ ...parsed, processMs: result.elapsedMs });
    console.log(`Fresh Chrome run ${index + 1}/${rounds}: ${result.elapsedMs} ms`);
  }
} finally {
  lines.close();
  server.kill();
}

const summary = Object.fromEntries(Object.keys(stages).map(key => [
  key, distribution(runs.map(run => run.timings[key]))
]));
const report = {
  mode: 'scripted-local-browser-check', node: process.version, os: platform,
  browser: runs[0].browserVersion, engineMs: engine.elapsedMs, gridRebuildMs: rebuild?.elapsedMs ?? null,
  data, runs, summary, browserRun: distribution(runs.map(run => run.processMs)),
  openingToExport: distribution(runs.map(run => ['firstPageReady', 'verifyDecisionAndRound', 'compareCasesAndSearch',
    'saveFollowUp', 'reloadAndReopen', 'exportRunSheet'].reduce((sum, key) => sum + run.timings[key], 0))),
  elapsedMs: Math.round(performance.now() - start)
};
await writeFile(new URL('review-timing.json', directory), JSON.stringify(report, null, 2));
const seconds = ms => (ms / 1000).toFixed(2);
const timingRows = Object.entries(stages).map(([key, label]) => {
  const { minMs, medianMs, maxMs } = summary[key];
  return `| ${label} | ${seconds(minMs)} | ${seconds(medianMs)} | ${seconds(maxMs)} |`;
});
const markdown = [
  '# Coach workspace end-to-end review', '',
  `Five fresh ${report.browser} profiles on ${report.os}.`, '',
  `Engine tests: ${seconds(report.engineMs)} s. GRID rebuild: ${report.gridRebuildMs === null ? 'not requested' : seconds(report.gridRebuildMs) + ' s'}.`,
  `Data: ${data.cases} case views and ${data.roundObservations} round observations across the reviewed views. ${data.casterRounds} rounds include checked caster coordinates. ${data.reservedExcluded == null
    ? 'No prospective manifest was present in this source-only run.'
    : `All ${data.reservedExcluded} reserved series were absent from the packet.`}`, '',
  `Cloud9 self-scout: ${data.selfScoutCases} exploratory cases from ${data.selfScoutSeries} distinct series.`, '',
  '| Step | Fastest (s) | Median (s) | Slowest (s) |', '|---|---:|---:|---:|', ...timingRows, '',
  `Opening to verified run-sheet export: ${seconds(report.openingToExport.medianMs)} s median.`,
  `Complete browser test process: ${seconds(report.browserRun.medianMs)} s median, ${seconds(report.browserRun.minMs)}–${seconds(report.browserRun.maxMs)} s range (includes runner and shutdown overhead).`,
  `Whole check, including all runs: ${seconds(report.elapsedMs)} s.`, '',
  'Timing includes automated assertions and polling. It measures the local browser and scripted task path. Human preparation speed and time savings require a separate participant session.', ''
].join('\n');
await writeFile(new URL('review-timing.md', directory), markdown);
console.log(markdown);
