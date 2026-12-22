import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { argv } from 'node:process';
import { readIndex, revision } from './grid.mjs';
import { agents, discoveryCell, gameRows, inventory, loadRequired, observations } from './scan.mjs';
import { assessCoverage, checkWindowSeries, compareWindows, roundKey, summarizeWindow } from './coach-engine.mjs';
import { historicalCases, reviewedPearl } from './historical-cases.mjs';

const local = new URL('./.local/', import.meta.url);
const readLocal = async name => JSON.parse(await readFile(new URL(name, local), 'utf8'));
const windows = ['before', 'exploration', 'after'];
const explorationPolicy = { rounds: 30, coverage: 0.8, series: 3, perSeries: 5, threshold: 0.5, minimumChange: 0.2 };
const argumentsList = argv.slice(2);
const selfScout = argumentsList.includes('--self-scout');
const [manifestPath, ...extraArguments] = argumentsList.filter(value => value !== '--self-scout');
if (extraArguments.length || manifestPath?.startsWith('--')) throw new Error('Use coach-data.mjs [manifest.json] [--self-scout]');

async function loadSeries(config, ids) {
  const series = [];
  for (let i = 0; i < ids.length; i += 4) {
    series.push(...await Promise.all(ids.slice(i, i + 4).map(async id => {
      try { return (await loadRequired([id], config))[0]; }
      catch (error) { return { id, unavailable: error.message }; }
    })));
  }
  return series;
}

function buildWindow(config, series) {
  const available = series.filter(row => !row.unavailable);
  const positions = new Map(available.flatMap(({ id, rounds, roundRefs }) => roundRefs.map((ref, index) => [
    roundKey({ id, ...ref }), rounds[index].get(config.ability)
  ])));
  const observed = observations(available, config.ability, config.meters).map(row => ({
    ...row, casterPositions: positions.get(roundKey(row))?.map(({ x, y }) => [x, y]) ?? null
  }));
  const seriesRows = series.map(({ id, rounds, roundRefs, unavailable }) => {
    const game = gameRows.find(row => row.series_id === id && row.map === config.map &&
      [row.team1_id, row.team2_id].includes(config.id) && row.game_id === roundRefs?.[0]?.game);
    const meta = game ?? gameRows.find(row => row.series_id === id && row.map === config.map &&
      [row.team1_id, row.team2_id].includes(config.id));
    const opponent = meta?.team1_id === config.id ? meta.team2_name : meta?.team1_name;
    return { id, defense: rounds?.length, unavailable,
      context: [meta?.patch ? `Patch ${meta.patch}` : null, opponent].filter(Boolean).join(' · '),
      date: meta?.started_at.slice(0, 10) };
  });
  return summarizeWindow({ series: seriesRows, observations: observed, lockedCell: config.cell });
}

async function planSelfScout(reserved) {
  const [rosters, sourceIndex] = await Promise.all([readIndex('meta/rosters.csv'), readIndex('val/series.csv')]);
  const sources = new Set(sourceIndex.filter(row => row.ability_supplement && !reserved.has(row.series_id))
    .map(row => row.series_id));
  const squadMaps = inventory.filter(group => ['Cloud9', 'Cloud9 GC'].includes(group.team));
  const squads = new Set(squadMaps.map(group => group.id));
  const gameMaps = new Map(gameRows.map(game => [game.game_id, game.map]));
  const indexedAbilities = new Map();
  for (const row of rosters) {
    const map = gameMaps.get(row.game_id);
    const ability = agents.get(row.character_name);
    if (row.title !== 'val' || !squads.has(row.team_id) || !map || !ability) continue;
    const key = `${row.team_id}:${map}:${row.series_id}`;
    const present = indexedAbilities.get(key) ?? new Set();
    present.add(ability);
    indexedAbilities.set(key, present);
  }
  return squadMaps.flatMap(group => {
    const { id, team, map } = group;
    const recent = [...group.series.keys()].filter(series => sources.has(series)).slice(-12);
    if (recent.length < 3) return [];
    const midpoint = Math.floor(recent.length / 2);
    const before = recent.slice(0, midpoint);
    const after = recent.slice(midpoint);
    if (group.series.get(before.at(-1)) >= group.series.get(after[0])) return [];
    const abilities = [...agents.values()].filter(ability => {
      const rosterCount = part => part.filter(series => indexedAbilities.get(`${id}:${map}:${series}`)?.has(ability)).length;
      const early = rosterCount(before);
      const late = rosterCount(after);
      return early > 0 && late > 0 && early + late >= 3;
    });
    return abilities.length ? [{ id, team, map, before, after, abilities }] : [];
  });
}

async function buildCase(config, prepared = {}) {
  const { expected, ...entry } = config;
  for (const name of windows.filter(key => config[key])) {
    entry[name] = buildWindow(config, prepared[name] ?? await loadSeries(config, config[name]));
    entry[name].coverageAssessment = assessCoverage(entry[name], config.coveragePolicy);
    if (!expected) continue;
    if (entry[name].unavailableSeries) {
      const unavailable = entry[name].perSeries.filter(row => row.unavailable).map(row => row.unavailable);
      throw new Error(`Unable to reproduce all locked series for ${entry.team}, ${name}: ${unavailable.join('; ')}`);
    }
    if (expected[name] && ['matched', 'n', 'unknown'].some(key => expected[name][key] !== entry[name][key])) {
      throw new Error(`Recount differs for ${entry.team}, ${name}`);
    }
  }
  if (!expected || entry.selfScout) {
    entry.previewDecision = compareWindows(entry.before, entry.after, config.coveragePolicy);
    entry.decision = entry.previewDecision.decision === 'DEFER_COVERAGE' ? 'DEFER_COVERAGE' : 'DEFER_EVIDENCE';
  }
  console.log(`${entry.team} · ${entry.map} · ${entry.ability}: ${entry.before.matched}/${entry.before.n} → ${entry.after.matched}/${entry.after.n}`);
  return entry;
}

await mkdir(local, { recursive: true });
const configurations = [...historicalCases];
const plan = await readLocal('prospective/plan.json').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (!plan && (selfScout || manifestPath)) {
  throw new Error('Exploratory scans require the local prospective plan to exclude reserved series. Run coach-data.mjs without arguments to rebuild the fixed judge cases.');
}
const reserved = new Set((plan?.candidates ?? []).flatMap(candidate => candidate.validation));
if (!selfScout) configurations.push(reviewedPearl);

if (manifestPath) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (!Array.isArray(manifest.cases)) throw new Error('Analyst manifest must contain a cases array');
  for (const spec of manifest.cases) {
    const { id, map, ability, meters, cell, before, after } = spec;
    if (typeof id !== 'string' || typeof map !== 'string' || ![...agents.values()].includes(ability) ||
      ![8, 16, 32].includes(meters) || typeof cell !== 'string' || !/^-?\d+,-?\d+$/.test(cell) ||
      !Array.isArray(before) || !Array.isArray(after) || !before.length || !after.length) {
      throw new Error('Invalid analyst case definition');
    }
    const coordinates = cell.split(',').map(Number);
    if (!coordinates.every(Number.isSafeInteger)) throw new Error('Invalid analyst grid coordinates');
    const normalizedCell = coordinates.join(',');
    const indexed = inventory.find(row => row.id === id && row.map === map);
    if (!indexed || [...before, ...after].some(series => !indexed.series.has(series) || reserved.has(series))) {
      throw new Error(`Unknown or reserved series in analyst case ${id}/${map}`);
    }
    if (before.some(a => after.some(b => indexed.series.get(a) >= indexed.series.get(b)))) {
      throw new Error(`Analyst case windows overlap or are out of order: ${id}/${map}`);
    }
    const caseId = JSON.stringify([id, map, ability, meters, normalizedCell, before, after]);
    configurations.push({ id, caseId, map, ability, meters, cell: normalizedCell, before, after, team: indexed.team,
      scope: 'Analyst exploration · unregistered audit', threshold: 0.5,
      coveragePolicy: explorationPolicy });
  }
}

const cases = [];
for (const config of configurations) {
  const configured = windows.filter(key => config[key]);
  checkWindowSeries(configured.map(name => [name, config[name]]));
  if (configured.some(name => config[name].some(id => reserved.has(id)))) {
    throw new Error(`Reserved series in workspace case ${config.id}/${config.map}`);
  }
}
for (const config of configurations) cases.push(await buildCase(config));
if (selfScout) {
  const planned = await planSelfScout(reserved);
  console.log(`Self-scout roster coverage: ${planned.length} team/map pairs.`);
  for (const { abilities, ...target } of planned) {
    checkWindowSeries([['before', target.before], ['after', target.after]]);
    const before = await loadSeries(target, target.before);
    const readable = before.filter(series => !series.unavailable);
    const candidates = abilities.flatMap(ability => {
      const meters = 8;
      const cell = discoveryCell(observations(readable, ability, meters));
      if (!cell) return [];
      const caseId = JSON.stringify([target.id, target.map, ability, meters, cell, target.before, target.after]);
      return [{ ...target, caseId, ability, meters, cell, selfScout: true, threshold: 0.5, coveragePolicy: explorationPolicy,
        scope: 'Cloud9 self-scout · historical exploration' }];
    });
    if (!candidates.length) continue;
    const after = await loadSeries(target, target.after);
    for (const config of candidates) cases.push(await buildCase(config, { before, after }));
  }
}

const coverage = inventory.map(({ team, map, series }) => ({ team, map, series: series.size }));
const packet = { kind: 'coach-workspace', version: 1, revision, casterPositionEvidence: 'grid-ability-supplement', cases, coverage };
const temp = new URL(`coach-workspace-${randomUUID()}.tmp`, local);
try {
  await writeFile(temp, JSON.stringify(packet), { flag: 'wx' });
  await rename(temp, new URL('coach-workspace.json', local));
} finally {
  await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; });
}
