import assert from 'node:assert/strict';
import type { CandidatePoolItem, StatsSummary } from '../src/types';
import {
  validateAndDiversifySelection,
  validateBatchInvariants,
  countCommonNumbers,
  countNumbersAbove31,
  hasTrivialLinearSequence,
  isValidSixNumbersAscending,
} from '../shared/selectionValidator';
import {
  DEFAULT_WEIGHTS,
  selectLocalBestFromPool,
  computeAntiCalendarDiversityBonus,
  generateFilteredBetsWithLogs,
  calculateStats,
  getRecommendedPlayDayInfo,
  parseJsonRows,
  parseJsonRowsWithDiagnostics,
  parseDrawsInput,
} from '../src/utils/megasena';

function makePool(): CandidatePoolItem[] {
  return [
    { index: 0, dezenas: [1, 2, 3, 4, 10, 20], soma: 40, parImpar: '4P / 2I', score: 95 },
    { index: 1, dezenas: [1, 2, 3, 4, 30, 40], soma: 80, parImpar: '4P / 2I', score: 94 }, // 4 numbers in common with #0
    { index: 2, dezenas: [1, 2, 3, 25, 35, 45], soma: 111, parImpar: '1P / 5I', score: 93 }, // 3 numbers in common with #0
    { index: 3, dezenas: [5, 14, 23, 34, 46, 58], soma: 180, parImpar: '3P / 3I', score: 91 },
    { index: 4, dezenas: [6, 17, 28, 39, 49, 59], soma: 198, parImpar: '2P / 4I', score: 89 },
    { index: 5, dezenas: [7, 18, 29, 41, 52, 60], soma: 207, parImpar: '3P / 3I', score: 87 },
    { index: 6, dezenas: [8, 19, 31, 42, 53, 57], soma: 210, parImpar: '2P / 4I', score: 85 },
    { index: 7, dezenas: [9, 15, 22, 36, 44, 55], soma: 181, parImpar: '3P / 3I', score: 83 },
  ];
}

// 1. Out-of-range, duplicate indices, invalid numbers, and historical match
{
  const pool = makePool();
  // Inject a candidate with invalid unsorted numbers and a historical collision
  const pollutedPool: CandidatePoolItem[] = [
    ...pool,
    { index: 8, dezenas: [12, 5, 22, 33, 44, 55], soma: 171, parImpar: '3P / 3I', score: 99 }, // unsorted
    { index: 9, dezenas: [11, 22, 33, 44, 55, 56], soma: 221, parImpar: '2P / 4I', score: 98 }, // in history
  ];

  const historicalSet = new Set<string>(['11,22,33,44,55,56']);

  const res = validateAndDiversifySelection({
    rawCandidateIndices: [-1, 99, 1.5, 'bad', 3, 3, 8, 9, 4],
    pool25: pollutedPool,
    quantity: 3,
    historicalDrawsSet: historicalSet,
  });

  assert.equal(res.selectedIndices.length, 3, 'Deve retornar exatamente 3 jogos');
  assert.equal(res.acceptedFromAI, 2, 'Indices validos da IA devem ser 3 e 4');
  assert.equal(res.autoCompletedCount, 1, 'Deve auto-completar 1 jogo faltante do pool');
  assert.ok(res.rejectedFromAI.invalidOrOutOfRange >= 4);
  assert.equal(res.rejectedFromAI.duplicateIndex, 1);
  assert.equal(res.rejectedFromAI.invalidNumbersOrHistorical, 2);
  assert.ok(!res.selectedIndices.includes(8), 'Nao pode aceitar candidato fora de ordem');
  assert.ok(!res.selectedIndices.includes(9), 'Nao pode aceitar combinacao ja sorteada');
  assert.equal(res.usedFallbackOrAdjustment, true);
}

// 2. Batch diversity lock: reject 3 or 4 shared numbers between AI suggestions
{
  const pool = makePool();
  const res = validateAndDiversifySelection({
    rawCandidateIndices: [0, 1, 2, 3], // #1 shares 4 numbers with #0; #2 shares 3 numbers with #0
    pool25: pool,
    quantity: 4,
    historicalDrawsSet: new Set<string>(),
    maxCommonNumbers: 2,
  });

  assert.equal(res.selectedIndices.length, 4, 'Deve completar exatamente 4 jogos');
  assert.equal(res.rejectedFromAI.exceededOverlapLimit, 2, 'Deve descartar #1 (4 comuns) e #2 (3 comuns)');
  assert.ok(!res.selectedIndices.includes(1));
  assert.ok(!res.selectedIndices.includes(2));

  // Verify every pair shares at most 2 numbers
  for (let i = 0; i < res.selectedCandidates.length; i++) {
    assert.ok(isValidSixNumbersAscending(res.selectedCandidates[i].dezenas));
    for (let j = i + 1; j < res.selectedCandidates.length; j++) {
      const common = countCommonNumbers(
        res.selectedCandidates[i].dezenas,
        res.selectedCandidates[j].dezenas
      );
      assert.ok(common <= 2, `Jogos ${i} e ${j} compartilharam ${common} dezenas (> 2)`);
    }
  }
}

// 3. Empty / malformed / timeout fallback via selectLocalBestFromPool
{
  const pool = makePool();
  const fakeStats: StatsSummary = {
    totalConcursos: 100,
    mediaSoma: 185,
    medianaSoma: 184,
    minSoma: 100,
    maxSoma: 260,
    mediaSoma20: 187,
    p15Soma: 145,
    p85Soma: 225,
    frequencias: {},
    freq20: {},
    freq50: {},
    atrasos: {},
    parImparDominante: '3P / 3I',
    parImparRecente20: '3P / 3I',
    parImparDistribuicao: { '3P / 3I': 40, '4P / 2I': 25, '2P / 4I': 25, Outros: 10 },
    ultimoConcurso: null,
    primeiroConcurso: null,
    auditoriaHistorica: {
      maxSobreposicaoConsecutiva: 1,
      sorteiosCom4MaisAcimaDe31: 10,
      faixaSomaP15P85: { p15: 145, p85: 225 },
      probabilidadesOficiais: {
        sena: '1 em 50.063.860',
        quina: '1 em 154.518',
        quadra: '1 em 2.332',
      },
      avisoViesSelecao: 'Descritivo',
    },
  };

  const emptyAI = validateAndDiversifySelection({
    rawCandidateIndices: null,
    pool25: pool,
    quantity: 4,
    historicalDrawsSet: new Set<string>(),
  });
  assert.equal(emptyAI.selectedIndices.length, 4);
  assert.equal(emptyAI.acceptedFromAI, 0);
  assert.equal(emptyAI.autoCompletedCount, 4);

  const localFallback = selectLocalBestFromPool(
    pool,
    4,
    2811,
    DEFAULT_WEIGHTS,
    fakeStats,
    'Timeout simulado'
  );
  assert.equal(localFallback.bets.length, 4);
  assert.equal(localFallback.metadata.source, 'Motor Estatístico Local');
  assert.equal(localFallback.metadata.wasAutoAdjusted, false);

  for (let i = 0; i < localFallback.bets.length; i++) {
    assert.ok(isValidSixNumbersAscending(localFallback.bets[i].dezenas));
    for (let j = i + 1; j < localFallback.bets.length; j++) {
      assert.ok(
        countCommonNumbers(localFallback.bets[i].dezenas, localFallback.bets[j].dezenas) <= 2
      );
    }
  }
}

// 4. Spreadsheet & CSV/TXT parsing edge cases
{
  // Quoted UTF-8 BOM CSV with semicolon delimiter and Brazilian currency values containing commas
  const csvBom =
    '\uFEFF"Concurso";"Data do Sorteio";"Bola1";"Bola2";"Bola3";"Bola4";"Bola5";"Bola6";"Rateio 6 acertos"\n' +
    '"2810";"05/12/2026";"04.0";"12";"23";"35";"48";"55";"R$ 1.234.567,89"\n' +
    '"2809";"02/12/2026";"03";"15";"22";"34";"41";"60";"R$ 0,00"';
  const csvParsed = parseDrawsInput(csvBom);
  assert.equal(csvParsed.length, 2);
  assert.equal(csvParsed[0].concurso, 2810);
  assert.deepEqual(csvParsed[0].dezenas, [4, 12, 23, 35, 48, 55]);

  // Title banner containing words "Concurso" and "Dezenas" above actual wrapped/ordinal headers
  const sheetRows = [
    ['Resultados Históricos - Concurso e Dezenas', '', '', '', '', '', '', ''],
    ['Atualizado', '', '', '', '', '', '', ''],
    ['Concurso', 'Data do\nSorteio', '1ª Bola', '2ª Bola', '3ª Bola', '4ª Bola', '5ª Bola', '6ª Bola'],
    ['2.811', '2026-12-12', '02', '11', '29', '37', '44', '58'],
  ];
  const sheetParsed = parseJsonRows(sheetRows);
  assert.equal(sheetParsed.length, 1);
  assert.equal(sheetParsed[0].concurso, 2811);
  assert.equal(sheetParsed[0].data, '12/12/2026');
  assert.deepEqual(sheetParsed[0].dezenas, [2, 11, 29, 37, 44, 58]);

  // Single-cell "Dezenas" column
  const singleColRows = [
    ['Concurso', 'Data', 'Dezenas'],
    [2812, '14/12/2026', '05 - 14 - 23 - 38 - 47 - 59'],
  ];
  const singleParsed = parseJsonRows(singleColRows);
  assert.equal(singleParsed.length, 1);
  assert.deepEqual(singleParsed[0].dezenas, [5, 14, 23, 38, 47, 59]);
}

// 5. Official Caixa MEGA SENA format (mega.xlsx, #1..#3098+, empty rateio/Cidade UF, diagnostics)
{
  const caixaRows = [
    ['Loterias Caixa - Resultados Mega-Sena'],
    ['Aviso: confira os bilhetes nos canais oficiais', '', ''],
    [
      'Concurso',
      'Data do Sorteio',
      'Bola1',
      'Bola2',
      'Bola3',
      'Bola4',
      'Bola5',
      'Bola6',
      'Ganhadores 6 acertos',
      'Cidade / UF',
      'Rateio 6 acertos',
      'Ganhadores 5 acertos',
      'Rateio 5 acertos',
      'Ganhadores 4 acertos',
      'Rateio 4 acertos',
      'Acumulado 6 acertos',
      'Arrecadação Total',
      'Estimativa prêmio',
      'Observação',
    ],
    [1, 35135, 52, 4, 33, 5, 41, 30, '', '', '', '', '', '', '', '', '', '', ''],
    ['1.000', '23/08/2008', 60, 11, 22, 33, 44, 55, 0, '', '', 0, '', 0, '', '', '', '', ''],
    ['', '', '', '', '', '', '', '', '', 'SÃO PAULO / SP', '', '', '', '', '', '', '', '', 'Rateio múltiplo'],
    [3098, '12/12/2026', 6, 17, 25, 34, 49, 58, 1, 'CURITIBA / PR', 'R$ 50.000.000,00', 42, '', 3100, '', '', '', '', ''],
  ];

  const res = parseJsonRowsWithDiagnostics(caixaRows, 'MEGA SENA');
  assert.equal(res.draws.length, 3, 'Deve extrair #1, #1000 e #3098 mesmo com rateio/Cidade vazios');
  assert.equal(res.draws[0].concurso, 3098);
  assert.deepEqual(res.draws[0].dezenas, [6, 17, 25, 34, 49, 58]);
  assert.equal(res.draws[1].concurso, 1000, 'Deve preservar concurso 1.000 como 1000');
  assert.deepEqual(res.draws[1].dezenas, [11, 22, 33, 44, 55, 60]);
  assert.equal(res.draws[2].concurso, 1);
  assert.equal(res.draws[2].data, '11/03/1996', 'Deve converter serial Excel 35135 para 11/03/1996');
  assert.deepEqual(res.draws[2].dezenas, [4, 5, 30, 33, 41, 52], 'Deve ordenar dezenas em ordem crescente');

  // Diagnostic counters when 0 valid draws exist
  const badRows = [
    ['Concurso', 'Data do Sorteio', 'Bola1', 'Bola2', 'Bola3', 'Bola4', 'Bola5', 'Bola6'],
    ['ABC', '12/12/2026', 1, 2, 3, 4, 5, 6], // invalid Concurso
    [3099, '15/12/2026', 1, 2, 3, 4, 5, 99], // invalid Bola6 (99 > 60)
    [3100, '18/12/2026', 1, 1, 3, 4, 5, 6], // duplicate Bola1/Bola2
  ];
  const badRes = parseJsonRowsWithDiagnostics(badRows, 'MEGA SENA');
  assert.equal(badRes.draws.length, 0);
  assert.equal(badRes.diagnostics.sheetName, 'MEGA SENA');
  assert.deepEqual(badRes.diagnostics.headersFound, ['Concurso', 'Data do Sorteio', 'Bola1', 'Bola2', 'Bola3', 'Bola4', 'Bola5', 'Bola6']);
  assert.equal(badRes.diagnostics.totalRowsScanned, 3);
  assert.equal(badRes.diagnostics.rejectedConcurso, 1);
  assert.equal(badRes.diagnostics.rejectedBolas, 2);
}

// 6. Anti-calendar (>31) light diversity bonus, linear pattern check, and funnel audit
{
  const calendarOnly = [2, 7, 14, 21, 25, 30];
  const balancedAbove31 = [7, 14, 25, 38, 46, 54];
  const linearSeq = [5, 10, 15, 20, 41, 58];

  assert.equal(countNumbersAbove31(calendarOnly), 0);
  assert.equal(countNumbersAbove31(balancedAbove31), 3);
  assert.equal(hasTrivialLinearSequence(linearSeq), true);
  assert.equal(hasTrivialLinearSequence(balancedAbove31), false);

  const bonusCal = computeAntiCalendarDiversityBonus(calendarOnly);
  const bonusBal = computeAntiCalendarDiversityBonus(balancedAbove31);
  const bonusLin = computeAntiCalendarDiversityBonus(linearSeq);

  assert.ok(bonusBal.bonus > bonusCal.bonus, 'Deve bonificar cobertura além de 1–31 frente a conjunto só de calendário');
  assert.ok(bonusBal.bonus > bonusLin.bonus, 'Deve penalizar progressão linear trivial');

  // Generate 4 weekly bets against sample historical draws and audit funnel + diversity
  const sampleDraws = Array.from({ length: 40 }, (_, i) => ({
    concurso: i + 1,
    data: '01/01/2026',
    dezenas: [
      ((i * 3) % 10) + 1,
      ((i * 3) % 10) + 12,
      ((i * 3) % 10) + 23,
      ((i * 3) % 10) + 34,
      ((i * 3) % 10) + 45,
      ((i * 3) % 9) + 52,
    ].sort((a, b) => a - b),
  }));
  const historicalKeys = new Set(sampleDraws.map(d => d.dezenas.join(',')));

  const gen = generateFilteredBetsWithLogs(sampleDraws, 4, 41, DEFAULT_WEIGHTS);
  assert.equal(gen.bets.length, 4);
  assert.equal(gen.filterLog.selecionadasFinais, 4);
  assert.equal(
    gen.filterLog.totalGerados,
    gen.filterLog.descartadosRepeticao +
      gen.filterLog.descartadosSoma +
      gen.filterLog.descartadosParImpar +
      gen.filterLog.descartadosEspacial +
      gen.filterLog.candidatosValidos,
    'Soma dos descartes + candidatas válidas deve fechar exatamente com totalGerados'
  );

  for (let i = 0; i < gen.bets.length; i++) {
    assert.ok(isValidSixNumbersAscending(gen.bets[i].dezenas));
    assert.ok(!historicalKeys.has(gen.bets[i].dezenas.join(',')), 'Não pode repetir combinação histórica');
    for (let j = i + 1; j < gen.bets.length; j++) {
      assert.ok(
        countCommonNumbers(gen.bets[i].dezenas, gen.bets[j].dezenas) <= 2,
        'Deve manter trava máxima de 2 dezenas em comum entre jogos'
      );
    }
  }

  const distinctAbove31InBatch = new Set(gen.bets.flatMap(b => b.dezenas.filter(n => n > 31)));
  assert.ok(distinctAbove31InBatch.size > 0, 'Lote deve contemplar dezenas acima de 31');
}

// 7. Internal batch invariant validation and silent exact-quantity guarantee (1..4)
{
  const histSet = new Set<string>(['4,5,30,33,41,52']);
  const sparseStats: StatsSummary = {
    totalConcursos: 1,
    mediaSoma: 164,
    medianaSoma: 164,
    minSoma: 164,
    maxSoma: 164,
    mediaSoma20: 164,
    p15Soma: 130,
    p85Soma: 220,
    frequencias: {},
    freq20: {},
    freq50: {},
    atrasos: {},
    parImparDominante: '3P / 3I',
    parImparRecente20: '3P / 3I',
    parImparDistribuicao: { '3P / 3I': 1, '4P / 2I': 0, '2P / 4I': 0, Outros: 0 },
    ultimoConcurso: null,
    primeiroConcurso: null,
    auditoriaHistorica: {
      maxSobreposicaoConsecutiva: 0,
      sorteiosCom4MaisAcimaDe31: 0,
      faixaSomaP15P85: { p15: 130, p85: 220 },
      probabilidadesOficiais: {
        sena: '1 em 50.063.860',
        quina: '1 em 154.518',
        quadra: '1 em 2.332',
      },
      avisoViesSelecao: 'Descritivo',
    },
  };

  for (const qty of [1, 2, 3, 4]) {
    // Pass empty pool25 to force silent defensive completion up to exact qty
    const res = selectLocalBestFromPool([], qty, 2, DEFAULT_WEIGHTS, sparseStats, undefined, histSet);
    assert.equal(res.bets.length, qty, `Deve garantir exatamente ${qty} jogo(s) mesmo com pool25 vazio`);
    assert.equal(res.metadata.wasAutoAdjusted, false, 'Fallback automatico deve permanecer silencioso');
    assert.equal(
      validateBatchInvariants({
        bets: res.bets,
        expectedQuantity: qty,
        historicalDrawsSet: histSet,
        maxCommonNumbers: 2,
      }),
      true,
      `Invariantes devem passar para quantidade ${qty}`
    );
  }

  // validateBatchInvariants rejects quantity mismatch and >2 overlap
  assert.equal(
    validateBatchInvariants({
      bets: [{ dezenas: [1, 2, 3, 4, 5, 6] }],
      expectedQuantity: 2,
      historicalDrawsSet: histSet,
    }),
    false
  );
  assert.equal(
    validateBatchInvariants({
      bets: [
        { dezenas: [1, 2, 3, 10, 20, 30] },
        { dezenas: [1, 2, 3, 40, 50, 60] },
      ],
      expectedQuantity: 2,
      historicalDrawsSet: histSet,
    }),
    false
  );
}

// 8. Historical audit metrics and operational play day / Mega da Virada detection
{
  const auditDraws = [
    { concurso: 1, data: '11/03/1996', dezenas: [4, 5, 30, 33, 41, 52] }, // 3 > 31
    { concurso: 2, data: '18/03/1996', dezenas: [4, 5, 30, 38, 44, 59] }, // overlap 3 with #1, 3 > 31
    { concurso: 3, data: '25/03/1996', dezenas: [10, 32, 35, 42, 50, 58] }, // overlap 0 with #2, 5 > 31 (4+)
  ];
  const stats = calculateStats(auditDraws);
  assert.equal(stats.auditoriaHistorica.maxSobreposicaoConsecutiva, 3);
  assert.equal(stats.auditoriaHistorica.sorteiosCom4MaisAcimaDe31, 1);
  assert.equal(stats.auditoriaHistorica.probabilidadesOficiais.sena, '1 em 50.063.860');
  assert.equal(stats.auditoriaHistorica.probabilidadesOficiais.quina, '1 em 154.518');
  assert.equal(stats.auditoriaHistorica.probabilidadesOficiais.quadra, '1 em 2.332');
  assert.ok(stats.auditoriaHistorica.avisoViesSelecao.includes('50.063.860'));

  const normalDay = getRecommendedPlayDayInfo('domingo', new Date(2026, 9, 15)); // Oct 15
  assert.equal(normalDay.preferredDayLabel, 'Domingo');
  assert.equal(normalDay.isMegaDaViradaWindow, false);
  assert.ok(normalDay.equalOddsDisclaimer.includes('50.063.860'));

  const viradaDay = getRecommendedPlayDayInfo('terca', new Date(2026, 11, 29)); // Dec 29
  assert.equal(viradaDay.preferredDayLabel, 'Terça-feira');
  assert.equal(viradaDay.isMegaDaViradaWindow, true);
  assert.ok(viradaDay.specialWindowTitle?.includes('Mega da Virada'));
  assert.ok(viradaDay.specialWindowTitle?.includes('1º de janeiro'));
}

console.log('ALL_SELECTION_VALIDATOR_TESTS_PASSED');
