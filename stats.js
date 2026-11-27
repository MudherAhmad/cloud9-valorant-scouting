function wilson(successes, n) {
  if (!n) return null;
  const p = successes / n;
  const z = 1.959963984540054;
  const denominator = 1 + z * z / n;
  const center = (p + z * z / (2 * n)) / denominator;
  const margin = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

function logChoose(n, k) {
  let sum = 0;
  for (let i = 1; i <= Math.min(k, n - k); i++) sum += Math.log(n - i + 1) - Math.log(i);
  return sum;
}

function fisherExact(a, b, c, d) {
  if (!(a + b) || !(c + d)) return null;
  const first = a + b, second = c + d, successes = a + c;
  const logTotal = logChoose(first + second, successes);
  const logProbability = x => logChoose(first, x) + logChoose(second, successes - x) - logTotal;
  const observed = logProbability(a);
  let p = 0;
  for (let x = Math.max(0, successes - second); x <= Math.min(first, successes); x++) {
    const probability = logProbability(x);
    if (probability <= observed + 1e-10) p += Math.exp(probability);
  }
  return Math.min(1, p);
}

function thresholdReview(audit, threshold) {
  const { policy, windows } = audit;
  function rate(name) {
    const { counts } = windows[name];
    const measured = counts.matched + counts.contradicted;
    const coverage = measured / (measured + counts.missing_coverage);
    const series = new Set(audit.rounds.filter(row => row.window === name &&
      ['matched', 'contradicted'].includes(row.outcome)).map(row => row.series_id));
    if (!Number.isFinite(coverage) || coverage < policy.min_coverage ||
      measured < policy.min_measurable_rounds_per_window || series.size < policy.min_series_per_window) {
      return null;
    }
    return counts.matched / measured;
  }
  const before = rate('discovery');
  if (before == null) return ['INSUFFICIENT', 'INSUFFICIENT'];
  const after = rate('validation');
  if (before < threshold) {
    if (after == null) return ['DEFER', 'INSUFFICIENT'];
    const emerging = after >= threshold && after - before >= policy.min_shift_drop;
    return ['DEFER', emerging ? 'ADOPT' : 'DEFER'];
  }
  if (after == null) return ['ADOPT', 'INSUFFICIENT'];
  const drop = before - after;
  if (drop >= policy.min_shift_drop) return ['ADOPT', 'ADJUST'];
  if (after >= threshold && drop <= policy.max_stable_drop) return ['ADOPT', 'ADOPT'];
  return ['ADOPT', 'DEFER'];
}

const scoutStats = { wilson, fisherExact, thresholdReview };
