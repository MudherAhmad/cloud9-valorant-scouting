(() => {
  function simulatedWindow(prefix, groups) {
    const evidence = [];
    const perSeries = groups.map(([matched, other, noCast, outside], i) => {
      const id = `${prefix}-${i + 1}`;
      const n = matched + other + noCast;
      for (let r = 0; r < n; r++) {
        const supporting = r < matched;
        const castCells = supporting ? ['0,0'] : r < matched + other ? ['1,0'] : [];
        evidence.push({ id, number: r + 1, session: 1, game: 'simulated', patch: 'sample',
          outcome: supporting ? 'supporting' : 'contradicting', castCells });
      }
      return { id, matched, n, outside, contradicted: n - matched, unknown: 0, context: 'Simulated series' };
    });
    const matched = perSeries.reduce((count, row) => count + row.matched, 0);
    const n = evidence.length;
    return { matched, n, unknown: 0, eligible: perSeries.filter(row => row.n).length, rate: n ? matched / n : null,
      perSeries, evidence, cells: [{ cell: '0,0', rounds: matched },
        { cell: '1,0', rounds: evidence.filter(row => row.castCells.includes('1,0')).length }] };
  }

  globalThis.scoutingSyntheticReview = {
    revision: 'synthetic-review-v1',
    action: 'Defer the drill for this Trapwire caster location.',
    reviewCondition: 'Reassess with at least 30 measurable rounds, 80% coverage and three series with five measurable rounds each.',
    study: {
      team: 'Demo Team', map: 'training grid', ability: 'trapwire', meters: 8, cell: '0,0',
      decision: 'DEFER_COVERAGE', threshold: 0.5, synthetic: true, scope: 'Synthetic evidence demo',
      before: simulatedWindow('Sample A', [[5, 2, 1, 0], [4, 3, 1, 0], [5, 3, 0, 0]]),
      after: simulatedWindow('Sample B', [[2, 5, 1, 0], [0, 0, 0, 9], [0, 0, 0, 8]])
    }
  };
})();
