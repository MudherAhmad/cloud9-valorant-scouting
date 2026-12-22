// References to the earlier, already opened audits. The GRID feeds are retrieved at runtime.
const policy = { rounds: 18, coverage: 0.8, series: 3, perSeries: 1 };
const tally = (matched, n) => ({ matched, n, unknown: 0 });
const pearlBefore = ['2748754', '2775953', '2775970'];
const pearlAfter = ['2775973', '2775977', '2775984'];

export const reviewedPearl = {
  id: '79', team: 'Cloud9', map: 'pearl', ability: 'trapwire', meters: 8, cell: '8,-6',
  caseId: JSON.stringify(['79', 'pearl', 'trapwire', 8, '8,-6', pearlBefore, pearlAfter]),
  selfScout: true, scope: 'Cloud9 self-scout · historical exploration', threshold: 0.5,
  coveragePolicy: { rounds: 30, coverage: 0.8, series: 3, perSeries: 5, threshold: 0.5, minimumChange: 0.2 },
  before: pearlBefore,
  after: pearlAfter,
  expected: { before: tally(14, 36), after: tally(3, 36) }
};

export const historicalCases = [
  {
    id: '3612', team: 'Ghost Gaming', map: 'haven', ability: 'trapwire', meters: 8, cell: '-1,-10',
    decision: 'DEFER_COVERAGE', scope: 'Historical locked finalist audit', threshold: 0.55,
    coveragePolicy: policy,
    before: ['2792969', '2792979', '2792983', '2792984', '2833627', '2833645', '2833670'],
    exploration: ['2833681', '2888829', '2888830', '2934509', '2934521'],
    after: ['2934562', '2934566', '2934570'],
    expected: { before: tally(38, 64), exploration: tally(10, 46), after: tally(7, 19) }
  },
  {
    id: '54594', team: 'SK Nebula', map: 'haven', ability: 'trapwire', meters: 8, cell: '0,-11',
    decision: 'DEFER_EVIDENCE', scope: 'Historical locked finalist audit', threshold: 0.55,
    coveragePolicy: policy,
    before: ['2803541', '2938728', '2938733', '2938738'],
    exploration: ['2938745', '2938747', '2938756'],
    after: ['2938760', '2930020', '2930021'],
    expected: { before: tally(12, 48), exploration: tally(23, 38), after: tally(14, 36) }
  },
  {
    id: '1079', team: 'Sentinels', map: 'lotus', ability: 'shear', meters: 8, cell: '8,-1',
    decision: 'DEFER_EVIDENCE', scope: 'Historical pipeline audit', threshold: 0.4,
    coveragePolicy: { rounds: 12, coverage: 0.8, series: 2, perSeries: 1 },
    before: ['2819690', '2819696', '2819703'],
    after: ['2843062', '2843070'],
    expected: { before: tally(12, 36), after: tally(5, 16) }
  }
];
