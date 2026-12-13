import {
  Draw,
  GeneratedBet,
  StatsSummary,
  FilterLog,
  WeeklyBatch,
  RefinementSummary,
  DynamicWeights,
  CandidatePoolItem,
  GenerationMetadata
} from '../types';
import { validateAndDiversifySelection } from '../../shared/selectionValidator';

declare global {
  interface Window {
    XLSX: any;
  }
}

export const DEFAULT_WEIGHTS: DynamicWeights = {
  pesoFreqHistorica: 3.5,
  pesoJanela20: 3.5,
  pesoJanela50: 2.0,
  pesoAtraso: 3.5,
  penalidadeSobreposicao: 14,
  rigorSoma: 1.0,
  ajusteResumo: 'Calibração inicial equilibrada entre série completa (#1 ao último), janela 20/50 e atraso.',
  cicloAtualizacao: 0
};

interface CachedAnalysisSnapshot {
  fingerprint: string;
  stats: StatsSummary;
  pastDezenasSets: Set<string>;
}

let cachedSnapshot: CachedAnalysisSnapshot | null = null;

function buildDrawsFingerprint(draws: Draw[]): string {
  if (draws.length === 0) return 'empty';
  let minC = Infinity;
  let maxC = -Infinity;
  let checksum = 0;
  for (let i = 0; i < draws.length; i++) {
    const d = draws[i];
    if (d.concurso < minC) minC = d.concurso;
    if (d.concurso > maxC) maxC = d.concurso;
    checksum += d.concurso + (d.dezenas[0] || 0) + (d.dezenas[5] || 0);
  }
  return `${draws.length}:${minC}:${maxC}:${checksum}`;
}

export function invalidateAnalysisCache(): void {
  cachedSnapshot = null;
}

function parseCurrencyBR(val: any): number {
  if (typeof val === 'number') return val;
  const s = String(val || '').replace(/[R$\s.]/g, '').replace(',', '.').trim();
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

export function parseXLSXFile(file: File): Promise<Draw[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const XLSX = window.XLSX;
        if (!XLSX) {
          throw new Error("SheetJS (XLSX) não carregado.");
        }

        const workbook = XLSX.read(data, { type: 'array' });

        // Prioritize sheet named "MEGA SENA" or fallback to first sheet
        const sheetName =
          workbook.SheetNames.find((name: string) => name.toUpperCase().trim() === 'MEGA SENA') ||
          workbook.SheetNames.find((name: string) => name.toUpperCase().includes('MEGA')) ||
          workbook.SheetNames[0];

        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        const parsedDraws = parseJsonRows(jsonData);
        resolve(parsedDraws);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsArrayBuffer(file);
  });
}

export function parseJsonRows(rows: any[][]): Draw[] {
  if (!rows || rows.length === 0) return [];

  // Find header row
  let headerRowIndex = -1;
  let headers: string[] = [];

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const row = (rows[i] || []).map(c => String(c || '').trim().toLowerCase());
    if (
      row.some(c => c.includes('concurso')) &&
      row.some(c => c.includes('bola') || c.includes('dezena') || c === '1')
    ) {
      headerRowIndex = i;
      headers = row;
      break;
    }
  }

  let concursoIdx = -1;
  let dataIdx = -1;
  const bolaIndices: number[] = [];
  let ganhadores6Idx = -1;
  let rateio6Idx = -1;
  let rateio5Idx = -1;
  let rateio4Idx = -1;

  if (headerRowIndex !== -1) {
    headers.forEach((h, idx) => {
      if (concursoIdx === -1 && h.includes('concurso')) concursoIdx = idx;
      if (dataIdx === -1 && h.includes('data')) dataIdx = idx;
      if (h.match(/^bola\s*[1-6]$/) || h.match(/^dezena\s*[1-6]$/) || h.match(/^d[1-6]$/) || h.match(/^bola[1-6]$/)) {
        bolaIndices.push(idx);
      }
      if (h.includes('ganhadores') && h.includes('6')) ganhadores6Idx = idx;
      if (h.includes('rateio') && h.includes('6')) rateio6Idx = idx;
      if (h.includes('rateio') && h.includes('5')) rateio5Idx = idx;
      if (h.includes('rateio') && h.includes('4')) rateio4Idx = idx;
    });
  }

  const draws: Draw[] = [];
  const startRow = headerRowIndex !== -1 ? headerRowIndex + 1 : 0;

  for (let i = startRow; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;

    let concurso = NaN;
    let data = '';
    const dezenas: number[] = [];

    if (concursoIdx !== -1 && r[concursoIdx] !== undefined) {
      concurso = parseInt(String(r[concursoIdx]).replace(/\D/g, ''), 10);
    }

    if (dataIdx !== -1 && r[dataIdx] !== undefined) {
      const rawDate = r[dataIdx];
      if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
        const dd = String(rawDate.getDate()).padStart(2, '0');
        const mm = String(rawDate.getMonth() + 1).padStart(2, '0');
        const yyyy = String(rawDate.getFullYear());
        data = `${dd}/${mm}/${yyyy}`;
      } else if (typeof rawDate === 'number' && window.XLSX?.SSF?.parse_date_code) {
        const parsedDate = window.XLSX.SSF.parse_date_code(rawDate);
        if (parsedDate) {
          const dd = String(parsedDate.d).padStart(2, '0');
          const mm = String(parsedDate.m).padStart(2, '0');
          const yyyy = String(parsedDate.y);
          data = `${dd}/${mm}/${yyyy}`;
        } else {
          data = String(rawDate).trim();
        }
      } else {
        data = String(rawDate).trim();
      }
    }

    if (bolaIndices.length === 6) {
      bolaIndices.forEach(bIdx => {
        const val = parseInt(String(r[bIdx] || '').replace(/\D/g, ''), 10);
        if (!isNaN(val) && val >= 1 && val <= 60 && !dezenas.includes(val)) {
          dezenas.push(val);
        }
      });
    } else {
      // Fallback: extract contest, date, and 6 unique numbers 1-60
      for (let cIdx = 0; cIdx < r.length; cIdx++) {
        const cellStr = String(r[cIdx] ?? '').trim();
        if (!cellStr) continue;
        if (cIdx === 0 && isNaN(concurso)) {
          const maybeConc = parseInt(cellStr.replace(/\D/g, ''), 10);
          if (!isNaN(maybeConc) && maybeConc > 0) {
            concurso = maybeConc;
            continue;
          }
        }
        if (!data && cellStr.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
          data = cellStr;
          continue;
        }
        if (dezenas.length < 6 && /^\d{1,2}$/.test(cellStr)) {
          const n = parseInt(cellStr, 10);
          if (n >= 1 && n <= 60 && !dezenas.includes(n)) {
            dezenas.push(n);
          }
        }
      }
    }

    if (isNaN(concurso) && r[0] !== undefined) {
      const firstNum = parseInt(String(r[0]).replace(/\D/g, ''), 10);
      if (!isNaN(firstNum) && firstNum > 0) concurso = firstNum;
    }

    if (!data) data = '--/--/----';

    if (!isNaN(concurso) && concurso > 0 && dezenas.length === 6) {
      const sorted = [...dezenas].sort((a, b) => a - b);
      draws.push({
        concurso,
        data,
        dezenas: sorted,
        ganhadoresSena: ganhadores6Idx !== -1 ? (parseInt(String(r[ganhadores6Idx] || '0').replace(/\D/g, ''), 10) || 0) : 0,
        rateioSena: rateio6Idx !== -1 ? parseCurrencyBR(r[rateio6Idx]) : 0,
        rateioQuina: rateio5Idx !== -1 ? parseCurrencyBR(r[rateio5Idx]) : 0,
        rateioQuadra: rateio4Idx !== -1 ? parseCurrencyBR(r[rateio4Idx]) : 0
      });
    }
  }

  // Deduplicate by concurso, sort descending by concurso (latest first)
  const map = new Map<number, Draw>();
  draws.forEach(d => map.set(d.concurso, d));
  return Array.from(map.values()).sort((a, b) => b.concurso - a.concurso);
}

export function sanitizeDrawsArray(raw: unknown): Draw[] {
  if (!Array.isArray(raw)) return [];
  const map = new Map<number, Draw>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const concurso = Number(rec.concurso);
    const dezenasRaw = Array.isArray(rec.dezenas) ? rec.dezenas : [];
    const uniqueNums = Array.from(
      new Set(
        dezenasRaw
          .map(n => Number(n))
          .filter(n => Number.isInteger(n) && n >= 1 && n <= 60)
      )
    ).sort((a, b) => a - b);

    if (Number.isInteger(concurso) && concurso > 0 && uniqueNums.length === 6) {
      map.set(concurso, {
        concurso,
        data: typeof rec.data === 'string' && rec.data.trim() ? rec.data.trim() : '--/--/----',
        dezenas: uniqueNums,
        ganhadoresSena: typeof rec.ganhadoresSena === 'number' ? rec.ganhadoresSena : 0,
        rateioSena: typeof rec.rateioSena === 'number' ? rec.rateioSena : 0,
        rateioQuina: typeof rec.rateioQuina === 'number' ? rec.rateioQuina : 0,
        rateioQuadra: typeof rec.rateioQuadra === 'number' ? rec.rateioQuadra : 0
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.concurso - a.concurso);
}

export function parseDrawsInput(rawText: string): Draw[] {
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows = lines.map(line => line.split(/[;\t|,]/).map(p => p.trim()));
  return parseJsonRows(rows);
}

export function mergeDraws(existing: Draw[], incoming: Draw[]): { merged: Draw[]; addedCount: number } {
  const map = new Map<number, Draw>();
  existing.forEach(d => map.set(d.concurso, d));
  let addedCount = 0;
  incoming.forEach(d => {
    if (!map.has(d.concurso)) {
      addedCount++;
    }
    map.set(d.concurso, d);
  });
  const merged = Array.from(map.values()).sort((a, b) => b.concurso - a.concurso);
  return { merged, addedCount };
}

export function getCachedAnalysisSnapshot(draws: Draw[]): {
  stats: StatsSummary;
  pastDezenasSets: Set<string>;
} {
  const fingerprint = buildDrawsFingerprint(draws);
  if (cachedSnapshot && cachedSnapshot.fingerprint === fingerprint) {
    return {
      stats: cachedSnapshot.stats,
      pastDezenasSets: cachedSnapshot.pastDezenasSets
    };
  }

  const totalConcursos = draws.length;
  if (totalConcursos === 0) {
    const emptyStats: StatsSummary = {
      totalConcursos: 0,
      mediaSoma: 0,
      medianaSoma: 0,
      minSoma: 0,
      maxSoma: 0,
      mediaSoma20: 0,
      p15Soma: 0,
      p85Soma: 0,
      frequencias: {},
      freq20: {},
      freq50: {},
      atrasos: {},
      parImparDominante: '--',
      parImparRecente20: '--',
      parImparDistribuicao: { '3P / 3I': 0, '4P / 2I': 0, '2P / 4I': 0, Outros: 0 },
      ultimoConcurso: null,
      primeiroConcurso: null
    };
    const emptySet = new Set<string>();
    cachedSnapshot = { fingerprint, stats: emptyStats, pastDezenasSets: emptySet };
    return { stats: emptyStats, pastDezenasSets: emptySet };
  }

  // Sort chronologically from #1 up to latest concurso and sweep 100% of draws
  const sortedAsc = [...draws].sort((a, b) => a.concurso - b.concurso);
  const pastDezenasSets = new Set<string>();

  const frequencias: Record<number, number> = {};
  const freq20: Record<number, number> = {};
  const freq50: Record<number, number> = {};
  const lastSeenIdx: Record<number, number> = {};

  for (let i = 1; i <= 60; i++) {
    frequencias[i] = 0;
    freq20[i] = 0;
    freq50[i] = 0;
    lastSeenIdx[i] = -1;
  }

  const somas: number[] = [];
  const somas20: number[] = [];
  const parImparCounts: Record<string, number> = { '3P / 3I': 0, '4P / 2I': 0, '2P / 4I': 0, Outros: 0 };
  const parImparCounts20: Record<string, number> = { '3P / 3I': 0, '4P / 2I': 0, '2P / 4I': 0, Outros: 0 };

  const start20 = Math.max(0, totalConcursos - 20);
  const start50 = Math.max(0, totalConcursos - 50);

  sortedAsc.forEach((draw, index) => {
    pastDezenasSets.add(draw.dezenas.join(','));
    let soma = 0;
    let pares = 0;
    const isRecent20 = index >= start20;
    const isRecent50 = index >= start50;

    draw.dezenas.forEach(n => {
      frequencias[n] = (frequencias[n] || 0) + 1;
      if (isRecent20) freq20[n] = (freq20[n] || 0) + 1;
      if (isRecent50) freq50[n] = (freq50[n] || 0) + 1;
      lastSeenIdx[n] = index;
      soma += n;
      if (n % 2 === 0) pares++;
    });

    somas.push(soma);
    if (isRecent20) somas20.push(soma);

    const piKey = `${pares}P / ${6 - pares}I`;
    if (parImparCounts[piKey] !== undefined) {
      parImparCounts[piKey]++;
    } else {
      parImparCounts.Outros++;
    }

    if (isRecent20) {
      if (parImparCounts20[piKey] !== undefined) {
        parImparCounts20[piKey]++;
      } else {
        parImparCounts20.Outros++;
      }
    }
  });

  const sortedSomas = [...somas].sort((a, b) => a - b);
  const mediaSoma = Math.round(somas.reduce((a, b) => a + b, 0) / somas.length);
  const mid = Math.floor(sortedSomas.length / 2);
  const medianaSoma =
    sortedSomas.length % 2 !== 0
      ? sortedSomas[mid]
      : Math.round((sortedSomas[mid - 1] + sortedSomas[mid]) / 2);
  const minSoma = sortedSomas[0];
  const maxSoma = sortedSomas[sortedSomas.length - 1];

  const mediaSoma20 = somas20.length > 0 ? Math.round(somas20.reduce((a, b) => a + b, 0) / somas20.length) : mediaSoma;

  const p15Index = Math.floor(sortedSomas.length * 0.15);
  const p85Index = Math.floor(sortedSomas.length * 0.85);
  let p15Soma = sortedSomas[p15Index] ?? 141;
  let p85Soma = sortedSomas[p85Index] ?? 226;

  // Safeguard if base has very few draws so filters remain viable
  if (p85Soma - p15Soma < 25) {
    p15Soma = Math.max(21, mediaSoma - 35);
    p85Soma = Math.min(345, mediaSoma + 35);
  }

  const atrasos: Record<number, number> = {};
  for (let i = 1; i <= 60; i++) {
    atrasos[i] = lastSeenIdx[i] === -1 ? totalConcursos : totalConcursos - 1 - lastSeenIdx[i];
  }

  const getDominant = (counts: Record<string, number>) => {
    let best = '3P / 3I';
    let max = -1;
    Object.entries(counts).forEach(([k, v]) => {
      if (k !== 'Outros' && v > max) {
        max = v;
        best = k;
      }
    });
    return best;
  };

  const stats: StatsSummary = {
    totalConcursos,
    mediaSoma,
    medianaSoma,
    minSoma,
    maxSoma,
    mediaSoma20,
    p15Soma,
    p85Soma,
    frequencias,
    freq20,
    freq50,
    atrasos,
    parImparDominante: getDominant(parImparCounts),
    parImparRecente20: getDominant(parImparCounts20),
    parImparDistribuicao: parImparCounts,
    ultimoConcurso: sortedAsc[sortedAsc.length - 1],
    primeiroConcurso: sortedAsc[0]
  };

  cachedSnapshot = { fingerprint, stats, pastDezenasSets };
  return { stats, pastDezenasSets };
}

export function calculateStats(draws: Draw[]): StatsSummary {
  return getCachedAnalysisSnapshot(draws).stats;
}

export function computeAutoAdjustedWeights(
  draws: Draw[],
  batches: WeeklyBatch[],
  previousWeights?: DynamicWeights
): DynamicWeights {
  if (draws.length === 0) return { ...DEFAULT_WEIGHTS };

  const stats = calculateStats(draws);
  const sumDrift = Math.abs(stats.mediaSoma20 - stats.mediaSoma);

  let checkedCount = 0;
  let totalHits = 0;
  let hitsAtLeast3 = 0;
  let quadraOuMais = 0;

  batches.forEach(b => {
    b.jogos.forEach(j => {
      if (j.checked && typeof j.acertos === 'number') {
        checkedCount++;
        totalHits += j.acertos;
        if (j.acertos >= 3) hitsAtLeast3++;
        if (j.acertos >= 4) quadraOuMais++;
      }
    });
  });

  const avgHits = checkedCount > 0 ? totalHits / checkedCount : 0;
  const cicloAtualizacao = (previousWeights?.cicloAtualizacao ?? 0) + 1;

  // Base balanced weights
  let pesoFreqHistorica = 3.5;
  let pesoJanela20 = 3.5;
  let pesoJanela50 = 2.2;
  let pesoAtraso = 3.5;
  let penalidadeSobreposicao = 14;
  let rigorSoma = 1.0;

  const reasons: string[] = [];

  if (sumDrift >= 12) {
    pesoJanela20 += 0.8;
    pesoJanela50 += 0.4;
    rigorSoma = 1.15;
    reasons.push(`Desvio recente de soma (${stats.mediaSoma20} vs média ${stats.mediaSoma}): janela 20/50 reforçada`);
  } else {
    pesoFreqHistorica += 0.6;
    reasons.push(`Série estável (#${stats.primeiroConcurso?.concurso ?? 1}–#${stats.ultimoConcurso?.concurso ?? draws.length}): peso histórico consolidado`);
  }

  if (checkedCount >= 3) {
    if (avgHits < 1.2 && quadraOuMais === 0) {
      pesoAtraso += 0.9;
      penalidadeSobreposicao = 17;
      reasons.push(`Média de ${avgHits.toFixed(1)} acerto(s) nos lotes anteriores: maior tensão de atraso e dispersão entre jogos`);
    } else if (hitsAtLeast3 > 0 || quadraOuMais > 0) {
      pesoJanela20 += 0.5;
      penalidadeSobreposicao = 13;
      reasons.push(`Bom aproveitamento recente (${hitsAtLeast3} jogo(s) com ≥3 acertos): calibração mantida`);
    }
  } else {
    reasons.push('Aguardando mais lotes conferidos para ajuste fino de acertos');
  }

  return {
    pesoFreqHistorica: Number(pesoFreqHistorica.toFixed(2)),
    pesoJanela20: Number(pesoJanela20.toFixed(2)),
    pesoJanela50: Number(pesoJanela50.toFixed(2)),
    pesoAtraso: Number(pesoAtraso.toFixed(2)),
    penalidadeSobreposicao,
    rigorSoma,
    ajusteResumo: reasons.slice(0, 2).join(' • '),
    cicloAtualizacao
  };
}

function passesSpatialFilter(dezenas: number[]): boolean {
  const rowCounts = [0, 0, 0, 0, 0, 0];
  const colCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  for (const n of dezenas) {
    const r = Math.floor((n - 1) / 10);
    const c = (n - 1) % 10;
    rowCounts[r]++;
    colCounts[c]++;
  }

  // Max 3 per row or column
  if (rowCounts.some(rc => rc > 3) || colCounts.some(cc => cc > 3)) {
    return false;
  }

  // Avoid 3 or more consecutive numbers
  let consecutiveCount = 1;
  for (let i = 1; i < dezenas.length; i++) {
    if (dezenas[i] === dezenas[i - 1] + 1) {
      consecutiveCount++;
      if (consecutiveCount >= 3) return false;
    } else {
      consecutiveCount = 1;
    }
  }

  return true;
}

export interface CandidatePoolResult {
  pool25: CandidatePoolItem[];
  filterLog: FilterLog;
  stats: StatsSummary;
  weights: DynamicWeights;
}

export function prepareCandidatePool25(
  existingDraws: Draw[],
  quantity: number,
  weights: DynamicWeights = DEFAULT_WEIGHTS
): CandidatePoolResult {
  const safeQuantity = Math.min(4, Math.max(1, Math.floor(quantity)));
  const { stats, pastDezenasSets } = getCachedAnalysisSnapshot(existingDraws);

  const candidateTarget = 12000;
  let totalGerados = 0;
  let descartadosRepeticao = 0;
  let descartadosSoma = 0;
  let descartadosParImpar = 0;
  let descartadosEspacial = 0;

  interface ScoredCandidate {
    dezenas: number[];
    soma: number;
    parImpar: string;
    rawScore: number;
  }

  const validCandidates: ScoredCandidate[] = [];
  const seenCandidates = new Set<string>();

  // Normalization references for balanced scoring
  const maxFreqAll = Math.max(1, ...Object.values(stats.frequencias));
  const maxFreq20 = Math.max(1, ...Object.values(stats.freq20));
  const maxFreq50 = Math.max(1, ...Object.values(stats.freq50));
  const maxDelay = Math.max(1, ...Object.values(stats.atrasos));

  for (let i = 0; i < candidateTarget; i++) {
    totalGerados++;
    const sorted = pickRandomCombination().sort((a, b) => a - b);
    const key = sorted.join(',');

    if (seenCandidates.has(key) || pastDezenasSets.has(key)) {
      descartadosRepeticao++;
      continue;
    }
    seenCandidates.add(key);

    // 1. Sum check (P15 - P85 dynamic percentiles)
    const soma = sorted.reduce((a, b) => a + b, 0);
    if (soma < stats.p15Soma || soma > stats.p85Soma) {
      descartadosSoma++;
      continue;
    }

    // 2. Even/Odd balance check (3P/3I, 4P/2I, 2P/4I)
    const pares = sorted.filter(n => n % 2 === 0).length;
    const piKey = `${pares}P / ${6 - pares}I`;
    if (piKey !== '3P / 3I' && piKey !== '4P / 2I' && piKey !== '2P / 4I') {
      descartadosParImpar++;
      continue;
    }

    // 3. Spatial distribution (6x10 grid + consecutive block)
    if (!passesSpatialFilter(sorted)) {
      descartadosEspacial++;
      continue;
    }

    // Weighted Score using calibrated cycle weights
    let scoreAcc = 0;
    sorted.forEach(n => {
      const normFreqAll = (stats.frequencias[n] || 0) / maxFreqAll;
      const normFreq20 = (stats.freq20[n] || 0) / maxFreq20;
      const normFreq50 = (stats.freq50[n] || 0) / maxFreq50;
      const normDelay = Math.min((stats.atrasos[n] || 0) / maxDelay, 1);
      scoreAcc +=
        normFreqAll * weights.pesoFreqHistorica +
        normFreq20 * weights.pesoJanela20 +
        normFreq50 * weights.pesoJanela50 +
        normDelay * weights.pesoAtraso;
    });

    // Bonus for proximity to historical/recent sum center and dominant even/odd
    const sumDist = Math.abs(soma - stats.mediaSoma);
    const sumFitBonus = Math.max(0, 12 * weights.rigorSoma - sumDist * 0.25);
    const piBonus = piKey === stats.parImparDominante ? 6 : piKey === '3P / 3I' ? 4 : 2;

    const rawScore = Math.min(99, Math.max(55, Math.round(scoreAcc + sumFitBonus + piBonus)));

    validCandidates.push({
      dezenas: sorted,
      soma,
      parImpar: piKey,
      rawScore
    });
  }

  // Sort candidates descending by score
  validCandidates.sort((a, b) => b.rawScore - a.rawScore);

  // Build diverse top 25 candidate pool for AI or local selection
  const pool25: CandidatePoolItem[] = [];
  const usedInPool: Record<number, number> = {};
  const working = [...validCandidates];

  while (pool25.length < 25 && working.length > 0) {
    let bestIdx = 0;
    let bestPoolScore = -Infinity;
    const limit = Math.min(working.length, 250);

    for (let j = 0; j < limit; j++) {
      const cand = working[j];
      let overlap = 0;
      cand.dezenas.forEach(n => {
        overlap += (usedInPool[n] || 0) * 3;
      });
      const adjusted = cand.rawScore - overlap;
      if (adjusted > bestPoolScore) {
        bestPoolScore = adjusted;
        bestIdx = j;
      }
    }

    const picked = working.splice(bestIdx, 1)[0];
    picked.dezenas.forEach(n => {
      usedInPool[n] = (usedInPool[n] || 0) + 1;
    });

    pool25.push({
      index: pool25.length,
      dezenas: picked.dezenas,
      soma: picked.soma,
      parImpar: picked.parImpar,
      score: picked.rawScore
    });
  }

  const filterLog: FilterLog = {
    totalGerados,
    descartadosRepeticao,
    descartadosSoma,
    descartadosParImpar,
    descartadosEspacial,
    candidatosValidos: validCandidates.length,
    poolEnviadoIA: pool25.length,
    selecionadasFinais: Math.min(safeQuantity, pool25.length),
    baseIntervalo: {
      inicio: stats.primeiroConcurso?.concurso ?? 0,
      fim: stats.ultimoConcurso?.concurso ?? 0,
      total: stats.totalConcursos
    }
  };

  return { pool25, filterLog, stats, weights };
}

export function buildBetsFromSelectedIndices(
  pool25: CandidatePoolItem[],
  selectedIndices: number[],
  nextConcurso: number
): GeneratedBet[] {
  const byIndex = new Map<number, CandidatePoolItem>();
  pool25.forEach((item, pos) => {
    byIndex.set(pos, item);
  });

  const chosen: GeneratedBet[] = [];
  const today = new Date().toLocaleDateString('pt-BR');

  selectedIndices.forEach(idx => {
    const cand = byIndex.get(idx) ?? pool25.find(item => item.index === idx);
    if (!cand) return;
    chosen.push({
      id: Math.random().toString(36).substring(2, 9),
      concursoEsperado: nextConcurso,
      dataGeracao: today,
      dezenas: [...cand.dezenas],
      score: cand.score,
      soma: cand.soma,
      parImpar: cand.parImpar,
      checked: false
    });
  });

  return chosen;
}

export function selectLocalBestFromPool(
  pool25: CandidatePoolItem[],
  quantity: number,
  nextConcurso: number,
  weights: DynamicWeights,
  stats: StatsSummary,
  fallbackReason?: string,
  historicalDrawsSet: Set<string> = new Set<string>()
): { bets: GeneratedBet[]; metadata: GenerationMetadata } {
  const safeQuantity = Math.min(4, Math.max(1, Math.floor(quantity)));
  const validated = validateAndDiversifySelection({
    rawCandidateIndices: [],
    pool25,
    quantity: safeQuantity,
    historicalDrawsSet,
    penalidadeSobreposicao: weights.penalidadeSobreposicao,
    maxCommonNumbers: 2
  });

  const bets = buildBetsFromSelectedIndices(pool25, validated.selectedIndices, nextConcurso);
  const diagnostics = [
    `Faixa dinâmica P15–P85 (${stats.p15Soma} a ${stats.p85Soma}) aplicada sobre ${stats.totalConcursos} concurso(s).`,
    `Equilíbrio Par/Ímpar dominante (${stats.parImparDominante}) e trava de diversidade (máx. 2 dezenas em comum entre jogos).`,
    `Penalidade ${weights.penalidadeSobreposicao} por dezena repetida aplicada entre os ${bets.length} jogo(s) da rodada.`
  ];

  return {
    bets,
    metadata: {
      source: 'Motor Estatístico Local',
      diagnostics,
      fallbackReason,
      wasAutoAdjusted: Boolean(fallbackReason),
      adjustmentNotice: fallbackReason
    }
  };
}

export interface GenerationResult {
  bets: GeneratedBet[];
  filterLog: FilterLog;
  metadata: GenerationMetadata;
}

export function generateFilteredBetsWithLogs(
  existingDraws: Draw[],
  quantity: number,
  nextConcurso: number,
  weights: DynamicWeights = DEFAULT_WEIGHTS
): GenerationResult {
  const { pool25, filterLog, stats } = prepareCandidatePool25(existingDraws, quantity, weights);
  const { bets, metadata } = selectLocalBestFromPool(pool25, quantity, nextConcurso, weights, stats);
  filterLog.selecionadasFinais = bets.length;
  return { bets, filterLog, metadata };
}

function pickRandomCombination(): number[] {
  const pool: number[] = [];
  for (let i = 1; i <= 60; i++) pool.push(i);
  const selected: number[] = [];
  while (selected.length < 6) {
    const idx = Math.floor(Math.random() * pool.length);
    selected.push(pool.splice(idx, 1)[0]);
  }
  return selected;
}

export function checkBatchAgainstDraws(
  batchBets: GeneratedBet[],
  draws: Draw[]
): { updatedBets: GeneratedBet[]; stats: { sena: number; quina: number; quadra: number }; balancoFinanceiro: number } {
  let senaCount = 0;
  let quinaCount = 0;
  let quadraCount = 0;
  let totalPremio = 0;

  const custoTotal = batchBets.length * 6;

  const updatedBets = batchBets.map(bet => {
    const matchingDraw = draws.find(d => d.concurso === bet.concursoEsperado);
    if (!matchingDraw) {
      return bet;
    }

    const drawSet = new Set(matchingDraw.dezenas);
    let hits = 0;
    bet.dezenas.forEach(n => {
      if (drawSet.has(n)) hits++;
    });

    let premio: 'SENA' | 'QUINA' | 'QUADRA' | 'NENHUM' = 'NENHUM';
    let premioEstimado = 0;

    if (hits === 6) {
      premio = 'SENA';
      senaCount++;
      premioEstimado = matchingDraw.rateioSena || 0;
      totalPremio += premioEstimado;
    } else if (hits === 5) {
      premio = 'QUINA';
      quinaCount++;
      premioEstimado = matchingDraw.rateioQuina || 0;
      totalPremio += premioEstimado;
    } else if (hits === 4) {
      premio = 'QUADRA';
      quadraCount++;
      premioEstimado = matchingDraw.rateioQuadra || 0;
      totalPremio += premioEstimado;
    }

    return {
      ...bet,
      checked: true,
      acertos: hits,
      premio,
      concursoSorteadoReal: matchingDraw.concurso,
      premioEstimadoRecebido: premioEstimado
    };
  });

  const balancoFinanceiro = totalPremio - custoTotal;

  return {
    updatedBets,
    stats: { sena: senaCount, quina: quinaCount, quadra: quadraCount },
    balancoFinanceiro
  };
}

export function buildRefinementSummary(
  draws: Draw[],
  novosConcursos: number,
  lotesConferidosAgora: number,
  batches: WeeklyBatch[],
  weights: DynamicWeights = DEFAULT_WEIGHTS
): RefinementSummary | null {
  if (draws.length === 0) return null;
  const stats = calculateStats(draws);

  const maioresAtrasos = Object.entries(stats.atrasos)
    .map(([dez, atraso]) => ({ dezena: parseInt(dez, 10), atraso }))
    .sort((a, b) => b.atraso - a.atraso)
    .slice(0, 5);

  const maisQuentes20 = Object.entries(stats.freq20)
    .map(([dez, aparicoes]) => ({ dezena: parseInt(dez, 10), aparicoes }))
    .sort((a, b) => b.aparicoes - a.aparicoes)
    .slice(0, 5);

  let totalJogosConferidos = 0;
  let sena = 0;
  let quina = 0;
  let quadra = 0;
  let custoTotal = 0;
  let retornoTotal = 0;

  batches.forEach(b => {
    custoTotal += b.custoTotal;
    b.jogos.forEach(j => {
      if (j.checked) {
        totalJogosConferidos++;
        if (j.premio === 'SENA') sena++;
        if (j.premio === 'QUINA') quina++;
        if (j.premio === 'QUADRA') quadra++;
        retornoTotal += j.premioEstimadoRecebido || 0;
      }
    });
  });

  return {
    timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    novosConcursos,
    totalBase: stats.totalConcursos,
    primeiroConcurso: stats.primeiroConcurso,
    ultimoConcurso: stats.ultimoConcurso,
    faixaSoma: {
      p15: stats.p15Soma,
      p85: stats.p85Soma,
      media: stats.mediaSoma,
      mediana: stats.medianaSoma,
      min: stats.minSoma,
      max: stats.maxSoma,
      media20: stats.mediaSoma20
    },
    parImparDominante: stats.parImparDominante,
    parImparRecente20: stats.parImparRecente20,
    maioresAtrasos,
    maisQuentes20,
    lotesConferidosAgora,
    weights,
    resumoAcertos: {
      totalJogosConferidos,
      sena,
      quina,
      quadra,
      custoTotal,
      retornoTotal
    }
  };
}
