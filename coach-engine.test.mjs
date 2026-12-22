import test from 'node:test';
import assert from 'node:assert/strict';
import { assessCoverage, checkWindowSeries, compareWindows, summarizeWindow } from './coach-engine.mjs';

const locked = '0,1';
const series = (id, defense = 12) => ({ id, defense });
const round = (id, number, cells, game = 'map-1', session = 1) => ({
  id, game, session, number, cells: cells == null ? null : new Set(cells)
});
const summarize = (planned, rounds) => summarizeWindow({ series: planned, observations: rounds, lockedCell: locked });

test('distinguishes no cast, other cell, missing, and agent absence', () => {
  const data = summarize([series('a', 5)], [
    round('a', 1, [locked, locked]), round('a', 2, []), round('a', 3, ['1,1']), round('a', 4, null)
  ]);
  assert.deepEqual(data.evidence.map(r => r.outcome), ['supporting', 'contradicting', 'contradicting', 'missing']);
  const { matched, n, unknown, outside, contradicted } = data.perSeries[0];
  assert.deepEqual({ matched, n, unknown, outside, contradicted }, { matched: 1, n: 3, unknown: 1, outside: 1, contradicted: 2 });
  assert.equal(data.rate, 1 / 3);
  assert.equal(data.coverage, 0.75);
  assert.equal(data.cells.find(c => c.cell === locked).rounds, 1);
});

test('keeps agent absence outside the rate and coverage denominators', () => {
  const data = summarize([series('a'), series('b')], [round('b', 1, [locked])]);
  assert.equal(data.perSeries[0].outside, 12);
  assert.equal(data.rate, 1);
  assert.equal(data.coverage, 1);
  assert.equal(data.eligible, 1);
});

test('returns unknown rates when there are no eligible rounds', () => {
  const data = summarize([series('a')], []);
  assert.equal(data.rate, null);
  assert.equal(data.coverage, null);
  assert.equal(data.perSeries[0].outside, 12);
});

test('distinguishes an unreadable series from a measured series with an absent agent', () => {
  const data = summarize([series('a'), { id: 'b', unavailable: 'feed-not-readable' }], []);
  assert.equal(data.unavailableSeries, 1);
  assert.equal(data.perSeries[1].outside, undefined);
  assert.deepEqual(assessCoverage(data, { rounds: 1, coverage: 0.8, series: 1, perSeries: 1 }),
    { accepted: false, reason: 'unavailable-series' });
});

test('rejects duplicate identities while allowing equal round numbers in different maps or sessions', () => {
  const repeated = round('a', 3, []);
  assert.throws(() => summarize([series('a')], [repeated, repeated]), /Duplicate round/);
  assert.equal(summarize([series('a')], [repeated, round('a', 3, [], 'map-2'), round('a', 3, [], 'map-1', 2)]).n, 3);
});

test('rejects malformed or out-of-manifest evidence', () => {
  assert.throws(() => summarize([series('a')], [round('b', 1, [])]), /Unplanned observation/);
  assert.throws(() => summarize([series('a')], [round('a', 0, [])]), /Invalid round/);
  assert.throws(() => summarize([series('a', 0)], [round('a', 1, [])]), /Invalid defense total/);
  assert.throws(() => summarize([series('a'), series('a')], []), /Duplicate series/);
  assert.throws(() => summarize([{ id: 'a', unavailable: 'missing' }], [round('a', 1, [])]), /Unavailable series has observations/);
});

test('checks coverage and enough contributing series separately from the pooled round count', () => {
  const rows = ['a', 'b', 'c'].flatMap(id => Array.from({ length: 10 }, (_, i) => round(id, i + 1, [])));
  const data = summarize(['a', 'b', 'c'].map(id => series(id, 20)), rows);
  const policy = { rounds: 30, coverage: 0.8, series: 3, perSeries: 5 };
  assert.deepEqual(assessCoverage(data, policy), { accepted: true });
  assert.equal(assessCoverage(data, { ...policy, rounds: 31 }).reason, 'too-few-rounds');
  assert.equal(assessCoverage(data, { ...policy, perSeries: 11 }).reason, 'too-few-series');
  assert.equal(assessCoverage({ ...data, coverage: 0.79 }, policy).reason, 'low-coverage');
  assert.equal(assessCoverage({ ...data, coverage: 0.8 }, policy).accepted, true);
});

test('keeps discovery, exploration and validation disjoint by series ID', () => {
  assert.doesNotThrow(() => checkWindowSeries([['before', ['a']], ['after', ['b']]]));
  assert.throws(() => checkWindowSeries([['before', ['a']], ['after', ['a']]]), /Duplicate series between windows/);
});

test('requires a covered and substantial change before recommending a different drill', () => {
  const policy = { rounds: 30, coverage: 0.8, series: 3, perSeries: 5, threshold: 0.5, minimumChange: 0.2 };
  const measured = rate => ({ n: 36, rate, coverage: 1, perSeries: [{ n: 12 }, { n: 12 }, { n: 12 }] });
  assert.equal(compareWindows(measured(0.7), measured(0.3), policy).decision, 'ADJUST_DRILL');
  assert.equal(compareWindows(measured(0.6), measured(0.4), policy).decision, 'ADJUST_DRILL');
  assert.equal(compareWindows(measured(0.3), measured(0.7), policy).decision, 'ADOPT_DRILL');
  assert.equal(compareWindows(measured(0.51), measured(0.49), policy).decision, 'DEFER_EVIDENCE');
  assert.equal(compareWindows(measured(0.4), measured(0.3), policy).decision, 'DEFER_EVIDENCE');
  assert.equal(compareWindows(measured(0.8), { ...measured(0.2), unavailableSeries: 1 }, policy).decision, 'DEFER_COVERAGE');
});
