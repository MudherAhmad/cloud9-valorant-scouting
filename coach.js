const $ = id => document.getElementById(id);
const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
};
const percent = n => Number.isFinite(n)
  ? new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }).format(n) : '—';
const metres = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const title = value => value.replace(/(^|[-_])([a-z])/g, (_, separator, letter) => (separator ? ' ' : '') + letter.toUpperCase());
const syntheticReview = globalThis.scoutingSyntheticReview;
const publicExample = syntheticReview.study;
const syntheticOnly = document.body.dataset.workspace === 'public-preview' ||
  new URLSearchParams(location.search).get('dataset') === 'synthetic';
let historicalCase = syntheticOnly ? null : globalThis.scoutingHistoricalFallback;
let cases = [historicalCase ?? publicExample];
let current = cases[0];
let roundCellFilter = null;
const targets = new Map();
const periods = { before: 'Discovery', exploration: 'Exploration', after: 'Reserved validation' };
const coverageReasons = {
  'unavailable-series': 'One or more scheduled series could not be read.',
  'too-few-rounds': 'The period has too few measurable rounds.',
  'low-coverage': 'Too many observations in the period are incomplete.',
  'too-few-series': 'Too few series to recommend the drill.'
};
const practiceExample = {
  team: 'Synthetic practice example', map: 'training grid', ability: 'trapwire', meters: 8, cell: '0,0',
  synthetic: true, threshold: 0.5, decision: 'ADOPT_DRILL', scope: 'Synthetic workflow fixture',
  before: { matched: 25, n: 36, eligible: 3, rate: 25 / 36 },
  after: { matched: 26, n: 36, eligible: 3, rate: 26 / 36 }
};
const periodLabel = (record, key) => {
  if (record.synthetic) return key === 'before' ? 'Simulated discovery' : 'Simulated follow-up';
  return key === 'after' && record.previewDecision ? 'Later exploration' : periods[key];
};

function option(value, text) {
  const el = make('option', text);
  el.value = value;
  return el;
}

function metric(name, window) {
  const metricEl = make('div');
  const head = make('div', null, 'metric-head');
  head.append(make('span', name), make('strong', percent(window.rate)));
  const bar = make('div', null, window.eligible < 3 ? 'bar is-weak' : 'bar');
  bar.style.setProperty('--decision-threshold', `${100 * (current.threshold ?? 0.5)}%`);
  const fill = make('span');
  fill.style.width = `${100 * (window.rate ?? 0)}%`;
  bar.append(fill);
  bar.setAttribute('aria-hidden', 'true');
  const interval = scoutStats.wilson(window.matched, window.n);
  const dates = (window.perSeries ?? []).flatMap(row => row.date ? [row.date] : []).sort();
  const dateRange = dates.length ? dates[0] === dates.at(-1) ? dates[0] : `${dates[0]} to ${dates.at(-1)}` : '';
  const text = [`${window.matched}/${window.n} rounds`, `${window.eligible} contributing series`, dateRange].filter(Boolean).join(' · ');
  metricEl.append(head, bar, make('div', interval
    ? `${text} · Wilson 95% ${percent(interval[0])}–${percent(interval[1])} (descriptive)`
    : text, 'metric-caption'));
  return metricEl;
}

function cardField(label, content) {
  const term = make('dt', label);
  const value = make('dd');
  value.append(content);
  return [term, value];
}

function renderCard() {
  const card = $('card');
  card.replaceChildren();
  const status = current.decision;
  const deferred = status.startsWith('DEFER');
  $('decision-title').closest('.decision').classList.toggle('is-defer', deferred);
  $('decision-title').closest('.decision').querySelector('.eyebrow').textContent = current.synthetic ? 'Synthetic drill example' : 'Coach decision';
  $('decision-title').textContent = ({
    DEFER_COVERAGE: 'Defer the drill',
    DEFER_EVIDENCE: 'Keep reviewing',
    ADOPT_DRILL: 'Adopt the drill',
    ADJUST_DRILL: 'Adjust the drill'
  })[status];
  if (deferred) {
    const data = current.after;
    const rows = data?.perSeries ?? [];
    const reviewed = rows.filter(row => !row.unavailable).length;
    const sample = data && `${periodLabel(current, 'after')}: ${data.matched} of ${data.n} measurable rounds supported the pattern. ` +
      `Measurable rounds span ${data.eligible}${reviewed ? ` of ${reviewed} reviewed` : ''} series.`;
    const coverageGap = ['before', 'after'].flatMap(key => {
      const code = current[key]?.coverageAssessment?.reason;
      const gap = coverageReasons[code];
      if (!gap) return [];
      return [key === 'before' ? `${periodLabel(current, key)}: ${gap}` : gap];
    }).join(' ');
    const reason = current.error ? 'Validation data could not be read.'
      : current.previewDecision && status === 'DEFER_EVIDENCE' ? 'This exploratory measurement has no registered validation decision.'
        : status === 'DEFER_EVIDENCE' ? 'The observed change fell short of the locked decision rule.'
          : [sample, coverageGap].filter(Boolean).join(' ');
    const ghost = current.team === 'Ghost Gaming' && current.map === 'haven' && !current.previewDecision && status === 'DEFER_COVERAGE';
    const example = current === publicExample;
    const next = !data ? 'Restore the unavailable series and rerun the locked check.'
      : status === 'DEFER_EVIDENCE' ? 'Retest on a separately reserved series block.'
        : ghost ? 'Collect measurable Cypher rounds from at least two more series. Reassess once at least three eligible series contribute measurable rounds in total.'
          : syntheticReview.reviewCondition;
    const outside = rows.reduce((sum, s) => sum + (s.outside ?? 0), 0);
    const agent = current.ability === 'trapwire' ? 'Cypher' : 'the relevant agent';
    const choice = rows.length ? `${outside} defensive rounds without ${agent}, excluded from the location rate.`
      : 'Agent selection is unavailable for this window.';
    if (ghost || example) card.append(...cardField('Today’s action', syntheticReview.action));
    card.append(...cardField('Why', reason));
    const pair = roundComparison(current);
    if (pair.length) card.append(...cardField('Quick check', `${roundReference(pair[0])} (tracked cell) and ${roundReference(pair[1])} (another caster location).`));
    card.append(...cardField(ghost || example ? 'Reopen when' : 'What to collect next', next), ...cardField('Agent selection', choice));
    return;
  }
  const references = (current.after?.evidence ?? []).filter(r => r.outcome !== 'missing');
  const selected = ['supporting', 'contradicting'].flatMap(outcome => references.filter(r => r.outcome === outcome).slice(0, 1));
  selected.push(...references.filter(r => !selected.includes(r)).slice(0, 3 - selected.length));
  const ids = selected.length ? selected.map(r => `${r.id} · R${r.number} (${r.outcome}, patch ${r.patch ?? 'unknown'})`).join(' / ') : 'No round references available.';
  const input = make('input');
  input.type = 'number';
  input.id = 'coach-target';
  input.min = 0;
  input.max = 10;
  input.step = 1;
  input.value = targets.get(current) ?? 7;
  input.setAttribute('aria-label', 'Successful repetitions out of 10');
  input.setAttribute('aria-describedby', 'target-source');
  input.addEventListener('change', () => {
    input.value = String(Math.max(0, Math.min(10, Math.round(input.valueAsNumber || 0))));
    targets.set(current, input.value);
  });
  const target = make('div');
  const source = make('span', ' / 10 successful reps · editable template suggestion, not calculated from GRID', 'caption');
  source.id = 'target-source';
  target.append(input, source);
  const objective = status === 'ADJUST_DRILL'
    ? 'Rehearse the opening with both the locked setup and an alternative setup; keep the team ready for either.'
    : 'Rehearse entry against the recurring setup from the locked area.';
  card.append(...cardField('Tactical objective', objective),
    ...cardField('Roles', 'Initiator checks the entry route. Duelist calls the route and leads the entry.'),
    ...cardField('Timing', 'Set up during the buy phase. Rehearse entry within the first 15 seconds after barrier drop.'),
    ...cardField('Success criterion', 'The entry pair clears the exercise route and reaches the agreed checkpoint within 15 seconds.'),
    ...cardField('Reference rounds', ids), ...cardField('Coach Target', target));
  if (current.sensitive?.length) {
    card.append(...cardField('Sensitivity', `The decision changes when removing ${current.sensitive.length} individual series in turn.`));
  }
}

const castEvidenceKind = row => {
  if (row.outcome !== 'contradicting' || !Array.isArray(row.castCells)) return row.outcome;
  return row.castCells.length ? 'other-cell' : 'no-cast';
};

const roundReference = row => `${row.id} · Round ${row.number}`;

function roundComparison(record) {
  const rounds = record.after?.evidence ?? [];
  const support = rounds.find(row => castEvidenceKind(row) === 'supporting');
  const otherCasts = rounds.filter(row => castEvidenceKind(row) === 'other-cell');
  const other = otherCasts.find(row => row.id === support?.id && row.game === support?.game) ?? otherCasts[0];
  return support && other ? [support, other] : [];
}

function addRoundDetails(item, round) {
  item.append(make('p', `Patch ${round.patch ?? 'unknown'} · Session ${round.session} · Map ID ${round.game}`));
  if (round.castCells?.length) item.append(make('p', `Observed caster cells: ${round.castCells.join(' / ')}`));
  if (!round.casterPositions?.length) return;
  const cellCm = current.meters * 100;
  const list = make('ul', null, 'cast-positions');
  for (const [x, y] of round.casterPositions) {
    const cell = `${Math.floor(x / cellCm)},${Math.floor(y / cellCm)}`;
    const label = cell === current.cell ? ' · locked cell' : '';
    list.append(make('li', `Caster X ${metres.format(x / 100)} m, Y ${metres.format(y / 100)} m · cell (${cell})${label}`));
  }
  item.append(make('p', 'Player position when the ability was cast (interpolated)'), list);
}

function showRoundEvidence(period, filter) {
  $('period').value = period;
  $('outcome').value = filter;
  roundCellFilter = null;
  $('evidence').open = true;
  renderEvidence();
}

function renderCastBreakdown(keys) {
  const rows = keys.flatMap(key => {
    const window = current[key];
    if (!Array.isArray(window.evidence)) return [];
    const measured = window.evidence.filter(row => row.outcome !== 'missing').map(castEvidenceKind);
    if (measured.length !== window.n || measured.includes('contradicting') || !measured.length) return [];
    const locked = measured.filter(kind => kind === 'supporting').length;
    const other = measured.filter(kind => kind === 'other-cell').length;
    const noCast = measured.filter(kind => kind === 'no-cast').length;
    if (locked + other + noCast !== window.n || locked !== window.matched) return [];
    const label = periodLabel(current, key);
    const row = make('tr');
    const heading = make('th', label);
    heading.scope = 'row';
    const castRounds = locked + other;
    row.append(heading, make('td', `${castRounds}/${window.n}`));
    for (const [value, display, filter, description] of [
      [locked, castRounds ? `${locked}/${castRounds}` : '—', 'supporting', 'a cast in the locked cell'],
      [other, other, 'other-cell', 'casts only in other cells'],
      [noCast, noCast, 'no-cast', 'no qualifying cast']
    ]) {
      const cell = make('td');
      if (value) {
        const button = make('button', display, 'breakdown-count');
        button.type = 'button';
        button.setAttribute('aria-label', `${label}: show ${value} rounds with ${description}`);
        button.addEventListener('click', () => {
          showRoundEvidence(key, filter);
          $('outcome').focus();
        });
        cell.append(button);
      } else cell.textContent = display;
      row.append(cell);
    }
    return [row];
  });
  $('cast-breakdown').hidden = !rows.length;
  $('cast-breakdown-rows').replaceChildren(...rows);
}

function renderEvidence() {
  const window = current[$('period').value];
  const filter = $('outcome').value;
  const series = window?.perSeries ?? [];
  $('series').replaceChildren(...series.map(s => {
    const row = make('tr');
    const context = s.unavailable ?? ([s.date, s.context].filter(Boolean).join(' · ') || null);
    for (const value of [s.id, s.matched, s.contradicted, s.unknown, s.outside, context]) row.append(make('td', value ?? '—'));
    return row;
  }));
  $('series-note').textContent = series.length ? 'Agent absence is counted separately and excluded from the location rate.'
    : 'Only aggregate evidence is available for this period.';
  const rounds = (window?.evidence ?? []).filter(r => (filter === 'all' || filter === r.outcome || filter === castEvidenceKind(r)) &&
    (roundCellFilter === null || r.castCells?.includes(roundCellFilter)));
  $('round-status').textContent = window?.evidence ? `${rounds.length} rounds in this view`
    : 'Round references are shown when included in the local audit.';
  if (roundCellFilter !== null) $('round-status').textContent += ` · Casts in cell ${roundCellFilter}`;
  $('clear-cell').hidden = roundCellFilter === null;
  $('rounds').replaceChildren(...rounds.map(r => {
    const item = make('details');
    const kind = castEvidenceKind(r);
    const label = ({ 'other-cell': 'Cast only in other cells', 'no-cast': 'No qualifying buy-phase cast' })[kind] ?? title(r.outcome);
    item.append(make('summary', `${roundReference(r)} · ${label}`));
    addRoundDetails(item, r);
    return item;
  }));
  document.dispatchEvent(new CustomEvent('coach-evidence', { detail: { current, window } }));
}

function render() {
  current = cases[Number($('case-picker').value) || 0];
  $('case-meta').textContent = `${current.team} · ${title(current.map)} defense`;
  $('decision-context').textContent = `${$('case-meta').textContent} · ${title(current.ability)} · Player cell at cast (${current.cell})`;
  $('definition').textContent = current.synthetic ? 'Synthetic practice fixture. This case contains no GRID observations.'
    : `${title(current.ability)} in the buy phase · ${current.meters} m cell (${current.cell}) where the player stood at the cast`;
  $('rate-caption').textContent = `Share of measurable rounds with a cast from the locked area. Dashed marker: ${percent(current.threshold ?? 0.5)} practice threshold.`;
  $('supporting-round').hidden = !current.after?.evidence?.some(row => row.outcome === 'supporting');
  $('compare-rounds').hidden = !roundComparison(current).length;
  $('round-comparison').hidden = true;
  $('comparison-rounds').replaceChildren();
  $('measurement-scope').hidden = Boolean(current.synthetic);
  const keys = Object.keys(periods).filter(key => current[key]);
  $('chart').replaceChildren(...keys.map(key => metric(periodLabel(current, key), current[key])));
  $('period').replaceChildren(...keys.map(key => option(key, periodLabel(current, key))));
  $('period').value = keys.at(-1);
  roundCellFilter = null;
  $('outcome').value = 'all';
  renderCastBreakdown(keys);
  renderCard();
  renderEvidence();
}

function setCases(results, main) {
  const fallback = historicalCase ?? publicExample;
  cases = results.length ? results : [fallback];
  const caseLabel = record => record.selfScout
    ? `${record.team} · ${title(record.map)} · ${title(record.ability)} · Self-scout`
    : `${record.team} · ${title(record.map)}${record.previewDecision ? ' · Exploration' : ''}`;
  $('case-picker').replaceChildren(...cases.map((c, i) => option(i,
    caseLabel(c))));
  if (main) $('case-picker').value = String(cases.findIndex(c => `${c.team}:${c.map}` === main || c.team === main));
  render();
}

$('audit-file').addEventListener('change', async event => {
  try {
    const [file] = event.target.files;
    if (!file) return;
    const audit = JSON.parse(await file.text());
    if (audit.kind === 'coach-workspace') {
      document.dispatchEvent(new CustomEvent('coach-packet', { detail: audit }));
      return;
    }
    if (audit.kind === 'ghost-coverage-evidence' && Array.isArray(audit.evidence)) {
      const ghost = cases.find(record => record.team === 'Ghost Gaming' && record.map === 'haven') ?? historicalCase;
      if (!ghost) throw new Error('Open the complete Ghost Gaming audit packet first');
      historicalCase = { ...ghost, after: { ...ghost.after, evidence: audit.evidence } };
      setCases([...cases.filter(c => c.team !== ghost.team || c.map !== ghost.map), historicalCase], `${ghost.team}:${ghost.map}`);
      $('file-status').textContent = 'Ghost Gaming round references loaded.';
      return;
    }
    if (!Array.isArray(audit.results) || !audit.results.every(c => c.before && typeof c.decision === 'string')) {
      throw new Error('Unsupported audit');
    }
    setCases(audit.results, audit.main);
    $('file-status').textContent = `${audit.results.length} cases loaded from this audit.`;
  } catch {
    $('file-status').textContent = 'Choose prospective validation.json or ghost-evidence.json.';
  }
});
$('case-picker').addEventListener('change', render);
$('compare-rounds').addEventListener('click', () => {
  const pair = roundComparison(current);
  if (!pair.length) return;
  $('comparison-rounds').replaceChildren(...pair.map((round, index) => {
    const article = make('article', null, 'comparison-round');
    article.append(make('h3', index === 0 ? 'Cast from the tracked cell' : 'Cast from another location'),
      make('p', roundReference(round)));
    addRoundDetails(article, round);
    return article;
  }));
  $('round-comparison').hidden = false;
  $('comparison-title').focus();
});
$('supporting-round').addEventListener('click', () => {
  showRoundEvidence('after', 'supporting');
  const round = $('rounds').querySelector('details');
  if (!round) return;
  round.open = true;
  round.querySelector('summary').focus();
});
$('period').addEventListener('change', () => { roundCellFilter = null; renderEvidence(); });
$('outcome').addEventListener('change', renderEvidence);
function openPracticeExample() {
  setCases([...cases.filter(c => c !== practiceExample), practiceExample], practiceExample.team);
}
$('try-practice-example').addEventListener('click', () => {
  openPracticeExample();
  $('decision-title').tabIndex = -1;
  $('decision-title').focus();
});
$('print-card').addEventListener('click', () => {
  document.body.classList.add('print-card');
  window.print();
  document.body.classList.remove('print-card');
});
setCases([], null);
