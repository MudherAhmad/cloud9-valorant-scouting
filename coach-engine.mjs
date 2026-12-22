function unique(items, keyOf, label) {
  const keys = new Set();
  for (const item of items) {
    const key = keyOf(item);
    if (keys.has(key)) throw new Error(`Duplicate ${label}: ${key}`);
    keys.add(key);
  }
  return keys;
}

export const roundKey = row => JSON.stringify([row.id, row.game, row.session, row.number]);
const ratio = (numerator, denominator) => denominator ? numerator / denominator : null;

export function summarizeWindow({ series, observations, lockedCell }) {
  const ids = unique(series, row => row.id, 'series');
  unique(observations, roundKey, 'round');
  const bySeries = new Map(series.map(row => [row.id, []]));
  for (const row of observations) {
    if (!ids.has(row.id)) throw new Error(`Unplanned observation: ${row.id}`);
    if (!row.game || !Number.isInteger(row.number) || row.number < 1 ||
      !Number.isInteger(row.session) || row.session < 1 ||
      (row.cells != null && !(row.cells instanceof Set))) {
      throw new Error(`Invalid round observation: ${roundKey(row)}`);
    }
    bySeries.get(row.id).push(row);
  }

  const locations = new Map();
  const evidence = [];
  const perSeries = series.map(({ id, defense, context, date, unavailable }) => {
    const rows = bySeries.get(id);
    if (unavailable) {
      if (rows.length) throw new Error(`Unavailable series has observations: ${id}`);
      return { id, context, date, unavailable };
    }
    if (!Number.isInteger(defense) || defense < rows.length) throw new Error(`Invalid defense total: ${id}`);
    let matched = 0;
    let unknown = 0;
    for (const { cells, ...row } of rows) {
      const supporting = cells?.has(lockedCell) ?? false;
      if (cells == null) unknown++;
      if (supporting) matched++;
      for (const cell of cells ?? []) locations.set(cell, (locations.get(cell) ?? 0) + 1);
      evidence.push({ ...row, castCells: [...cells ?? []],
        outcome: cells == null ? 'missing' : supporting ? 'supporting' : 'contradicting' });
    }
    const n = rows.length - unknown;
    return { id, n, matched, unknown, contradicted: n - matched, outside: defense - rows.length,
      rate: ratio(matched, n), context, date };
  });
  const n = perSeries.reduce((sum, row) => sum + (row.n ?? 0), 0);
  const matched = perSeries.reduce((sum, row) => sum + (row.matched ?? 0), 0);
  const unknown = perSeries.reduce((sum, row) => sum + (row.unknown ?? 0), 0);
  return {
    n, matched, unknown, rate: ratio(matched, n), coverage: ratio(n, n + unknown),
    eligible: perSeries.filter(row => row.n > 0).length,
    unavailableSeries: perSeries.filter(row => row.unavailable).length,
    perSeries, evidence, cells: [...locations].map(([cell, rounds]) => ({ cell, rounds }))
  };
}

export function assessCoverage(window, policy) {
  if (window.unavailableSeries > 0) return { accepted: false, reason: 'unavailable-series' };
  if (window.n < policy.rounds) return { accepted: false, reason: 'too-few-rounds' };
  if (window.coverage == null || window.coverage < policy.coverage) return { accepted: false, reason: 'low-coverage' };
  if (window.perSeries.filter(row => row.n >= policy.perSeries).length < policy.series) {
    return { accepted: false, reason: 'too-few-series' };
  }
  return { accepted: true };
}

export function compareWindows(before, after, policy) {
  const first = assessCoverage(before, policy);
  const second = assessCoverage(after, policy);
  if (!first.accepted || !second.accepted) {
    return { decision: 'DEFER_COVERAGE', before: first, after: second };
  }
  const drop = before.rate - after.rate;
  const meetsChange = change => change + Number.EPSILON >= policy.minimumChange;
  const wasCommon = before.rate >= policy.threshold;
  const isCommon = after.rate >= policy.threshold;
  const decision = wasCommon && !isCommon && meetsChange(drop) ? 'ADJUST_DRILL'
    : isCommon && (wasCommon || meetsChange(-drop)) ? 'ADOPT_DRILL' : 'DEFER_EVIDENCE';
  return { decision, before: first, after: second, drop };
}

export function checkWindowSeries(entries) {
  unique(entries.flatMap(([label, ids]) => ids.map(id => ({ id, label }))), item => item.id, 'series between windows');
}
