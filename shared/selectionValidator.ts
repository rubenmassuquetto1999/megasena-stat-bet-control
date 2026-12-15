import type { CandidatePoolItem } from '../src/types.ts';

export interface SelectionRejectionStats {
  invalidOrOutOfRange: number;
  duplicateIndex: number;
  invalidNumbersOrHistorical: number;
  exceededOverlapLimit: number;
}

export interface ValidationResult {
  selectedIndices: number[];
  selectedCandidates: CandidatePoolItem[];
  acceptedFromAI: number;
  autoCompletedCount: number;
  rejectedFromAI: SelectionRejectionStats;
  usedFallbackOrAdjustment: boolean;
  adjustmentNotice?: string;
}

export function isValidSixNumbersAscending(dezenas: unknown): dezenas is number[] {
  if (!Array.isArray(dezenas) || dezenas.length !== 6) return false;
  for (let i = 0; i < 6; i++) {
    const n = dezenas[i];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 60) {
      return false;
    }
    if (i > 0 && n <= dezenas[i - 1]) {
      return false;
    }
  }
  return true;
}

export function countCommonNumbers(a: number[], b: number[]): number {
  const setA = new Set(a);
  let common = 0;
  for (let i = 0; i < b.length; i++) {
    if (setA.has(b[i])) common++;
  }
  return common;
}

export function countNumbersAbove31(dezenas: number[]): number {
  let count = 0;
  for (let i = 0; i < dezenas.length; i++) {
    if (dezenas[i] > 31) count++;
  }
  return count;
}

export function hasTrivialLinearSequence(dezenas: number[]): boolean {
  if (dezenas.length < 4) return false;
  // Detect 4+ numbers forming an arithmetic progression (e.g., 5,10,15,20 or 2,4,6,8)
  for (let i = 0; i < dezenas.length; i++) {
    for (let j = i + 1; j < dezenas.length; j++) {
      const diff = dezenas[j] - dezenas[i];
      if (diff <= 0) continue;
      let chain = 2;
      let nextExpected = dezenas[j] + diff;
      for (let k = j + 1; k < dezenas.length; k++) {
        if (dezenas[k] === nextExpected) {
          chain++;
          nextExpected += diff;
          if (chain >= 4) return true;
        }
      }
    }
  }
  return false;
}

export function respectsBatchDiversity(
  candidateDezenas: number[],
  alreadySelected: CandidatePoolItem[],
  maxCommonNumbers = 2
): boolean {
  for (let i = 0; i < alreadySelected.length; i++) {
    if (countCommonNumbers(candidateDezenas, alreadySelected[i].dezenas) > maxCommonNumbers) {
      return false;
    }
  }
  return true;
}

export function validateAndDiversifySelection(params: {
  rawCandidateIndices: unknown;
  pool25: CandidatePoolItem[];
  quantity: number;
  historicalDrawsSet: Set<string>;
  penalidadeSobreposicao?: number;
  maxCommonNumbers?: number;
}): ValidationResult {
  const {
    rawCandidateIndices,
    pool25,
    quantity,
    historicalDrawsSet,
    penalidadeSobreposicao = 14,
    maxCommonNumbers = 2,
  } = params;

  const safeQuantity = Math.min(4, Math.max(1, Math.floor(quantity)));
  const rejectedFromAI: SelectionRejectionStats = {
    invalidOrOutOfRange: 0,
    duplicateIndex: 0,
    invalidNumbersOrHistorical: 0,
    exceededOverlapLimit: 0,
  };

  // Build positional map + verify each candidate's integrity
  const validPoolEntries: { posIndex: number; item: CandidatePoolItem }[] = [];
  const poolByPosIndex = new Map<number, CandidatePoolItem>();

  if (Array.isArray(pool25)) {
    for (let pos = 0; pos < pool25.length; pos++) {
      const item = pool25[pos];
      if (!item || !isValidSixNumbersAscending(item.dezenas)) continue;
      const key = item.dezenas.join(',');
      if (historicalDrawsSet.has(key)) continue;
      const normalizedItem: CandidatePoolItem = {
        ...item,
        index: pos,
      };
      validPoolEntries.push({ posIndex: pos, item: normalizedItem });
      poolByPosIndex.set(pos, normalizedItem);
    }
  }

  const selectedIndices: number[] = [];
  const selectedCandidates: CandidatePoolItem[] = [];
  const seenIndices = new Set<number>();

  // Step 1: Validate AI-provided indices strictly
  if (Array.isArray(rawCandidateIndices)) {
    for (const rawIdx of rawCandidateIndices) {
      if (selectedCandidates.length >= safeQuantity) break;

      const idx = typeof rawIdx === 'number' ? rawIdx : Number(rawIdx);
      if (
        !Number.isInteger(idx) ||
        !Array.isArray(pool25) ||
        idx < 0 ||
        idx >= pool25.length
      ) {
        rejectedFromAI.invalidOrOutOfRange++;
        continue;
      }

      if (seenIndices.has(idx)) {
        rejectedFromAI.duplicateIndex++;
        continue;
      }
      seenIndices.add(idx);

      const candidate = poolByPosIndex.get(idx);
      if (!candidate) {
        rejectedFromAI.invalidNumbersOrHistorical++;
        continue;
      }

      if (!respectsBatchDiversity(candidate.dezenas, selectedCandidates, maxCommonNumbers)) {
        rejectedFromAI.exceededOverlapLimit++;
        continue;
      }

      selectedIndices.push(idx);
      selectedCandidates.push(candidate);
    }
  }

  const acceptedFromAI = selectedCandidates.length;

  // Step 2: Auto-complete missing games from pool25 respecting <= 2 shared numbers
  const usedNumberCounts: Record<number, number> = {};
  selectedCandidates.forEach((cand) => {
    cand.dezenas.forEach((n) => {
      usedNumberCounts[n] = (usedNumberCounts[n] || 0) + 1;
    });
  });

  const remainingPool = validPoolEntries.filter((entry) => !seenIndices.has(entry.posIndex));

  while (selectedCandidates.length < safeQuantity && remainingPool.length > 0) {
    let bestPosInRemaining = -1;
    let bestAdjustedScore = -Infinity;

    for (let i = 0; i < remainingPool.length; i++) {
      const cand = remainingPool[i].item;
      if (!respectsBatchDiversity(cand.dezenas, selectedCandidates, maxCommonNumbers)) {
        continue;
      }

      let overlapPenalty = 0;
      cand.dezenas.forEach((n) => {
        overlapPenalty += (usedNumberCounts[n] || 0) * penalidadeSobreposicao;
      });

      const above31Count = countNumbersAbove31(cand.dezenas);
      const newAbove31 = cand.dezenas.filter((n) => n > 31 && !usedNumberCounts[n]).length;
      const antiCalendarBonus =
        above31Count === 0
          ? -2
          : above31Count >= 2
          ? 2 + Math.min(2, newAbove31 * 0.5)
          : 1;
      const patternAdjustment = hasTrivialLinearSequence(cand.dezenas) ? -2 : 0.5;

      const adjustedScore = cand.score - overlapPenalty + antiCalendarBonus + patternAdjustment;
      if (adjustedScore > bestAdjustedScore) {
        bestAdjustedScore = adjustedScore;
        bestPosInRemaining = i;
      }
    }

    if (bestPosInRemaining === -1) {
      // No remaining candidate satisfies <= maxCommonNumbers
      break;
    }

    const picked = remainingPool.splice(bestPosInRemaining, 1)[0];
    seenIndices.add(picked.posIndex);
    selectedIndices.push(picked.posIndex);
    selectedCandidates.push(picked.item);
    picked.item.dezenas.forEach((n) => {
      usedNumberCounts[n] = (usedNumberCounts[n] || 0) + 1;
    });
  }

  const autoCompletedCount = selectedCandidates.length - acceptedFromAI;
  const totalRejected =
    rejectedFromAI.invalidOrOutOfRange +
    rejectedFromAI.duplicateIndex +
    rejectedFromAI.invalidNumbersOrHistorical +
    rejectedFromAI.exceededOverlapLimit;

  const usedFallbackOrAdjustment = autoCompletedCount > 0 || totalRejected > 0;

  let adjustmentNotice: string | undefined;
  if (usedFallbackOrAdjustment) {
    const parts: string[] = [];
    if (rejectedFromAI.exceededOverlapLimit > 0) {
      parts.push(
        `${rejectedFromAI.exceededOverlapLimit} sugestão(ões) descartada(s) por exceder limite de 2 dezenas em comum`
      );
    }
    if (rejectedFromAI.invalidOrOutOfRange > 0 || rejectedFromAI.duplicateIndex > 0) {
      parts.push(
        `${rejectedFromAI.invalidOrOutOfRange + rejectedFromAI.duplicateIndex} índice(s) inválido(s) ou duplicado(s) bloqueado(s)`
      );
    }
    if (rejectedFromAI.invalidNumbersOrHistorical > 0) {
      parts.push(
        `${rejectedFromAI.invalidNumbersOrHistorical} candidato(s) bloqueado(s) por histórico ou dezenas inválidas`
      );
    }
    if (autoCompletedCount > 0) {
      parts.push(`${autoCompletedCount} jogo(s) completado(s) via pool25 local`);
    }
    adjustmentNotice = parts.join(' • ');
  }

  return {
    selectedIndices,
    selectedCandidates,
    acceptedFromAI,
    autoCompletedCount,
    rejectedFromAI,
    usedFallbackOrAdjustment,
    adjustmentNotice,
  };
}

export function validateBatchInvariants(params: {
  bets: { dezenas: number[] }[];
  expectedQuantity: number;
  historicalDrawsSet: Set<string>;
  maxCommonNumbers?: number;
}): boolean {
  const { bets, expectedQuantity, historicalDrawsSet, maxCommonNumbers = 2 } = params;
  const safeExpected = Math.min(4, Math.max(1, Math.floor(expectedQuantity)));
  if (!Array.isArray(bets) || bets.length !== safeExpected) return false;

  const seenKeys = new Set<string>();
  for (let i = 0; i < bets.length; i++) {
    const dezenas = bets[i]?.dezenas;
    if (!isValidSixNumbersAscending(dezenas)) return false;
    const key = dezenas.join(',');
    if (seenKeys.has(key) || historicalDrawsSet.has(key)) return false;
    seenKeys.add(key);

    for (let j = i + 1; j < bets.length; j++) {
      if (countCommonNumbers(dezenas, bets[j].dezenas) > maxCommonNumbers) {
        return false;
      }
    }
  }

  return true;
}
