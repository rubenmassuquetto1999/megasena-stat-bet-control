import assert from 'node:assert/strict';
import type { CandidatePoolItem, StatsSummary } from '../src/types';
import {
  validateAndDiversifySelection,
  countCommonNumbers,
  isValidSixNumbersAscending,
} from '../shared/selectionValidator';
import { DEFAULT_WEIGHTS, selectLocalBestFromPool } from '../src/utils/megasena';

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
  assert.equal(localFallback.metadata.wasAutoAdjusted, true);

  for (let i = 0; i < localFallback.bets.length; i++) {
    assert.ok(isValidSixNumbersAscending(localFallback.bets[i].dezenas));
    for (let j = i + 1; j < localFallback.bets.length; j++) {
      assert.ok(
        countCommonNumbers(localFallback.bets[i].dezenas, localFallback.bets[j].dezenas) <= 2
      );
    }
  }
}

console.log('ALL_SELECTION_VALIDATOR_TESTS_PASSED');
