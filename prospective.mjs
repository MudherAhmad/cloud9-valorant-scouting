import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { argv } from 'node:process';
import { readIndex, revision } from './grid.mjs';
import { agents, gameRows, inventory, loadRequired, observations, counts, discoveryCell } from './scan.mjs';

const privateDir = new URL('./.local/prospective/', import.meta.url);
const digest = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, null, 2);
const artifact = name => new URL(name, privateDir);
const read = async name => JSON.parse(await readFile(artifact(name), 'utf8'));
const save = (name, value) => writeFile(artifact(name), json(value), { flag: 'wx' });
const files = ['prospective.mjs', 'scan.mjs', 'grid.mjs'];
const policy = Object.freeze({ meters: 8, floor: 0.5, drop: 0.2, coverage: 0.8, rounds: 30,
  series: 3, perSeries: 5, mainRounds: 60, mainSeries: 5, maxGroups: 12, maxSeriesPerPeriod: 8 });

async function codeHash() {
  const hashes = {};
  for (const name of files) hashes[name] = digest(await readFile(new URL(name, import.meta.url)));
  return hashes;
}

function previousExposure() {
  const all = inventory.filter(group => group.series.size >= 10);
  const fullReserved = new Set(all.flatMap(group => [...group.series.keys()].slice(-3)));
  const pilot = inventory.map(group => [...group.series].filter(([, date]) => date.startsWith('2026')))
    .filter(matches => matches.length >= 10).slice(0, 3).map(matches => matches.map(([id]) => id));
  const pilotReserved = new Set(pilot.flatMap(ids => ids.slice(-3)));
  return new Set([
    ...all.flatMap(group => [...group.series.keys()].slice(0, -3).filter(id => !fullReserved.has(id))),
    ...pilot.flatMap(ids => ids.slice(0, -3).filter(id => !pilotReserved.has(id))),
    '2748743', '2819690', '2819696', '2819703', '2843062', '2843070',
    '2934562', '2934566', '2934570', '2938760', '2930020', '2930021'
  ]);
}

async function buildPlan() {
  const exposed = previousExposure();
  const byGame = new Map(gameRows.map(game => [game.game_id, game]));
  const roster = new Map();
  for (const row of await readIndex('meta/rosters.csv')) {
    const game = byGame.get(row.game_id);
    const ability = agents.get(row.character_name);
    if (row.title !== 'val' || !game || !ability) continue;
    const key = `${row.team_id}:${game.map}:${row.series_id}`;
    const seen = roster.get(key) ?? new Set();
    seen.add(ability);
    roster.set(key, seen);
  }
  const options = inventory.flatMap(group => {
    const series = [...group.series.keys()];
    const freshPair = series.length < 10 && series.every(id => !exposed.has(id));
    const abilities = [...agents.values()].flatMap(ability => {
      const playable = series.filter(id => roster.get(`${group.id}:${group.map}:${id}`)?.has(ability));
      const suffix = playable.findLastIndex(id => exposed.has(id)) + 1;
      const count = Math.min(policy.maxSeriesPerPeriod, playable.length - suffix, Math.floor(playable.length / 2));
      if (count < policy.series) return [];
      const splitId = playable.at(-count);
      const split = series.indexOf(splitId);
      const discoveryStart = series.indexOf(playable.slice(0, -count).slice(-policy.maxSeriesPerPeriod)[0]);
      return [{ id: group.id, team: group.team, map: group.map, ability, freshPair,
        discovery: series.slice(discoveryStart, split), validation: series.slice(split),
        potentialDiscovery: Math.min(playable.length - count, policy.maxSeriesPerPeriod), potentialValidation: count }];
    });
    return abilities.sort((a, b) => b.potentialValidation - a.potentialValidation ||
      b.potentialDiscovery - a.potentialDiscovery || a.ability.localeCompare(b.ability)).slice(0, 1);
  });
  options.sort((a, b) => Number(b.freshPair) - Number(a.freshPair) ||
    Math.min(b.potentialDiscovery, b.potentialValidation) - Math.min(a.potentialDiscovery, a.potentialValidation) ||
    b.potentialValidation - a.potentialValidation || a.team.localeCompare(b.team) || a.map.localeCompare(b.map));
  const candidates = [];
  const validators = new Set();
  const discoveries = new Set();
  for (const candidate of options) {
    if (candidate.validation.some(id => exposed.has(id) || discoveries.has(id) || validators.has(id)) ||
      candidate.discovery.some(id => validators.has(id))) continue;
    candidates.push(candidate);
    candidate.validation.forEach(id => validators.add(id));
    candidate.discovery.forEach(id => discoveries.add(id));
    if (candidates.length === policy.maxGroups) break;
  }
  return { revision, policy, candidates, metadataEligible: options.length, excludedPriorSeries: exposed.size,
    code: await codeHash() };
}

function summarize(rounds, cell, allSeries) {
  const total = counts(rounds, cell);
  const perSeries = allSeries.map(({ id, rounds: raw }) => {
    const values = counts(rounds.filter(round => round.id === id), cell);
    const direction = values.n < policy.perSeries || values.rate === policy.floor ? 0 : Math.sign(values.rate - policy.floor);
    return { id, ...values, contradicted: values.n - values.matched,
      outside: raw.length - values.n - values.unknown, direction };
  });
  const coverage = total.n / (total.n + total.unknown);
  const eligible = perSeries.filter(s => s.n >= policy.perSeries).length;
  return { ...total, coverage: Number.isFinite(coverage) ? coverage : null, eligible,
    above: perSeries.filter(s => s.direction === 1).length, below: perSeries.filter(s => s.direction === -1).length,
    perSeries, evidence: rounds.map(({ id, game, session, number, patch, cells }) => ({
      id, game, session, number, patch, outcome: cells == null ? 'missing' : cells.has(cell) ? 'supporting' : 'contradicting'
    })),
    qualifies: total.n >= policy.rounds && eligible >= policy.series && coverage >= policy.coverage };
}

const reverses = (before, after) => before != null && after != null &&
  before >= policy.floor && after < policy.floor && before - after >= policy.drop;
function without(window, series) {
  const n = window.n - series.n;
  return n ? (window.matched - series.matched) / n : null;
}

function evaluate(before, after) {
  const sensitive = [
    ...before.perSeries.filter(s => s.n && !reverses(without(before, s), after.rate)).map(s => s.id),
    ...after.perSeries.filter(s => s.n && !reverses(before.rate, without(after, s))).map(s => s.id)
  ];
  const hasDrop = reverses(before.rate, after.rate);
  const enoughDirection = before.above >= policy.series && after.below >= policy.series;
  const mainCoverage = [before, after].every(w => w.n >= policy.mainRounds && w.eligible >= policy.mainSeries);
  const decision = !after.qualifies ? 'DEFER_COVERAGE'
    : hasDrop && enoughDirection ? 'ADJUST_DRILL'
      : after.rate >= policy.floor ? 'ADOPT_DRILL' : 'DEFER_EVIDENCE';
  return { decision, hasDrop, enoughDirection, mainCoverage,
    sensitive: hasDrop ? sensitive : [], main: after.qualifies && hasDrop && enoughDirection && !sensitive.length };
}

async function run() {
  await mkdir(privateDir, { recursive: true });
  if (argv[2] === 'plan') {
    const plan = await buildPlan();
    await save('plan.json', plan);
    console.log(json({ manifestSha256: digest(json(plan)), metadataEligible: plan.metadataEligible,
      priorExposureExcluded: plan.excludedPriorSeries, code: plan.code,
      candidates: plan.candidates.map(c => ({ team: c.team, map: c.map, ability: c.ability,
        freshPair: c.freshPair, older: c.discovery.length, held: c.validation.length })) }));
    return;
  }
  const plan = await read('plan.json');
  if (json(plan.code) !== json(await codeHash()) || plan.revision !== revision || json(plan.policy) !== json(policy)) {
    throw new Error('The saved plan does not match the source or policy');
  }
  const publicFile = new URL('./PROSPECTIVE-PLAN.json', import.meta.url);
  const recordedPlan = JSON.parse(await readFile(publicFile, 'utf8'));
  if (recordedPlan.manifestSha256 !== digest(json(plan))) throw new Error('The committed manifest digest does not match');
  const committed = name => JSON.parse(execFileSync('git', ['show', `HEAD:${name}`], {
    cwd: new URL('.', import.meta.url), encoding: 'utf8'
  }));
  if (committed('PROSPECTIVE-PLAN.json').manifestSha256 !== recordedPlan.manifestSha256) {
    throw new Error('Commit the plan before opening telemetry');
  }
  if (argv[2] === 'discover') {
    const found = [];
    for (const candidate of plan.candidates) {
      try {
        const all = await loadRequired(candidate.discovery, candidate);
        const rows = observations(all, candidate.ability, policy.meters);
        const cell = discoveryCell(rows);
        const before = summarize(rows, cell, all);
        found.push({ ...candidate, cell, before, admitted: Boolean(cell && before.qualifies &&
          before.rate >= policy.floor && before.above >= policy.series) });
      } catch (error) {
        found.push({ ...candidate, error: error.message, admitted: false });
      }
      const { team, map, before, admitted } = found.at(-1);
      console.log(json({ team, map, admitted, n: before?.n, rate: before?.rate, above: before?.above, error: found.at(-1).error }));
    }
    await save('discovery.json', found);
    console.log(json({ discoverySha256: digest(json(found)), admitted: found.filter(c => c.admitted).length }));
    return;
  }
  if (argv[2] !== 'validate') throw new Error('Use plan, discover or validate');
  const discovered = await read('discovery.json');
  const locked = JSON.parse(await readFile(new URL('./PROSPECTIVE-DISCOVERY.json', import.meta.url), 'utf8'));
  if (locked.discoverySha256 !== digest(json(discovered))) throw new Error('The committed discovery digest does not match');
  if (committed('PROSPECTIVE-DISCOVERY.json').discoverySha256 !== locked.discoverySha256) {
    throw new Error('Commit the discovery lock before reading validation');
  }
  const results = [];
  for (const candidate of discovered.filter(c => c.admitted)) {
    try {
      const all = await loadRequired(candidate.validation, candidate);
      const rows = observations(all, candidate.ability, policy.meters);
      const after = summarize(rows, candidate.cell, all);
      results.push({ ...candidate, after, ...evaluate(candidate.before, after) });
    } catch (error) {
      results.push({ ...candidate, decision: 'DEFER_COVERAGE', main: false, error: error.message });
    }
    console.log(json({ team: candidate.team, map: candidate.map, after: results.at(-1).after?.rate,
      n: results.at(-1).after?.n, decision: results.at(-1).decision, main: results.at(-1).main, error: results.at(-1).error }));
  }
  const main = results.filter(c => c.main).sort((a, b) => Number(b.freshPair) - Number(a.freshPair) ||
    Number(b.mainCoverage) - Number(a.mainCoverage) ||
    b.after.eligible - a.after.eligible || b.after.n - a.after.n ||
    a.team.localeCompare(b.team) || a.map.localeCompare(b.map))[0]?.team ?? null;
  const report = { results, main };
  await save('validation.json', report);
  console.log(json({ validationSha256: digest(json(report)), tested: results.length, main }));
}

if (!(argv[2] === 'plan') && !existsSync(artifact('plan.json'))) throw new Error('Create and commit a plan first');
await run();
