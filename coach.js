const $ = id => document.getElementById(id);
const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
};
const percent = n => Number.isFinite(n)
  ? new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }).format(n) : '—';
const title = value => value.replace(/(^|[-_])([a-z])/g, (_, separator, letter) => (separator ? ' ' : '') + letter.toUpperCase());
const ghost = {
  team: 'Ghost Gaming', map: 'haven', ability: 'trapwire', meters: 8, cell: '−1, −10',
  decision: 'DEFER_COVERAGE',
  before: { matched: 38, n: 64, eligible: 7, rate: 38 / 64 },
  exploration: { matched: 10, n: 46, eligible: 5, rate: 10 / 46 },
  after: {
    matched: 7, n: 19, eligible: 1, rate: 7 / 19,
    perSeries: [
      { id: '2934562', matched: 0, contradicted: 0, unknown: 0, outside: 12, n: 0, context: '12.09 · no Cypher' },
      { id: '2934566', matched: 0, contradicted: 0, unknown: 0, outside: 13, n: 0, context: '12.09 · no Cypher' },
      { id: '2934570', matched: 7, contradicted: 12, unknown: 0, outside: 0, n: 19, context: '12.09 · sarie' }
    ]
  }
};
let historicalCase = ghost;
let cases = [ghost];
let current = ghost;
const targets = new Map();
const periods = { before: 'Discovery', exploration: 'Exploration', after: 'Reserved validation' };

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
  const fill = make('span');
  fill.style.width = `${100 * (window.rate ?? 0)}%`;
  bar.append(fill);
  bar.setAttribute('aria-hidden', 'true');
  const interval = scoutStats.wilson(window.matched, window.n);
  const text = `${window.matched}/${window.n} rounds · ${window.eligible} contributing series`;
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
  $('decision-title').textContent = ({
    DEFER_COVERAGE: 'Defer the drill',
    DEFER_EVIDENCE: 'Keep reviewing',
    ADOPT_DRILL: 'Adopt the drill',
    ADJUST_DRILL: 'Adjust the drill'
  })[status];
  if (deferred) {
    const data = current.after;
    const reason = current.error ? 'Validation data could not be read.'
      : status === 'DEFER_EVIDENCE' ? 'The observed change fell short of the locked decision rule.'
        : `${data.n} measurable rounds came from ${data.eligible} eligible series.`;
    const next = !data ? 'Restore the unavailable series and rerun the locked check.'
      : status === 'DEFER_EVIDENCE' ? 'Retest on a separately reserved series block.'
        : current.team === ghost.team ? 'Collect measurable Cypher rounds from at least two additional series.'
          : 'Reconsider with at least 30 measurable rounds, 80% coverage and three series with five measurable rounds each.';
    const rows = data?.perSeries ?? [];
    const outside = rows.reduce((sum, s) => sum + s.outside, 0);
    const absent = rows.filter(s => s.outside > 0 && !s.n && !s.unknown).length;
    const choice = rows.length ? `${outside} defensive rounds without the relevant agent across this window.${absent ? ` The agent was absent for the entirety of ${absent} of ${rows.length} reviewed maps.` : ''}`
      : 'Agent selection is unavailable for this window.';
    card.append(...cardField('Why', reason), ...cardField('What to collect next', next), ...cardField('Agent selection', choice));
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

function renderEvidence() {
  const window = current[$('period').value];
  const filter = $('outcome').value;
  const series = window?.perSeries ?? [];
  $('series').replaceChildren(...series.map(s => {
    const row = make('tr');
    for (const value of [s.id, s.matched, s.contradicted, s.unknown, s.outside, s.context ?? '—']) row.append(make('td', value));
    return row;
  }));
  $('series-note').textContent = series.length ? 'Agent absence is counted separately and excluded from the location rate.'
    : 'Only aggregate evidence is available for this period.';
  const rounds = (window?.evidence ?? []).filter(r => filter === 'all' || filter === r.outcome);
  $('round-status').textContent = window?.evidence ? `${rounds.length} rounds in this view`
    : 'Round references are shown when included in the local audit.';
  $('rounds').replaceChildren(...rounds.map(r => {
    const item = make('details');
    item.append(make('summary', `${r.id} · Round ${r.number} · ${title(r.outcome)}`),
      make('p', `Patch ${r.patch ?? 'unknown'} · Session ${r.session} · Map ID ${r.game}`));
    return item;
  }));
}

function render() {
  current = cases[Number($('case-picker').value) || 0];
  $('case-meta').textContent = `${current.team} · ${title(current.map)} defense`;
  $('definition').textContent = `${title(current.ability)} in the buy phase · ${current.meters} m caster-position cell (${current.cell})`;
  const keys = Object.keys(periods).filter(key => current[key]);
  $('chart').replaceChildren(...keys.map(key => metric(periods[key], current[key])));
  $('period').replaceChildren(...keys.map(key => option(key, periods[key])));
  $('period').value = keys.at(-1);
  $('outcome').value = 'all';
  renderCard();
  renderEvidence();
}

function setCases(results, main) {
  cases = [...results, historicalCase];
  $('case-picker').replaceChildren(...cases.map((c, i) => option(i, `${c.team} · ${title(c.map)}`)));
  if (main) $('case-picker').value = String(cases.findIndex(c => `${c.team}:${c.map}` === main || c.team === main));
  render();
}

$('audit-file').addEventListener('change', async event => {
  try {
    const [file] = event.target.files;
    if (!file) return;
    const audit = JSON.parse(await file.text());
    if (audit.kind === 'ghost-coverage-evidence' && Array.isArray(audit.evidence)) {
      historicalCase = { ...ghost, after: { ...ghost.after, evidence: audit.evidence } };
      setCases(cases.filter(c => c.team !== ghost.team || c.map !== ghost.map), null);
      $('case-picker').value = String(cases.length - 1);
      render();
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
$('period').addEventListener('change', renderEvidence);
$('outcome').addEventListener('change', renderEvidence);
setCases([], null);
