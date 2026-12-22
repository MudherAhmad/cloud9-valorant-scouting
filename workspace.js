const boardKey = 'valorant-coach-board-v1';
let indexRows = [];
let currentCase = current;
let packetRevision;
let selectedCell = null;
let lastSpatialWindow;
let board;
try {
  const saved = JSON.parse(localStorage.getItem(boardKey) ?? '[]');
  board = Array.isArray(saved) ? saved : [];
} catch {
  board = [];
}

function cellCoordinates(value) {
  const result = /^(-?\d+)\s*,\s*(-?\d+)$/.exec(String(value).replaceAll('−', '-'));
  return result ? [Number(result[1]), Number(result[2])] : null;
}

const havenLayout = new Image();
let havenRequested = false;
let havenSelection;
const havenPixel = ([x, y], size) => [(y * 0.000075 + 1.09345) * size, (-x * 0.000075 + 0.642728) * size];
const havenSites = [
  ['A', [6309.3076, -9225.703]],
  ['B', [1884.706, -9231.335]],
  ['C', [-2378.1328, -9010.557]]
];

function showHavenMap(record, period) {
  const figure = $('haven-map');
  const cell = cellCoordinates(record.cell);
  const rounds = period?.evidence?.filter(row => row.casterPositions?.length) ?? [];
  figure.hidden = record.map !== 'haven' || record.synthetic || !cell || !rounds.length;
  havenSelection = figure.hidden ? null : { record, period };
  if (figure.hidden) return;
  if (!havenLayout.naturalWidth) {
    figure.hidden = true;
    if (!havenRequested) {
      havenRequested = true;
      havenLayout.addEventListener('load', () => {
        if (havenSelection) showHavenMap(havenSelection.record, havenSelection.period);
      }, { once: true });
      havenLayout.src = './haven-layout.png';
    }
    return;
  }
  const canvas = $('haven-map-plot');
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(havenLayout, 0, 0, size, size);
  const cm = record.meters * 100;
  const a = havenPixel([cell[0] * cm, cell[1] * cm], size);
  const b = havenPixel([(cell[0] + 1) * cm, (cell[1] + 1) * cm], size);
  const rectangle = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
  ctx.fillStyle = '#ffcc8044';
  ctx.fillRect(...rectangle);
  ctx.strokeStyle = '#ffcc80';
  ctx.lineWidth = 5;
  ctx.strokeRect(...rectangle);
  ctx.fillStyle = '#6effdbc9';
  for (const row of rounds) for (const position of row.casterPositions) {
    const [x, y] = havenPixel(position, size);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = 'bold 35px sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 7;
  for (const [site, position] of havenSites) {
    const [x, y] = havenPixel(position, size);
    ctx.strokeStyle = '#10191c';
    ctx.strokeText(site, x, y);
    ctx.fillStyle = '#fff';
    ctx.fillText(site, x, y);
  }
  const description = `Haven · ${rounds.length} rounds with caster positions. Amber outlines the locked cell. Mint points show caster positions at ability use.`;
  canvas.setAttribute('aria-label', description);
  $('haven-map-caption').textContent = `${description} Map artwork: Riot Games.`;
}

function spatialGrid(next, window) {
  showHavenMap(next, window);
  $('zone-period').textContent = periodLabel(next, $('period').value);
  $('grid-context').textContent = `Each cell is ${next.meters} × ${next.meters} m. Color shows the share of measured rounds on the same scale across periods. The outline marks the locked zone.`;
  const container = $('zone-grid');
  if (window === lastSpatialWindow && container.childElementCount) return;
  lastSpatialWindow = window;
  container.replaceChildren();
  $('zone-filter').disabled = true;
  selectedCell = null;
  const locked = cellCoordinates(next.cell);
  const cells = (window?.cells ?? []).map(row => ({ point: cellCoordinates(row.cell), count: row.rounds }))
    .filter(row => row.point && Number.isInteger(row.count) && row.count > 0);
  if (!locked || !cells.length) {
    $('zone-readout').textContent = next.synthetic ? 'The example uses simulated totals and has no spatial observations.'
      : 'Load a workspace audit to see the locations observed in this period.';
    return;
  }
  const allCells = Object.keys(periods).flatMap(key => {
    const data = next[key];
    return (data?.cells ?? []).map(row => ({
      point: cellCoordinates(row.cell),
      share: data.n > 0 ? row.rounds / data.n : 0
    })).filter(row => row.point && Number.isFinite(row.share));
  });
  const points = [locked, ...allCells.map(row => row.point)];
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  if (maxX - minX > 40 || maxY - minY > 40) {
    $('zone-readout').textContent = 'The grid exceeds the display range.';
    return;
  }
  const grid = make('div', null, 'spatial-grid');
  grid.style.setProperty('--columns', maxX - minX + 1);
  grid.style.setProperty('--rows', maxY - minY + 1);
  const items = new Map(cells.map(c => [String(c.point), c]));
  if (!items.has(String(locked))) items.set(String(locked), { point: locked, count: 0 });
  const peakShare = Math.max(...allCells.map(row => row.share), 0);
  const setReadout = (item, isLocked) => {
    selectedCell = String(item.point);
    $('zone-filter').disabled = !item.count || !window.evidence?.some(row => row.castCells?.includes(selectedCell));
    $('zone-readout').textContent = `${isLocked ? 'Locked zone' : 'Observed cell'} ${item.point.join(', ')} · ${item.count} of ${window.n} measured rounds · ${percent(window.n ? item.count / window.n : null)}`;
  };
  for (const [key, item] of items) {
    const isLocked = key === String(locked);
    const button = make('button', item.count || '–', isLocked ? 'grid-tile is-locked' : 'grid-tile');
    button.type = 'button';
    const [x, y] = item.point;
    button.style.gridColumn = x - minX + 1;
    button.style.gridRow = maxY - y + 1;
    button.style.setProperty('--density', String(peakShare && window.n ? item.count / window.n / peakShare : 0));
    button.setAttribute('aria-label', `${isLocked ? 'Locked zone' : 'Caster cell'} ${x}, ${y}: ${item.count} rounds`);
    button.addEventListener('click', () => setReadout(item, isLocked));
    grid.append(button);
  }
  container.append(grid);
  setReadout(items.get(String(locked)), true);
}

function coverageChart(next) {
  const cards = [];
  for (const key of Object.keys(periods)) {
    const label = periodLabel(next, key);
    const period = next[key];
    if (!period?.perSeries?.length) continue;
    const missing = period.perSeries.reduce((n, item) => n + (item.unknown ?? 0), 0);
    const absent = period.perSeries.reduce((n, item) => n + (item.outside ?? 0), 0);
    const total = period.n + missing + absent;
    const block = make('div');
    block.append(make('strong', label), make('p', `${period.n} measured · ${missing} missing · ${absent} agent absent`, 'caption'));
    if (period.unavailableSeries) block.append(make('p', `${period.unavailableSeries} series unavailable`, 'caption'));
    if (!total) {
      cards.push(block);
      continue;
    }
    const strip = make('div', null, 'coverage-strip');
    for (const [n, className] of [[period.n, 'measured'], [missing, 'missing'], [absent, 'absent']]) {
      const segment = make('span', null, className);
      segment.style.flexGrow = String(n);
      strip.append(segment);
    }
    strip.setAttribute('aria-hidden', 'true');
    block.append(strip);
    cards.push(block);
  }
  $('selection').replaceChildren(...cards);
  $('case-source').textContent = [next.scope ?? 'Historical case', !next.synthetic && packetRevision && `GRID ${packetRevision.slice(0, 7)}`].filter(Boolean).join(' · ');
  const robustness = [];
  for (const key of Object.keys(periods)) {
    const label = periodLabel(next, key);
    const data = next[key];
    if (!data) continue;
    const contributing = (data.perSeries ?? []).filter(row => row.n > 0);
    const comparison = contributing.flatMap(row => {
      const remainder = data.n - row.n;
      return remainder > 0 ? [{ id: row.id, rate: (data.matched - row.matched) / remainder }] : [];
    });
    const block = make('div');
    let detail = 'Issue: fewer than two measurable series.';
    if (comparison.length) {
      const sorted = comparison.sort((a, b) => a.rate - b.rate);
      detail = `Range ${percent(sorted[0].rate)}–${percent(sorted.at(-1).rate)}. Lowest without series ${sorted[0].id}; highest without ${sorted.at(-1).id}.`;
    } else if (!data.perSeries?.length) {
      detail = 'Series-level data can be loaded from a workspace audit.';
    }
    block.append(make('strong', label), make('p', detail, 'caption'));
    robustness.push(block);
  }
  $('robustness-results').replaceChildren(...robustness);
}

function showIndex() {
  const query = $('coverage-search').value.trim().toLowerCase();
  const matches = indexRows.filter(row => `${row.team} ${row.map}`.toLowerCase().includes(query));
  $('coverage-list').replaceChildren(...matches.slice(0, 30).map(row => {
    const tr = make('tr');
    tr.append(make('td', row.team), make('td', title(row.map)), make('td', row.series));
    const auditCell = make('td');
    const index = cases.findIndex(entry => entry.team === row.team && entry.map === row.map);
    if (index >= 0) {
      const button = make('button', 'Review');
      button.type = 'button';
      button.setAttribute('aria-label', `Review ${row.team} on ${row.map}`);
      button.addEventListener('click', () => {
        $('case-picker').value = String(index);
        render();
        $('scouting').scrollIntoView();
      });
      auditCell.append(button);
    } else {
      auditCell.textContent = '—';
    }
    tr.append(auditCell);
    return tr;
  }));
  $('coverage-status').textContent = !indexRows.length ? 'Load a workspace audit to browse indexed coverage.'
    : `${matches.length} matches. Showing ${Math.min(30, matches.length)}.`;
}

function loadWorkspace(packet) {
  if (packet.version !== 1 || typeof packet.revision !== 'string' || !Array.isArray(packet.coverage) ||
    !Array.isArray(packet.cases) || !packet.cases.every(c => c.before && c.after &&
      typeof c.team === 'string' && typeof c.map === 'string' && typeof c.ability === 'string' &&
      ['ADOPT_DRILL', 'ADJUST_DRILL', 'DEFER_COVERAGE', 'DEFER_EVIDENCE'].includes(c.decision))) {
    throw new Error('Unsupported workspace audit');
  }
  packetRevision = packet.revision;
  indexRows = packet.coverage;
  setCases(packet.cases, 'Ghost Gaming:haven');
  $('file-status').textContent = `${packet.cases.length} reviewed cases loaded.`;
  showIndex();
}

function saveBoard() {
  try {
    localStorage.setItem(boardKey, JSON.stringify(board));
    $('board-status').textContent = 'Practice board saved in this browser.';
  } catch {
    $('board-status').textContent = 'Browser storage is unavailable. Export the run sheet before closing.';
  }
}

function showBoard() {
  $('export-board').disabled = !board.length;
  const cards = board.map((item, index) => {
    const section = make('section', null, 'board-item');
    const header = make('div', null, 'panel-head');
    const status = make('select');
    status.setAttribute('aria-label', `Status for ${item.title}`);
    status.append(...['Queued', 'In review', 'Completed'].map(value => option(value, value)));
    status.value = item.status;
    status.addEventListener('change', () => { item.status = status.value; saveBoard(); });
    header.append(make('h3', item.title), status);
    const review = make('button', 'Return to scouting');
    review.type = 'button';
    review.addEventListener('click', () => {
      if (item.key === caseKey(practiceExample)) {
        openPracticeExample();
        if (item.coachTarget != null) {
          targets.set(practiceExample, item.coachTarget);
          renderCard();
        }
        $('case-picker').focus();
        return;
      }
      const position = cases.findIndex(entry => caseKey(entry) === item.key);
      if (position < 0) {
        $('board-status').textContent = 'Load the matching scouting audit to reopen this decision.';
        return;
      }
      $('case-picker').value = String(position);
      if (item.coachTarget != null) targets.set(cases[position], item.coachTarget);
      render();
      $('case-picker').focus();
    });
    const label = make('label', 'Coach notes and outcomes');
    const notes = make('textarea', item.notes);
    notes.id = `practice-notes-${index}`;
    label.htmlFor = notes.id;
    notes.addEventListener('input', () => { item.notes = notes.value; saveBoard(); });
    const planning = make('div', null, 'board-fields');
    for (const [field, caption, type] of [['owner', 'Coach or owner', 'text'], ['checkIn', 'Review date', 'date']]) {
      const wrapper = make('div');
      const fieldLabel = make('label', caption);
      const input = make('input');
      input.id = `practice-${field}-${index}`;
      input.type = type;
      input.value = item[field] ?? '';
      fieldLabel.htmlFor = input.id;
      input.addEventListener('change', () => { item[field] = input.value; saveBoard(); });
      wrapper.append(fieldLabel, input);
      planning.append(wrapper);
    }
    const summary = make('ul', null, 'board-summary caption');
    summary.append(...item.fields.map(field => make('li', field)));
    section.append(header, make('p', item.decision, 'board-decision'), summary, planning, label, notes, review);
    return section;
  });
  $('practice-list').replaceChildren(...cards);
  if (!cards.length) $('practice-list').append(make('p', 'Save a scouting decision to start the run sheet.', 'caption'));
}

function caseKey(entry) {
  const cell = cellCoordinates(entry.cell)?.join(',') ?? entry.cell;
  const identity = [entry.team, entry.map, entry.ability, cell];
  if (entry.previewDecision) identity.push(entry.caseId);
  return JSON.stringify(identity);
}

$('save-card').addEventListener('click', () => {
  const key = caseKey(currentCase);
  const previous = board.find(item => item.key === key);
  const terms = [...$('card').querySelectorAll('dt')];
  const fields = terms.map(term => {
    const value = term.nextElementSibling;
    const target = value.querySelector('input');
    return `${term.textContent}: ${target ? `${target.value}${value.textContent}` : value.textContent}`;
  });
  const item = { ...previous, key, title: `${currentCase.team} · ${title(currentCase.map)}`,
    coachTarget: $('coach-target')?.value,
    decision: $('decision-title').textContent, fields, status: previous?.status ?? 'Queued', notes: previous?.notes ?? '' };
  if (previous) board = board.map(record => record.key === key ? item : record);
  else board.push(item);
  saveBoard();
  showBoard();
  const selected = [...$('practice-list').querySelectorAll('textarea')][board.findIndex(record => record.key === key)];
  selected?.focus();
});

$('export-board').addEventListener('click', () => {
  const text = ['# Practice run sheet', ...board.map(item =>
    `## ${item.title}\n${item.decision} · ${item.status}\n\nOwner: ${item.owner || '—'} · Review date: ${item.checkIn || '—'}\n\n${item.fields.join('\n\n')}\n\nCoach notes: ${item.notes || '—'}`
  )].join('\n\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = make('a');
  link.href = url;
  link.download = 'practice-run-sheet.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.addEventListener('coach-evidence', e => {
  currentCase = e.detail.current;
  spatialGrid(currentCase, e.detail.window);
  coverageChart(currentCase);
});
document.addEventListener('coach-packet', e => {
  try { loadWorkspace(e.detail); }
  catch { $('file-status').textContent = 'This workspace audit could not be opened.'; }
});
$('coverage-search').addEventListener('input', showIndex);
$('zone-filter').addEventListener('click', () => {
  roundCellFilter = selectedCell;
  $('outcome').value = 'all';
  renderEvidence();
  $('evidence').open = true;
  $('round-status').scrollIntoView({ block: 'center' });
});
$('clear-cell').addEventListener('click', () => {
  roundCellFilter = null;
  renderEvidence();
});
showIndex();
showBoard();
renderEvidence();
if (syntheticOnly) {
  $('file-status').textContent = 'Synthetic example loaded. Open a local audit to inspect your own data.';
} else if (location.protocol === 'http:' || location.protocol === 'https:') {
  fetch('/workspace-data').then(response => response.ok ? response.json() : null)
    .then(packet => {
      if (packet) loadWorkspace(packet);
      else $('file-status').textContent = 'Summary case loaded. Open a local audit for full evidence.';
    }).catch(() => {
      $('file-status').textContent = 'The packaged case is available. Load a local audit for full evidence.';
    });
} else {
  $('file-status').textContent = 'Summary case loaded. Open a local audit for full evidence.';
}
