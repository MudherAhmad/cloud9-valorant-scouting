const tasks = [
  {
    title: 'Choose a practice decision',
    prompt: (study, period) => `Review ${study.team} on ${study.map === 'haven' ? 'Haven' : study.map}. Decide whether to practise the specific Trapwire location. Use ${period.toLowerCase()} to explain your decision.`,
    fields: 'decision-fields',
    answerLabel: 'Your rationale'
  },
  {
    title: 'Trace a round and write the handoff',
    prompt: (_study, period) => `Find one supporting round in ${period.toLowerCase()}. Record its reference and write the next task, who should own it, when it is due, and what evidence would make you revisit the drill.`,
    fields: 'round-fields',
    answerLabel: 'Follow-up for the coach'
  }
];
const get = id => document.getElementById(id);
const worksheet = location.hash === '#worksheet';
const staticPreview = document.body.dataset.workspace === 'public-preview';
const synthetic = staticPreview || new URLSearchParams(location.search).get('dataset') === 'synthetic';
const example = globalThis.scoutingSyntheticReview;
const period = synthetic ? 'Simulated follow-up' : 'Reserved validation';
const dataset = synthetic ? 'synthetic' : 'historical';
const node = (tag, text) => {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  return element;
};
const form = get('task-form');
const start = get('start-task');
const mode = get('review-mode');
let study;
let revision;
let reviewMode;
let index = 0;
let started;
const attempts = [];

function table(caption, headings, rows) {
  const element = node('table');
  element.append(node('caption', caption));
  const header = element.createTHead().insertRow();
  for (const heading of headings) {
    const cell = node('th', heading);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = element.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.append(node('td', value ?? '—'));
  }
  return element;
}

function showWorksheet() {
  get('review-page-title').textContent = 'Manual scouting review';
  get('review-intro').hidden = true;
  get('start-panel').hidden = true;
  get('manual-evidence').hidden = false;
  const map = study.map === 'haven' ? 'Haven' : study.map;
  get('manual-definition').textContent = `${study.team} · ${map} defense · Trapwire caster cell ${study.cell} · buy phase`;
  const { before, after } = study;
  const series = after.perSeries.filter(row => row.n > 0).length;
  const requiredSeries = study.coveragePolicy?.series ?? 3;
  const discovery = synthetic ? 'Simulated discovery' : 'Discovery';
  get('manual-summary').textContent = `${discovery}: ${before.matched}/${before.n} measurable rounds. ` +
    `${period}: ${after.matched}/${after.n} measurable rounds across ${series} contributing series.`;
  const condition = synthetic ? example.reviewCondition
    : `Review the drill once measurable Cypher rounds are available from at least ${requiredSeries} eligible series in total.`;
  get('manual-recommendation').textContent = `Recommendation: ${example.action} ${condition}`;
  const summary = Object.entries({ before: discovery, exploration: 'Exploration', after: period })
    .filter(([key]) => study[key])
    .map(([key, title]) => table(title, ['Series ID', 'Supporting', 'Contradicting', 'Missing', 'Cypher absent', 'Context'],
      study[key].perSeries.map(row => [row.id, row.matched, row.contradicted, row.unknown, row.outside,
        [row.date, row.context].filter(Boolean).join(' · ')])));
  const rounds = table(`${period} round references`, ['Series ID', 'Round', 'Patch', 'Evidence', 'Observed caster cells'],
    after.evidence.map(row => [row.id, row.number, row.patch, row.outcome, row.castCells?.join(' / ') || null]));
  get('manual-tables').replaceChildren(...summary, rounds);
}

function score(fields) {
  const later = study.after;
  const series = later.perSeries.filter(row => row.n > 0);
  const absent = later.perSeries.reduce((sum, row) => sum + (row.outside ?? 0), 0);
  if (index === 0) {
    const expected = { decision: 'defer', supporting: later.matched, measurable: later.n, seriesCount: series.length, agentAbsent: absent };
    const checks = Object.fromEntries(Object.entries(expected).map(([field, value]) =>
      [field, typeof value === 'number' ? Boolean(fields[field]) && Number(fields[field]) === value : fields[field] === value]));
    return { checks, expected: `Defer. ${later.matched}/${later.n} supporting rounds across ${series.length} measurable series. ${absent} rounds without Cypher.` };
  }
  const evidence = later.evidence.filter(row => row.outcome === 'supporting');
  const matches = evidence.some(row => row.id === fields.series && row.number === Number(fields.round) && row.patch === fields.patch);
  return { checks: { supportingReference: matches }, expected: `Any supporting round from ${period}, with its matching series ID, round number and patch.` };
}

function showTask() {
  const task = tasks[index];
  form.reset();
  for (const id of ['decision-fields', 'round-fields']) {
    get(id).hidden = get(id).disabled = id !== task.fields;
  }
  get('task-title').textContent = task.title;
  get('task-instructions').textContent = task.prompt(study, period);
  get('answer-label').textContent = task.answerLabel;
  get('task-panel').hidden = false;
  const heading = get('task-title');
  heading.tabIndex = -1;
  heading.focus();
  started = performance.now();
}

function setStartLink() {
  if (mode.value === 'manual') {
    const url = new URL(location.href);
    url.hash = 'worksheet';
    start.href = url.href;
  } else {
    const workspace = staticPreview ? './index.html' : './';
    start.href = synthetic ? `${workspace}?dataset=synthetic` : workspace;
  }
}
if (location.hash === '#manual') mode.value = 'manual';
setStartLink();
mode.addEventListener('change', setStartLink);
start.addEventListener('click', () => {
  reviewMode = mode.value;
  get('start-panel').hidden = true;
  showTask();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const answer = get('answer').value.trim();
  if (!answer || started == null) return;
  const elapsedMs = Math.round(performance.now() - started);
  const fields = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  attempts.push({ task: tasks[index].title, answer, fields, elapsedMs, ...score(fields) });
  index++;
  if (index < tasks.length) {
    showTask();
    return;
  }
  started = null;
  get('task-panel').hidden = true;
  get('result-panel').hidden = false;
  get('result-list').replaceChildren(...attempts.map(attempt => {
    const values = Object.values(attempt.checks);
    return node('p', `${attempt.task} · ${(attempt.elapsedMs / 1000).toFixed(1)} s · ${values.filter(Boolean).length}/${values.length} fields correct. Expected evidence: ${attempt.expected}`);
  }));
  get('review-export').focus();
});

get('review-export').addEventListener('click', () => {
  const body = JSON.stringify({
    kind: 'coach-reviewer-session', version: 2, dataset, method: reviewMode, evidenceRevision: revision,
    case: { team: study.team, map: study.map, ability: study.ability, cell: study.cell }, tasks: attempts
  }, null, 2);
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `coach-reviewer-${synthetic ? 'synthetic-' : ''}${reviewMode}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function prepareReview(selectedCase, evidenceRevision) {
  study = selectedCase;
  revision = evidenceRevision;
  get('review-dataset').hidden = !synthetic;
  if (worksheet) showWorksheet();
  else {
    get('review-status').textContent = synthetic ? 'Synthetic evidence ready.' : 'Evidence ready.';
    start.hidden = false;
  }
}

if (synthetic) {
  prepareReview(example.study, example.revision);
} else {
  fetch('/workspace-data').then(response => {
    if (!response.ok) throw new Error('Review evidence unavailable');
    return response.json();
  }).then(packet => {
    const ghost = packet.cases.find(entry => entry.team === 'Ghost Gaming' && entry.map === 'haven' && !entry.previewDecision);
    if (!ghost?.after?.evidence?.length || ghost.decision !== 'DEFER_COVERAGE') throw new Error('Review evidence unavailable');
    prepareReview(ghost, packet.revision);
  }).catch(() => {
    const syntheticLink = node('a', 'Open the synthetic reviewer check');
    syntheticLink.href = '?dataset=synthetic';
    get('review-status').replaceChildren('The local Ghost Gaming audit is unavailable. ', syntheticLink);
  });
}
