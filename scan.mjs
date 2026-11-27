import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { argv } from 'node:process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readIndex, readScoutingSeries, revision } from './grid.mjs';

const directory = new URL('./.local/', import.meta.url);
const agents = new Map([
  ['vyse', 'shear'], ['cypher', 'trapwire'], ['killjoy', 'turret'], ['deadlock', 'sonic-sensor'], ['chamber', 'trademark']
]);
const measuredMinimum = 18;
const coverageMinimum = 0.8;
const holdoutSize = 3;
const concurrency = 6;

const gameRows = (await readIndex('meta/games.csv'))
  .filter(game => game.title === 'val' && game.finished === 'True' && game.session_valid === 'True')
  .sort((a, b) => a.started_at.localeCompare(b.started_at));
const groups = new Map();
for (const game of gameRows) {
  for (const n of [1, 2]) {
    const id = game[`team${n}_id`];
    const key = `${id}:${game.map}`;
    const group = groups.get(key) ?? { id, map: game.map, series: new Map() };
    group.team = game[`team${n}_name`];
    group.series.set(game.series_id, game.started_at);
    groups.set(key, group);
  }
}
const inventory = [...groups.values()].sort((a, b) =>
  b.series.size - a.series.size || a.team.localeCompare(b.team) || a.map.localeCompare(b.map)
);
await mkdir(directory, { recursive: true });
await writeFile(new URL('coverage-inventory.json', directory), JSON.stringify(inventory.map(({ team, map, series }) => ({
  team, map, series: series.size, first: [...series.values()].at(0).slice(0, 10), last: [...series.values()].at(-1).slice(0, 10)
})), null, 2));
console.log(`Inventory: ${inventory.length} team/map pairs · ${gameRows.length} completed maps · ${new Set(gameRows.map(g => g.series_id)).size} valid completed series`);

async function load(id, candidate) {
  try {
    const { rounds, supplement } = await readScoutingSeries(id, candidate.map, candidate.id, { utilityOnly: true });
    const roundKeys = new Set();
    return { id, roundRefs: rounds.map(r => ({ game: r.gameId, session: r.session, number: r.number, patch: r.patch })),
      rounds: rounds.map(round => {
      const key = JSON.stringify([round.seriesId, round.session, round.gameId, round.number]);
      if (roundKeys.has(key)) throw new Error(`Duplicate round key in ${id}`);
      roundKeys.add(key);
      const observed = new Map();
      for (const [player, agent] of round.players) {
        const ability = agents.get(agent);
        if (!ability) continue;
        if (!(round.opening > round.started)) {
          observed.set(ability, null);
          continue;
        }
        const events = round.castEvents.filter(e => e.playerId === player && e.abilityId === ability &&
          e.time >= round.started && e.time < round.opening);
        const rows = events.map(e => supplement.get(e.id));
        if (rows.some((row, i) => row?.quality !== 'ok' || row.game_id !== round.gameId ||
          row.player_id !== player || row.ability !== ability || Date.parse(row.occurred_at) !== events[i].time ||
          !Number.isFinite(row.interpolated?.position?.x) || !Number.isFinite(row.interpolated?.position?.y))) {
          observed.set(ability, null);
          continue;
        }
        observed.set(ability, rows.filter(row => row.charges_consumed > 0).map(row => row.interpolated.position));
      }
      return observed;
    }) };
  } catch (error) {
    return { id, error: error.message };
  }
}

function observations(series, ability, meters) {
  const cm = meters * 100;
  return series.flatMap(({ id, rounds, roundRefs }) => rounds.flatMap((round, index) => {
    if (!round.has(ability)) return [];
    const positions = round.get(ability);
    return [{ id, ...roundRefs[index], cells: positions && new Set(positions.map(p => `${Math.floor(p.x / cm)},${Math.floor(p.y / cm)}`)) }];
  }));
}

function counts(rounds, cell) {
  const measured = rounds.filter(round => round.cells);
  const matched = measured.filter(round => round.cells.has(cell)).length;
  const n = measured.length;
  return { matched, n, unknown: rounds.length - n, series: new Set(measured.map(round => round.id)).size, rate: n ? matched / n : null };
}

function discoveryCell(rounds) {
  const tally = new Map();
  for (const round of rounds) for (const cell of round.cells ?? []) tally.set(cell, (tally.get(cell) ?? 0) + 1);
  return [...tally].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0]?.[0];
}

function evaluate(candidate, older, newer) {
  const signals = [];
  for (const ability of agents.values()) for (const meters of [8, 16, 32]) {
    const discovery = observations(older, ability, meters);
    const exploration = observations(newer, ability, meters);
    const cell = discoveryCell(discovery);
    if (!cell) continue;
    const a = counts(discovery, cell);
    const b = counts(exploration, cell);
    if ([a, b].some(w => w.n < measuredMinimum || w.series < 3 || w.n / (w.n + w.unknown) < coverageMinimum)) continue;
    signals.push({ team: candidate.team, map: candidate.map, ability, meters, discovery: a, exploration: b,
      delta: b.rate - a.rate, heldOutSeries: candidate.holdout.length });
  }
  return signals;
}

export { agents, gameRows, inventory, loadRequired, observations, counts, discoveryCell };
const mode = argv[1] && resolve(argv[1]) === fileURLToPath(import.meta.url) ? argv[2] ?? '--inventory' : '--inventory';
if (!['--inventory', '--pilot', '--all', '--lock-finalists', '--verify-finalists'].includes(mode)) {
  throw new Error('Use --inventory, --pilot, --all, --lock-finalists or --verify-finalists');
}
const lockFile = new URL('finalists-lock.json', directory);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const save = (path, value, flag = 'w') => writeFile(path, JSON.stringify(value, null, 2), { flag });
const finalistPolicy = {
  threshold: 0.55, sensitivity: [0.3, 0.4, 0.5, 0.55, 0.6],
  minimumChange: 0.2, minimumRounds: measuredMinimum, minimumCoverage: coverageMinimum, minimumSeries: holdoutSize,
  low: 0.3
};

async function loadRequired(ids, candidate) {
  const loaded = [];
  for (let i = 0; i < ids.length; i += concurrency) {
    loaded.push(...await Promise.all(ids.slice(i, i + concurrency).map(id => load(id, candidate))));
  }
  for (const match of loaded) {
    if (match.error || !match.rounds.length) throw new Error(`Unable to read ${match.id}: ${match.error ?? 'no defense rounds'}`);
  }
  return loaded;
}

function sensitivity(before, after, policy) {
  return policy.sensitivity.map(threshold => ({
    threshold,
    before: before.rate >= threshold ? 'TRAIN' : 'DEFER',
    after: after.n < policy.minimumRounds || after.series < policy.minimumSeries ||
      after.n / (after.n + after.unknown) < policy.minimumCoverage
      ? 'INSUFFICIENT' : after.rate >= threshold ? 'TRAIN' : 'DEFER'
  }));
}

if (mode === '--verify-finalists') {
  const { frozen, sha256 } = JSON.parse(await readFile(lockFile, 'utf8'));
  if (frozen.revision !== revision || digest(frozen) !== sha256) throw new Error('Finalists lock mismatch');
  const rows = await readIndex('meta/rosters.csv');
  const results = [];
  for (const candidate of frozen.candidates) {
    const matches = await loadRequired(candidate.holdout, candidate);
    const held = observations(matches, candidate.ability, candidate.meters);
    const after = counts(held, candidate.cell);
    const decisions = sensitivity(candidate.discovery, after, frozen.policy);
    const primary = decisions.find(d => d.threshold === frozen.policy.threshold);
    const change = after.rate == null ? null : after.rate - candidate.discovery.rate;
    const confirmed = primary.after !== 'INSUFFICIENT' && (candidate.direction === 'drop'
      ? primary.before === 'TRAIN' && primary.after === 'DEFER' && after.rate <= frozen.policy.low && -change >= frozen.policy.minimumChange
      : primary.before === 'DEFER' && primary.after === 'TRAIN' && candidate.discovery.rate <= frozen.policy.low && change >= frozen.policy.minimumChange);
    const context = ids => gameRows.filter(g => ids.includes(g.series_id) && g.map === candidate.map &&
      [g.team1_id, g.team2_id].includes(candidate.id)).map(g => ({
      id: g.series_id, date: g.started_at.slice(0, 10), patch: g.patch,
      cypher: rows.filter(r => r.title === 'val' && r.game_id === g.game_id && r.team_id === candidate.id &&
        r.character_name === 'cypher').map(r => r.player_name)
    }));
    results.push({ ...candidate, after, change, confirmed, decisions,
      discoveryContext: context(candidate.discoveryIds), explorationContext: context(candidate.explorationIds),
      holdoutSeries: context(candidate.holdout).map(row => ({
        ...row, defense: matches.find(m => m.id === row.id).rounds.length,
        ...counts(held.filter(r => r.id === row.id), candidate.cell)
      }))
    });
  }
  await save(new URL('finalists-validation.json', directory), { sha256, results });
  console.log(JSON.stringify(results, null, 2));
}
if (['--pilot', '--all', '--lock-finalists'].includes(mode)) {
  const candidates = inventory.flatMap(group => {
    const dates = [...group.series];
    const in2026 = dates.filter(([, date]) => date.startsWith('2026'));
    const available = mode === '--pilot' ? in2026 : dates;
    if (available.length < 10) return [];
    return [{ ...group, exploration: available.slice(0, -holdoutSize), holdout: available.slice(-holdoutSize) }];
  });
  if (mode === '--pilot') candidates.splice(3);
  const reserved = new Set(candidates.flatMap(candidate => candidate.holdout.map(([id]) => id)));
  const byGame = new Map(gameRows.map(game => [game.game_id, game]));
  const rosterAbilities = new Map();
  for (const row of await readIndex('meta/rosters.csv')) {
    const game = byGame.get(row.game_id);
    const ability = agents.get(row.character_name);
    if (row.title !== 'val' || !game || !ability || reserved.has(row.series_id)) continue;
    const key = `${row.team_id}:${game.map}:${row.series_id}`;
    const abilities = rosterAbilities.get(key) ?? new Set();
    abilities.add(ability);
    rosterAbilities.set(key, abilities);
  }
  const signals = [];
  const report = [];
  const lockedCandidates = [];
  const priorScan = mode === '--lock-finalists'
    ? JSON.parse(await readFile(new URL('exploration-all.json', directory), 'utf8')) : null;
  for (const candidate of candidates) {
    if (priorScan && (candidate.map !== 'haven' || !['Ghost Gaming', 'SK Nebula'].includes(candidate.team))) continue;
    const ids = candidate.exploration.map(([id]) => id).filter(id => !reserved.has(id));
    const midpoint = Math.ceil(ids.length / 2);
    const olderIds = ids.slice(0, midpoint), newerIds = ids.slice(midpoint);
    const roster = id => rosterAbilities.get(`${candidate.id}:${candidate.map}:${id}`);
    const eligible = [...agents.values()].filter(ability =>
      [olderIds, newerIds].every(part => part.filter(id => roster(id)?.has(ability)).length >= 3)
    );
    const selected = ids.filter(id => eligible.some(ability => roster(id)?.has(ability)));
    if (priorScan) {
      const prior = priorScan.signals.find(s => s.team === candidate.team && s.map === candidate.map &&
        s.ability === 'trapwire' && s.meters === 8);
      if (!prior) throw new Error(`Prior finalist result missing for ${candidate.team}`);
      const discoveryIds = selected.filter(id => olderIds.includes(id));
      const older = observations(await loadRequired(discoveryIds, candidate), prior.ability, prior.meters);
      const cell = discoveryCell(older);
      const discovery = counts(older, cell);
      if (!cell || digest(discovery) !== digest(prior.discovery)) throw new Error(`Discovery recount changed for ${candidate.team}`);
      const holdout = candidate.holdout.map(([id]) => id);
      if (holdout.some(id => ids.includes(id) || ['2819690', '2819696', '2819703', '2843062', '2843070'].includes(id))) {
        throw new Error(`Holdout exposure for ${candidate.team}`);
      }
      lockedCandidates.push({ id: candidate.id, team: candidate.team, map: candidate.map, ability: prior.ability,
        meters: prior.meters, cell, discovery, discoveryIds, explorationIds: selected.filter(id => newerIds.includes(id)),
        holdout, direction: candidate.team === 'Ghost Gaming' ? 'drop' : 'rise' });
      continue;
    }
    const matches = [];
    for (let i = 0; i < selected.length; i += concurrency) {
      matches.push(...await Promise.all(selected.slice(i, i + concurrency).map(id => load(id, candidate))));
    }
    const errors = matches.filter(match => match.error);
    const older = new Set(olderIds);
    signals.push(...evaluate(candidate, matches.filter(match => !match.error && older.has(match.id)),
      matches.filter(match => !match.error && !older.has(match.id))));
    report.push({ team: candidate.team, map: candidate.map, examined: matches.length - errors.length,
      unavailable: errors.length, reserved: candidate.holdout.length });
    console.log(JSON.stringify(report.at(-1)));
  }
  if (priorScan) {
    if (lockedCandidates.length !== 2) throw new Error('Expected both finalists before locking');
    const frozen = { revision, policy: finalistPolicy, lockedAt: new Date().toISOString(), candidates: lockedCandidates };
    const sha256 = digest(frozen);
    await save(lockFile, { frozen, sha256 }, 'wx');
    console.log(JSON.stringify({ sha256, locked: lockedCandidates.map(c => c.team) }));
  } else {
    signals.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const output = mode === '--pilot' ? 'exploration-pilot.json' : 'exploration-all.json';
    await save(new URL(output, directory), { report, signals });
    console.log(JSON.stringify(signals.slice(0, 8), null, 2));
  }
}
