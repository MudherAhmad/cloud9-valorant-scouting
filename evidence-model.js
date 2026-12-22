(function (root) {
  const examples = {
    decision: [
      'should we train this setup', 'do we adopt the drill', 'why did the coach defer practice',
      'what is the next practice step', 'is this setup worth rehearsing', 'should we adjust the exercise',
      'شلون نقرر التمرين', 'ليش نأجل التدريب', 'هل نعتمد التمرين', 'شنو خطة التدريب',
      'deberíamos entrenar esta jugada', 'por qué aplazar el entrenamiento', 'vale la pena practicar esta jugada',
      'devemos treinar esta jogada', 'por que adiar o treino', 'vale a pena praticar'
    ],
    coverage: [
      'how many rounds had no agent', 'where is missing telemetry', 'was cypher absent',
      'data coverage and sample size', 'which series could not be read', 'agent selection and missing rounds',
      'شكد جولة بدون سايفر', 'نقص البيانات والتغطية', 'وين غاب الوكيل', 'كم سلسلة ناقصة',
      'cuántas rondas sin agente', 'faltan datos de cobertura', 'ausencia del agente',
      'quantas rodadas sem agente', 'cobertura dos dados faltando', 'ausência do agente'
    ],
    rounds: [
      'show supporting round evidence', 'open contradicting round references', 'which rounds match the locked cell',
      'find examples of the setup by round', 'show me the round identifiers', 'open a cited round and patch',
      'اريد أفتح الجولات المؤيدة', 'وين الجولات المخالفة', 'دلني على دليل الجولة', 'رقم الجولة والسلسلة',
      'mostrar rondas que apoyan', 'abrir referencia de ronda', 'ver las rondas contradictorias',
      'mostrar rodadas que sustentam', 'abra a referência da rodada', 'ver rodadas contraditórias'
    ],
    trend: [
      'compare discovery and reserved validation', 'did the habit change over time', 'trend across time windows',
      'how did the frequency change', 'earlier versus later rate', 'compare exploration with holdout',
      'قارن الاكتشاف والتحقق', 'هل تغيرت العادة مع الوقت', 'فرق النسب بين الفترات', 'شكد تراجع التكرار',
      'comparar descubrimiento y validación', 'cambió el hábito con el tiempo', 'tendencia entre períodos',
      'comparar descoberta e validação', 'mudou a tendência com o tempo', 'frequência entre períodos'
    ],
    robustness: [
      'what if we remove one series', 'is one match driving the result', 'leave one series out',
      'sensitivity when excluding a match', 'does the result depend on one series', 'how robust is the conclusion',
      'شنو يصير اذا حذفنا سلسلة', 'هل النتيجة تعتمد على سلسلة واحدة', 'اختبار الحساسية بحذف مباراة', 'تأثير استبعاد سلسلة',
      'qué pasa si quitamos una serie', 'sensibilidad sin una partida', 'depende de una serie el resultado',
      'e se removermos uma série', 'sensibilidade sem uma partida', 'resultado depende de uma série'
    ]
  };
  const stop = new Set('a an and do does did we the this is it can you me to in was if what how with of for de o a e el la las los nos los en una un um uma dos as os me se هل من في على الى إلى ما و'.split(' '));
  const tokens = input => String(input).normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .match(/\p{L}{2,}/gu)?.filter(word => !stop.has(word)) ?? [];

  function features(input) {
    const words = tokens(input);
    const result = new Map();
    for (const word of words) {
      result.set(`w:${word}`, 2);
      const bounded = `^${word}$`;
      for (let i = 0; i + 3 <= bounded.length; i++) result.set(`g:${bounded.slice(i, i + 3)}`, 0.6);
    }
    return result;
  }

  function train(corpus) {
    const documents = Object.entries(corpus).flatMap(([intent, questions]) =>
      questions.map(question => ({ intent, weights: features(question) })));
    const frequency = new Map();
    for (const { weights } of documents) for (const key of weights.keys()) frequency.set(key, (frequency.get(key) ?? 0) + 1);
    const vector = values => {
      const weights = new Map();
      for (const [key, tf] of values) {
        const idf = Math.log((documents.length + 1) / ((frequency.get(key) ?? 0) + 1)) + 1;
        weights.set(key, tf * idf);
      }
      return { weights, norm: Math.hypot(...weights.values()) };
    };
    const library = documents.map(({ intent, weights }) => ({ intent, ...vector(weights) }));
    return question => {
      const query = vector(features(question));
      if (!query.norm) return null;
      const byIntent = new Map();
      for (const item of library) {
        let dot = 0;
        for (const [key, weight] of query.weights) dot += weight * (item.weights.get(key) ?? 0);
        const score = dot / (query.norm * item.norm);
        byIntent.set(item.intent, Math.max(score, byIntent.get(item.intent) ?? 0));
      }
      const [best, second] = [...byIntent].sort((a, b) => b[1] - a[1]);
      if (best[1] < 0.26 || best[1] - (second?.[1] ?? 0) < 0.06) return null;
      return { intent: best[0], similarity: best[1] };
    };
  }

  const api = Object.freeze({ classify: train(examples), trainingExamples: Object.values(examples).flat().length });
  if (typeof module !== 'undefined') module.exports = api;
  else root.scoutingEvidenceModel = api;
})(globalThis);
