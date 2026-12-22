const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { readFile, mkdir, mkdtemp, writeFile } = require('node:fs/promises');
const { resolve, join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { performance } = require('node:perf_hooks');

const base = process.env.COACH_WORKSPACE_URL ?? 'http://127.0.0.1:4177/';
const chrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function eventually(check, reason) {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      if (!['ENOENT', 'EBUSY'].includes(error.code)) throw error;
    }
    await delay(100);
  }
  throw new Error(reason);
}

async function run() {
  const start = performance.now();
  let last = start;
  const timings = {};
  const mark = label => {
    const now = performance.now();
    timings[label] = Math.round(now - last);
    last = now;
  };
  const profile = await mkdtemp(resolve('.local/workspace-check-'));
  const browser = spawn(chrome, ['--headless', '--disable-gpu', '--disable-background-networking',
    '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
  let launchError;
  browser.on('error', error => { launchError = error; });
  try {
    const port = await eventually(async () => {
      if (launchError) throw launchError;
      return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0];
    }, 'Chrome debugging endpoint did not become available');
    const [tab] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, fail) => {
      ws.addEventListener('open', ok, { once: true });
      ws.addEventListener('error', fail, { once: true });
    });
    try {
      let nextId = 0;
      const rpc = (method, params = {}) => new Promise((ok, fail) => {
        const id = ++nextId;
        const listener = event => {
          const message = JSON.parse(event.data);
          if (message.id !== id) return;
          ws.removeEventListener('message', listener);
          if (message.error) fail(new Error(JSON.stringify(message.error)));
          else ok(message.result);
        };
        ws.addEventListener('message', listener);
        ws.send(JSON.stringify({ id, method, params }));
      });
      const evaluate = async expression => {
        const reply = await rpc('Runtime.evaluate', { expression, returnByValue: true });
        if (reply.exceptionDetails) throw new Error(JSON.stringify(reply.exceptionDetails));
        return reply.result.value;
      };
      const until = expression => eventually(() => evaluate(expression), expression);
      assert.equal((await fetch(new URL('.local/coach-workspace.json', base))).status, 404);
      await rpc('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });
      mark('chromeStartup');
      const browserVersion = (await rpc('Browser.getVersion')).product;
      await rpc('Page.navigate', { url: base });
      const loaded = "/^\\d+ reviewed cases loaded\\.$/.test(document.getElementById('file-status')?.textContent)";
      await until(loaded);
      assert.equal(await evaluate("document.querySelectorAll('#practice-list .board-item').length"), 0);
      mark('firstPageReady');
      assert.match(await evaluate("document.querySelector('#case-meta').textContent"), /Ghost Gaming/);
      assert.equal(await evaluate("document.querySelector('#decision-title').textContent"), 'Defer the drill');
      assert.match(await evaluate("document.querySelector('#card').textContent"), /7 of 19 measurable rounds.*1 of 3 reviewed series.*25 defensive rounds without Cypher/);
      assert.equal(await evaluate("Boolean(document.querySelector('.decision #supporting-round:not([hidden])'))"), true);
      assert.match(await evaluate("document.querySelector('#zone-readout').textContent"), /7 of 19/);
      if ((await fetch(new URL('haven-layout.png', base))).ok) {
        await until("document.getElementById('haven-map')?.hidden === false");
        assert.match(await evaluate("document.querySelector('#haven-map-plot').getAttribute('aria-label')"), /19 rounds with caster positions/);
      }
      const lockedTile = "document.querySelector('#zone-grid .is-locked')";
      const lockedCoordinates = await evaluate(`[${lockedTile}.style.gridRow, ${lockedTile}.style.gridColumn]`);
      const recentDensity = await evaluate(`Number(${lockedTile}.style.getPropertyValue('--density'))`);
      assert.match(await evaluate("document.querySelector('#selection').textContent"), /25 agent absent/);
      assert.match(await evaluate("document.querySelector('#robustness-results').textContent"), /fewer than two measurable series/);
      assert.equal(await evaluate("document.querySelectorAll('#rounds details').length"), 19);
      assert.deepEqual(await evaluate("[...document.querySelectorAll('#cast-breakdown-rows tr')].map(row => [...row.cells].map(cell => cell.textContent))"), [
        ['Discovery', '60/64', '38/60', '22', '4'],
        ['Exploration', '44/46', '10/44', '34', '2'],
        ['Reserved validation', '19/19', '7/19', '12', '0']
      ]);
      await evaluate("document.querySelector('#cast-breakdown-rows tr:first-child td:last-child button').click()");
      assert.equal(await evaluate("document.querySelector('#period').value"), 'before');
      assert.equal(await evaluate("document.querySelector('#outcome').value"), 'no-cast');
      assert.equal(await evaluate("document.querySelectorAll('#rounds details').length"), 4);
      assert.match(await evaluate("document.querySelector('#rounds summary').textContent"), /No qualifying buy-phase cast/);
      await evaluate("document.querySelector('#cast-breakdown-rows tr:last-child td:nth-child(4) button').click()");
      assert.equal(await evaluate("document.querySelector('#period').value"), 'after');
      assert.equal(await evaluate("document.querySelector('#outcome').value"), 'other-cell');
      assert.equal(await evaluate("document.querySelectorAll('#rounds details').length"), 12);
      assert.match(await evaluate("document.querySelector('#rounds summary').textContent"), /Cast only in other cells/);
      assert.match(await evaluate("document.querySelector('#definition').textContent"), /where the player stood at the cast/);
      await evaluate("document.querySelector('#supporting-round').click()");
      assert.equal(await evaluate("document.querySelector('#outcome').value"), 'supporting');
      assert.match(await evaluate("document.activeElement?.textContent"), /2934570.*Supporting/);
      const { casterPositionEvidence, cases } = await (await fetch(new URL('workspace-data', base))).json();
      if (casterPositionEvidence === 'grid-ability-supplement') {
        assert.match(await evaluate("document.querySelector('#rounds details[open]').textContent"), /Player position when the ability was cast \(interpolated\)/);
        assert.match(await evaluate("document.querySelector('#rounds details[open] .cast-positions').textContent"), /Caster X .*cell \(-1,-10\).*locked cell/);
      }
      await evaluate("document.querySelector('#compare-rounds').click()");
      const compared = await evaluate("[...document.querySelectorAll('#comparison-rounds article')].map(round => [round.querySelector('h3').textContent, round.querySelector('p').textContent])");
      assert.deepEqual(compared, [
        ['Cast from the tracked cell', '2934570 · Round 14'],
        ['Cast from another location', '2934570 · Round 13']
      ]);
      assert.equal(await evaluate('document.activeElement.id'), 'comparison-title');
      await evaluate("{const select=document.querySelector('#outcome');select.value='all';select.dispatchEvent(new Event('change'));}");
      await evaluate("document.querySelector('#zone-filter').click()");
      assert.equal(await evaluate("document.querySelectorAll('#rounds details').length"), 7);
      await evaluate("document.querySelector('#rounds summary').click()");
      assert.match(await evaluate("document.querySelector('#rounds details[open]').textContent"), /Patch 12.09/);
      await evaluate("document.querySelector('#clear-cell').click()");
      assert.equal(await evaluate("document.querySelectorAll('#rounds details').length"), 19);
      mark('verifyDecisionAndRound');
      await evaluate("{const p=document.querySelector('#period');p.value='before';p.dispatchEvent(new Event('change'));}");
      assert.match(await evaluate("document.querySelector('#zone-readout').textContent"), /38 of 64/);
      assert.deepEqual(await evaluate(`[${lockedTile}.style.gridRow, ${lockedTile}.style.gridColumn]`), lockedCoordinates);
      const discoveryDensity = await evaluate(`Number(${lockedTile}.style.getPropertyValue('--density'))`);
      assert.ok(Math.abs((discoveryDensity / recentDensity) - (38 / 64) / (7 / 19)) < 0.000001);
      for (const [team, expectedCount, threshold] of [['SK Nebula', '14 of 36', '55%'], ['Sentinels', '5 of 16', '40%']]) {
        await evaluate(`{const picker=document.querySelector('#case-picker'); picker.value=[...picker.options].find(o=>o.textContent.startsWith(${JSON.stringify(team)})).value; picker.dispatchEvent(new Event('change'));}`);
        assert.ok((await evaluate("document.querySelector('#zone-readout').textContent")).includes(expectedCount));
        assert.ok((await evaluate("document.querySelector('#rate-caption').textContent")).includes(threshold));
      }
      const selfScoutIndex = cases.findIndex(entry => entry.selfScout && entry.before.n > 0 && entry.after.n > 0);
      if (selfScoutIndex !== -1) {
        await evaluate(`{const picker=document.querySelector('#case-picker'); picker.value='${selfScoutIndex}'; picker.dispatchEvent(new Event('change'));}`);
        assert.match(await evaluate("document.querySelector('#case-picker').selectedOptions[0].textContent"), /Cloud9.*Self-scout/);
        assert.match(await evaluate("document.querySelector('#case-source').textContent"), /Cloud9 self-scout.*historical exploration/);
        assert.match(await evaluate("document.querySelector('#decision-title').textContent"), /Keep reviewing|Defer the drill/);
        assert.match(await evaluate("document.querySelector('#cast-breakdown-rows').textContent"), /Later exploration/);
      }
      await evaluate("{const p=document.querySelector('#case-picker');p.value='0';p.dispatchEvent(new Event('change'));}");
      await evaluate("const s=document.querySelector('#coverage-search');s.value='sentinels lotus';s.dispatchEvent(new Event('input'));");
      assert.match(await evaluate("document.querySelector('#coverage-list').textContent"), /SentinelsLotus14/);
      await evaluate("document.querySelector('#coverage-list button').click()");
      assert.match(await evaluate("document.querySelector('#case-meta').textContent"), /Sentinels/);
      await evaluate("{const p=document.querySelector('#case-picker');p.value='0';p.dispatchEvent(new Event('change'));}");
      mark('compareCasesAndSearch');
      await evaluate(`{
        document.querySelector('#save-card').click();
        if (document.activeElement?.id !== 'practice-notes-0') throw Error('Practice board focus did not move to the saved card');
        const note=document.querySelector('#practice-list textarea');
        note.value='Check additional Cypher series.';
        note.dispatchEvent(new Event('input'));
        const owner=document.querySelector('#practice-owner-0');
        owner.value='Analyst';
        owner.dispatchEvent(new Event('change'));
        const checkIn=document.querySelector('#practice-checkIn-0');
        checkIn.value='2026-12-01';
        checkIn.dispatchEvent(new Event('change'));
        const status=document.querySelector('#practice-list select');
        status.value='In review';
        status.dispatchEvent(new Event('change'));
        document.querySelector('#save-card').click();
      }`);
      mark('saveFollowUp');
      await rpc('Page.reload');
      await until("document.querySelector('#practice-list textarea')?.value === 'Check additional Cypher series.'");
      assert.equal(await evaluate("document.querySelector('#practice-list select').value"), 'In review');
      assert.equal(await evaluate("document.querySelector('#practice-owner-0').value"), 'Analyst');
      assert.equal(await evaluate("document.querySelector('#practice-checkIn-0').value"), '2026-12-01');
      assert.equal(await evaluate("document.querySelectorAll('#practice-list .board-item').length"), 1);
      await until(loaded);
      await evaluate("document.querySelector('#practice-list button').click()");
      assert.equal(await evaluate("document.activeElement.id"), 'case-picker');
      mark('reloadAndReopen');
      await rpc('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
      await evaluate("document.querySelector('#export-board').click()");
      const runSheet = await eventually(() => readFile(join(profile, 'practice-run-sheet.md'), 'utf8'), 'Run sheet did not download');
      assert.match(runSheet, /Ghost Gaming.*Haven/);
      assert.match(runSheet, /Analyst/);
      assert.match(runSheet, /2026-12-01/);
      assert.match(runSheet, /Check additional Cypher series/);
      assert.match(runSheet, /Quick check: 2934570 · Round 14/);
      assert.match(runSheet, /Reopen when:.*three eligible series/);
      mark('exportRunSheet');
      const hasExploration = await evaluate("[...document.querySelector('#case-picker').options].some(o=>o.textContent.endsWith(' · Exploration'))");
      if (hasExploration) {
        await evaluate("{const p=document.querySelector('#case-picker');p.value=[...p.options].find(o=>o.textContent.endsWith(' · Exploration')).value;p.dispatchEvent(new Event('change'));}");
        assert.match(await evaluate("document.querySelector('#chart').textContent"), /Later exploration/);
        assert.match(await evaluate("document.querySelector('#card').textContent"), /too few measurable rounds/);
        await evaluate("document.querySelector('#practice-list button').click()");
      }
      if (process.env.COACH_CAPTURE_PREVIEW !== '0') {
        const screenshot = await rpc('Page.captureScreenshot', { format: 'png' });
        await writeFile('.local/coach-workspace-preview.png', Buffer.from(screenshot.data, 'base64'));
      }
      mark('additionalExplorationChecks');
      await rpc('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await evaluate("document.querySelector('#compare-rounds').click()");
      const mobileCards = await evaluate("[...document.querySelectorAll('#comparison-rounds article')].map(card => card.getBoundingClientRect().top)");
      assert.ok(mobileCards[1] > mobileCards[0], 'Round comparison cards should stack on mobile');
      const mobile = await evaluate("({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})");
      assert.ok(mobile.scroll <= mobile.width, `Page overflow: ${mobile.scroll}px for a ${mobile.width}px viewport`);
      await evaluate(`{
        const fixture = structuredClone(currentCase);
        fixture.team = 'Unavailable series fixture';
        fixture.after.perSeries.push({id:'missing-series', unavailable:'GRID series or ability supplement could not be read'});
        fixture.after.unavailableSeries = 1;
        fixture.after.coverageAssessment = {accepted:false, reason:'unavailable-series'};
        document.dispatchEvent(new CustomEvent('coach-packet', {detail:{
          version:1, revision:'test', cases:[currentCase, fixture], coverage:[]
        }}));
        const picker = document.querySelector('#case-picker');
        picker.value = '1';
        picker.dispatchEvent(new Event('change'));
      }`);
      assert.match(await evaluate("document.querySelector('#card').textContent"), /scheduled series could not be read/);
      assert.match(await evaluate("document.querySelector('#selection').textContent"), /1 series unavailable/);
      assert.match(await evaluate("document.querySelector('#series').textContent"), /missing-series————GRID series/);
      mark('mobileAndMissingFeed');
      await evaluate(`{
        const query = document.querySelector('#evidence-query');
        query.value = 'كم جولة كان سايفر غائب';
        document.querySelector('#evidence-search').requestSubmit();
      }`);
      assert.equal(await evaluate("document.querySelector('#finder-result a').hash"), '#selection-title');
      mark('findEvidence');
      await evaluate("document.querySelector('#try-practice-example').click()");
      assert.match(await evaluate("document.querySelector('.decision .eyebrow').textContent"), /Synthetic/);
      assert.ok(await evaluate("document.querySelector('#cast-breakdown').hidden"));
      assert.equal(await evaluate("document.querySelector('#decision-title').textContent"), 'Adopt the drill');
      await evaluate(`{
        const target = document.querySelector('#coach-target');
        target.value = '8';
        target.dispatchEvent(new Event('change'));
        document.querySelector('#save-card').click();
      }`);
      assert.match(await evaluate("document.querySelector('#practice-list').textContent"), /Synthetic practice example/);
      assert.match(await evaluate("document.querySelector('#practice-list').textContent"), /Coach Target: 8/);
      assert.doesNotMatch(await evaluate("document.querySelector('#case-source').textContent"), /GRID/);
      await rpc('Page.reload');
      await until(loaded);
      await evaluate("[...document.querySelectorAll('#practice-list .board-item')].find(card => card.textContent.includes('Synthetic practice example')).querySelector('button').click()");
      assert.equal(await evaluate("document.querySelector('#coach-target').value"), '8');
      assert.match(await evaluate("document.querySelector('#decision-context').textContent"), /Synthetic practice example/);
      await rpc('Emulation.setEmulatedMedia', { media: 'print' });
      await evaluate("document.body.classList.add('print-card')");
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.decision').parentElement).display"), 'block');
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#practice')).display"), 'none');
      const { data: pdf } = await rpc('Page.printToPDF', { printBackground: true });
      assert.equal(Buffer.from(pdf, 'base64').subarray(0, 5).toString(), '%PDF-');
      await evaluate("document.body.classList.remove('print-card')");
      await rpc('Emulation.setEmulatedMedia', { media: 'screen' });
      mark('verifyPracticeExample');
      const reference = cases.find(entry => entry.team === 'Ghost Gaming').after.evidence.find(row => row.outcome === 'supporting');
      const reviewerPage = new URL('reviewer-check', base);
      const historicalReview = { page: reviewerPage, workspace: base, dataset: 'historical', reference,
        counts: { supporting: 7, measurable: 19, seriesCount: 1, agentAbsent: 25 }, downloadDir: profile };
      async function finishReview(review, method, submittedPatch = review.reference.patch) {
        await rpc('Page.navigate', { url: review.page.href });
        await until("document.readyState === 'complete' && document.getElementById('start-task')?.hidden === false");
        const evidenceLink = await evaluate(`(() => {
          const mode = document.querySelector('#review-mode');
          mode.value = ${JSON.stringify(method)};
          mode.dispatchEvent(new Event('change'));
          const start = document.querySelector('#start-task');
          start.addEventListener('click', event => event.preventDefault(), { once: true });
          start.click();
          return start.href;
        })()`);
        assert.equal(evidenceLink, method === 'manual' ? new URL('#worksheet', review.page).href : review.workspace);
        assert.equal(await evaluate("document.querySelector('#review-dataset').hidden"), review.dataset === 'historical');
        assert.match(await evaluate("document.querySelector('#task-title').textContent"), /Choose a practice decision/);
        assert.ok(await evaluate("document.querySelector('#result-panel').hidden"));
        for (const values of [
          { decision: 'defer', ...review.counts },
          { series: review.reference.id, round: review.reference.number, patch: submittedPatch }
        ]) {
          await evaluate(`{
            const form = document.querySelector('#task-form');
            for (const [key, value] of Object.entries(${JSON.stringify(values)})) form.elements.namedItem(key).value = value;
            document.querySelector('#answer').value = 'Check another series before assigning the drill.';
            form.requestSubmit();
          }`);
        }
        assert.equal(await evaluate("document.querySelector('#result-panel').hidden"), false);
        assert.equal(await evaluate("document.querySelector('#result-list').children.length"), 2);
        await evaluate("document.querySelector('#review-export').click()");
        const prefix = review.dataset === 'synthetic' ? 'synthetic-' : '';
        const reviewer = JSON.parse(await eventually(() => readFile(join(review.downloadDir, `coach-reviewer-${prefix}${method}.json`), 'utf8'),
          'Reviewer session did not download'));
        assert.equal(reviewer.kind, 'coach-reviewer-session');
        assert.equal(reviewer.version, 2);
        assert.equal(reviewer.dataset, review.dataset);
        if (review.dataset === 'synthetic') assert.equal(reviewer.evidenceRevision, 'synthetic-review-v1');
        assert.equal(reviewer.method, method);
        assert.equal(reviewer.tasks.length, 2);
        assert.ok(reviewer.tasks.every(row => row.answer && Number.isInteger(row.elapsedMs) && row.elapsedMs >= 0));
        assert.ok(Object.values(reviewer.tasks[0].checks).every(Boolean));
        assert.equal(reviewer.tasks[1].checks.supportingReference, submittedPatch === review.reference.patch);
        return evidenceLink;
      }
      await finishReview(historicalReview, 'workspace');
      await rpc('Page.navigate', { url: base });
      await until(loaded);
      await rpc('Page.navigate', { url: new URL('reviewer-check#worksheet', base).href });
      await until("document.querySelector('#manual-tables tbody')?.rows.length > 0");
      assert.equal(await evaluate("document.querySelectorAll('#manual-tables table').length"), 4);
      assert.match(await evaluate("document.querySelector('#manual-tables').textContent"), /2934570/);
      assert.doesNotMatch(await evaluate("document.querySelector('#manual-tables').textContent"), /Defer the drill/);
      await rpc('Page.navigate', { url: base });
      await until(loaded);
      await finishReview(historicalReview, 'manual', 'invalid patch');

      const privateRequests = [];
      ws.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (message.method === 'Network.requestWillBeSent' && /(?:workspace-data|historical-bootstrap\.js)$/.test(message.params.request.url)) {
          privateRequests.push(message.params.request.url);
        }
      });
      await rpc('Network.enable');
      const syntheticReview = { page: new URL('reviewer-check?dataset=synthetic', base),
        workspace: new URL('?dataset=synthetic', base).href, dataset: 'synthetic',
        reference: { id: 'Sample B-1', number: 1, patch: 'sample' },
        counts: { supporting: 2, measurable: 8, seriesCount: 1, agentAbsent: 17 }, downloadDir: profile };
      async function checkSyntheticReview(review) {
        const app = await finishReview(review, 'workspace');
        await rpc('Page.navigate', { url: app });
        await until("document.querySelector('#file-status')?.textContent.includes('Synthetic example loaded')");
        assert.match(await evaluate("document.querySelector('#card').textContent"), /2 of 8 measurable rounds.*1 of 3 reviewed series/);
        assert.match(await evaluate("document.querySelector('#card').textContent"), /17 defensive rounds without Cypher/);
        const actionAndCondition = await evaluate("Array.from(document.querySelectorAll('#card dt')).filter(dt => ['Today’s action', 'Reopen when'].includes(dt.textContent)).map(dt => dt.nextElementSibling.textContent).join(' ')");
        assert.match(actionAndCondition, /Defer the drill.*three series/);
        await evaluate("document.querySelector('#compare-rounds').click()");
        assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#comparison-rounds article > p:first-of-type')).map(p => p.textContent)"),
          ['Sample B-1 · Round 1', 'Sample B-1 · Round 3']);
        const manual = await finishReview(review, 'manual');
        // The participant opens evidence in a new tab, so load the whole document for this hash URL.
        await rpc('Page.navigate', { url: 'about:blank' });
        await rpc('Page.navigate', { url: manual });
        await until("document.querySelector('#manual-tables tbody')?.rows.length > 0");
        assert.match(await evaluate("document.querySelector('#manual-summary').textContent"), /14\/24.*2\/8.*1 contributing series/);
        assert.equal(await evaluate("document.querySelector('#manual-recommendation').textContent"), `Recommendation: ${actionAndCondition}`);
        assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#manual-tables table:last-child tbody tr')).slice(0, 3).map(row => Array.from(row.cells).slice(0, 2).map(cell => cell.textContent))"),
          [['Sample B-1', '1'], ['Sample B-1', '2'], ['Sample B-1', '3']]);
      }
      await checkSyntheticReview(syntheticReview);
      assert.equal(privateRequests.some(url => url.endsWith('/workspace-data')), false);
      if (process.env.COACH_STATIC_PREVIEW_URL) {
        privateRequests.length = 0;
        const staticRoot = new URL(process.env.COACH_STATIC_PREVIEW_URL);
        const downloadDir = join(profile, 'static');
        await mkdir(downloadDir);
        await rpc('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
        await checkSyntheticReview({ ...syntheticReview, page: new URL('reviewer-check.html', staticRoot),
          workspace: new URL('index.html?dataset=synthetic', staticRoot).href, downloadDir });
        assert.deepEqual(privateRequests, []);
      }
      mark('reviewerTaskForm');
      console.log('COACH_TIMINGS ' + JSON.stringify({ browserVersion, timings, elapsedMs: Math.round(performance.now() - start) }));
    } finally { ws.close(); }
  } finally { browser.kill(); }
}

run().then(() => console.log('Chrome passed real-case chart, evidence, coverage search, board, export and mobile layout.'))
  .catch(error => { console.error(error); process.exitCode = 1; });
