import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';
import { operatorCoverage, readScoutingSeries, revision } from './grid.mjs';

const local = new URL('./.local/', import.meta.url);
const lockFile = new URL('discovery-lock.json', local);
const reportFile = new URL('audit.json', local);
const teamId = '1079';
const map = 'lotus';
const cellSize = 800;
const policy = {
  min_series_per_window: 2,
  min_measurable_rounds_per_window: 12,
  min_coverage: 0.8,
  min_actionable_rate: 0.4,
  max_stable_drop: 0.1,
  min_shift_drop: 0.2
};
const split = '2025-08-20T00:00:00Z';
const manifest = {
  discovery: {
    start_inclusive: '2025-08-01T00:00:00Z', end_exclusive: split,
    series: [
      { series_id: '2819690', started_at: '2025-08-02T21:00:00Z' },
      { series_id: '2819696', started_at: '2025-08-09T21:00:00Z' },
      { series_id: '2819703', started_at: '2025-08-17T00:00:00Z' }
    ]
  },
  validation: {
    start_inclusive: split, end_exclusive: '2025-09-01T00:00:00Z',
    series: [
      { series_id: '2843062', started_at: '2025-08-22T21:00:00Z' },
      { series_id: '2843070', started_at: '2025-08-30T21:00:00Z' }
    ]
  }
};

function utilityObservation(round, supplement) {
  const vyse = [...round.players].find(([, agent]) => agent === 'vyse')?.[0];
  if (!vyse) return { outcome: 'out_of_scope', reason: 'vyse_not_on_defense' };
  if (!Number.isFinite(round.opening) || round.opening <= round.started) {
    return { outcome: 'missing_coverage', reason: 'buy_phase_boundary_missing' };
  }
  const preBarrier = (player, time) => player === vyse && time >= round.started && time < round.opening;
  const events = round.castEvents.filter(e => e.abilityId === 'shear' && preBarrier(e.playerId, e.time));
  const paired = events.map(e => supplement.get(e.id));
  if (paired.some((row, i) => row?.ability !== 'shear' || row.player_id !== vyse || row.game_id !== round.gameId
    || !preBarrier(row.player_id, Date.parse(row.occurred_at)) || Date.parse(row.occurred_at) !== events[i].time
    || row.quality !== 'ok' || !Number.isFinite(row.interpolated?.position?.x) || !Number.isFinite(row.interpolated?.position?.y))) {
    return { outcome: 'missing_coverage', reason: 'unverified_shear_cast_position' };
  }
  const cells = new Set(paired.filter(row => row.charges_consumed > 0).map(({ interpolated: { position: p } }) =>
    `${Math.floor(p.x / cellSize)},${Math.floor(p.y / cellSize)}`
  ));
  return { cells, reason: cells.size ? 'buy_phase_shear_cast' : 'no_buy_phase_shear_cast' };
}

async function loadWindow(name) {
  const observations = [];
  for (const { series_id: id } of manifest[name].series) {
    const { rounds, supplement } = await readScoutingSeries(id, map, teamId);
    if (!rounds.length) throw new Error(`No defense rounds in ${id}`);
    observations.push(...rounds.map(round => ({
      operator: operatorCoverage(round),
      utility: utilityObservation(round, supplement),
      ref: {
        window: name, series_id: id, session: round.session, game_id: round.gameId,
        round_number: round.number, context: { patch: round.patch ?? 'unknown' }
      }
    })));
  }
  return observations;
}

function summarize(observations, cell) {
  const counts = { matched: 0, contradicted: 0, missing_coverage: 0, out_of_scope: 0 };
  const rounds = observations.map(({ utility, ref }) => {
    const outcome = utility.outcome ?? (utility.cells.has(cell) ? 'matched' : 'contradicted');
    const reason = outcome === 'contradicted' && utility.cells.size ? 'cast_from_another_cell' : utility.reason;
    counts[outcome]++;
    return { ...ref, outcome, reason };
  });
  return { counts, rounds };
}

export function verdict(discovery, validation) {
  const insufficient = reason => ({ status: 'INSUFFICIENT', coaching_action: 'DEFER_DRILL', reason });
  const rates = [];
  for (const { counts, rounds } of [discovery, validation]) {
    const measured = counts.matched + counts.contradicted;
    const coverage = measured / (measured + counts.missing_coverage);
    if (!Number.isFinite(coverage) || coverage < policy.min_coverage) return insufficient('low_coverage');
    if (measured < policy.min_measurable_rounds_per_window) return insufficient('too_few_rounds');
    const series = new Set(rounds.filter(r => ['matched', 'contradicted'].includes(r.outcome)).map(r => r.series_id));
    if (series.size < policy.min_series_per_window) return insufficient('too_few_series');
    rates.push(counts.matched / measured);
  }
  const [before, after] = rates;
  if (before < policy.min_actionable_rate) {
    if (after >= policy.min_actionable_rate && after - before >= policy.min_shift_drop) {
      return { status: 'EMERGING', coaching_action: 'ADOPT_DRILL' };
    }
    return insufficient('discovery_below_actionable_rate');
  }
  const drop = before - after;
  if (drop >= policy.min_shift_drop) return { status: 'SHIFTED', coaching_action: 'ADJUST_DRILL' };
  if (after >= policy.min_actionable_rate && drop <= policy.max_stable_drop) {
    return { status: 'CONFIRMED', coaching_action: 'ADOPT_DRILL' };
  }
  return insufficient('inconclusive_change');
}

const protocol = { revision, teamId, map, cellSize, policy, manifest, rule_version: 'vyse-shear-buy-phase-caster-cell-v1' };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const save = (path, value, flag = 'w') => writeFile(path, JSON.stringify(value, null, 2), { flag });

async function main(mode) {
  if (!['discover', 'validate'].includes(mode)) throw new Error('Use "discover" or "validate"');
  await mkdir(local, { recursive: true });
  if (mode === 'discover') {
    const older = await loadWindow('discovery');
    const tally = new Map();
    for (const { utility } of older) for (const cell of utility.cells ?? []) tally.set(cell, (tally.get(cell) ?? 0) + 1);
    const cell = [...tally].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0]?.[0];
    if (!cell) throw new Error('No measurable Shear cast cells in discovery');
    const baseline = summarize(older, cell);
    const frozen = { cell, protocol, baseline };
    await save(lockFile, { frozen, digest: digest(frozen), lockedAt: new Date().toISOString() }, 'wx');
    console.log(JSON.stringify({ discovery: baseline.counts, locked: true }));
    return;
  }
  const { frozen, digest: lockedDigest, lockedAt } = JSON.parse(await readFile(lockFile, 'utf8'));
  if (digest(frozen) !== lockedDigest || digest(frozen.protocol) !== digest(protocol)) throw new Error('Discovery lock mismatch');
  const newer = await loadWindow('validation');
  const validation = summarize(newer, frozen.cell);
  const discovery = frozen.baseline;
  const seriesSeen = new Set();
  for (const [name, window] of Object.entries(manifest)) {
    for (const series of window.series) {
      if (seriesSeen.has(series.series_id) || series.started_at < window.start_inclusive || series.started_at >= window.end_exclusive) {
        throw new Error(`Invalid split membership in ${name}`);
      }
      seriesSeen.add(series.series_id);
    }
  }
  const rounds = [...discovery.rounds, ...validation.rounds];
  const keys = new Set(rounds.map(r => [r.series_id, r.session, r.game_id, r.round_number].join(':')));
  if (keys.size !== rounds.length) throw new Error('Duplicate round key');
  const report = {
    schema_version: '0.1.0', source: { kind: 'grid_starter', revision },
    definition: {
      habit_id: 'lotus-vyse-shear-opening', habit_type: 'defensive_utility_cast',
      team_id: teamId, map_id: map, side: 'defender', zone_id: frozen.cell, rule_version: protocol.rule_version
    },
    policy, definition_locked_at: lockedAt,
    windows: {
      discovery: { ...manifest.discovery, counts: discovery.counts },
      validation: { ...manifest.validation, counts: validation.counts }
    },
    rounds, verdict: verdict(discovery, validation)
  };
  await save(reportFile, report);
  console.log(JSON.stringify({ discovery: discovery.counts, validation: validation.counts, verdict: report.verdict }));
}

if (argv[1] && resolve(argv[1]) === fileURLToPath(import.meta.url)) {
  await main(argv[2]);
}
