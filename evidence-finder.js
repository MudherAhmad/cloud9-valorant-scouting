const evidenceViews = {
  decision: ['Coach decision', 'decision-title'],
  coverage: ['Agent selection and data coverage', 'selection-title'],
  rounds: ['Round evidence', 'evidence'],
  trend: ['Habit frequency by period', 'signal-title'],
  robustness: ['Series sensitivity', 'robustness']
};
const finder = document.getElementById('evidence-search');
const result = document.getElementById('finder-result');
let resultCase;

function openEvidence(intent) {
  const [name, id] = evidenceViews[intent];
  const section = document.getElementById(id);
  if (section instanceof HTMLDetailsElement) section.open = true;
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'center' });
  result.replaceChildren();
  const link = document.createElement('a');
  link.textContent = name;
  link.href = `#${id}`;
  result.append(document.createTextNode('Evidence view: '), link);
}

finder.addEventListener('submit', event => {
  event.preventDefault();
  resultCase = current;
  const match = globalThis.scoutingEvidenceModel.classify(document.getElementById('evidence-query').value);
  if (match) openEvidence(match.intent);
  else result.textContent = 'No reliable match. Try a question about coverage, rounds, change over time, series sensitivity or the drill decision.';
});

document.addEventListener('coach-evidence', event => {
  if (resultCase && resultCase !== event.detail.current) {
    result.replaceChildren();
    resultCase = null;
  }
});
