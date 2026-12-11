import { Draw, GeneratedBet, StatsSummary, FilterLog, WeeklyBatch, RefinementSummary } from '../types';

declare global {
  interface Window {
    XLSX: any;
  }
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

export function calculateStats(draws: Draw[]): StatsSummary {
  const totalConcursos = draws.length;
  if (totalConcursos === 0) {
    return {
      totalConcursos: 0,
      mediaSoma: 0,
      mediaSoma20: 0,
      p15Soma: 0,
      p85Soma: 0,
      frequencias: {},
      freq20: {},
      freq50: {},
      atrasos: {},
      parImparDominante: '--',
      parImparRecente20: '--',
      ultimoConcurso: null,
      primeiroConcurso: null
    };
  }

  // Ensure draws are sorted descending (index 0 = newest)
  const sortedDraws = [...draws].sort((a, b) => b.concurso - a.concurso);

  const frequencias: Record<number, number> = {};
  const freq20: Record<number, number> = {};
  const freq50: Record<number, number> = {};
  const lastSeen: Record<number, number> = {};

  for (let i = 1; i <= 60; i++) {
    frequencias[i] = 0;
    freq20[i] = 0;
    freq50[i] = 0;
    lastSeen[i] = totalConcursos;
  }

  const somas: number[] = [];
  const somas20: number[] = [];
  const parImparCounts: Record<string, number> = { '3P / 3I': 0, '4P / 2I': 0, '2P / 4I': 0, Outros: 0 };
  const parImparCounts20: Record<string, number> = { '3P / 3I': 0, '4P / 2I': 0, '2P / 4I': 0, Outros: 0 };

  sortedDraws.forEach((draw, index) => {
    let soma = 0;
    let pares = 0;
    draw.dezenas.forEach(n => {
      frequencias[n] = (frequencias[n] || 0) + 1;
      if (index < 20) freq20[n] = (freq20[n] || 0) + 1;
      if (index < 50) freq50[n] = (freq50[n] || 0) + 1;
      if (lastSeen[n] === totalConcursos) {
        lastSeen[n] = index;
      }
      soma += n;
      if (n % 2 === 0) pares++;
    });

    somas.push(soma);
    if (index < 20) somas20.push(soma);

    const piKey = `${pares}P / ${6 - pares}I`;
    if (parImparCounts[piKey] !== undefined) {
      parImparCounts[piKey]++;
    } else {
      parImparCounts.Outros++;
    }

    if (index < 20) {
      if (parImparCounts20[piKey] !== undefined) {
        parImparCounts20[piKey]++;
      } else {
        parImparCounts20.Outros++;
      }
    }
  });

  const sortedSomas = [...somas].sort((a, b) => a - b);
  const mediaSoma = Math.round(somas.reduce((a, b) => a + b, 0) / somas.length);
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
    atrasos[i] = lastSeen[i];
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

  return {
    totalConcursos,
    mediaSoma,
    mediaSoma20,
    p15Soma,
    p85Soma,
    frequencias,
    freq20,
    freq50,
    atrasos,
    parImparDominante: getDominant(parImparCounts),
    parImparRecente20: getDominant(parImparCounts20),
    ultimoConcurso: sortedDraws[0],
    primeiroConcurso: sortedDraws[sortedDraws.length - 1]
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

export interface GenerationResult {
  bets: GeneratedBet[];
  filterLog: FilterLog;
}

export function generateFilteredBetsWithLogs(
  existingDraws: Draw[],
  quantity: number,
  nextConcurso: number
): GenerationResult {
  const safeQuantity = Math.min(4, Math.max(1, Math.floor(quantity)));
  const stats = calculateStats(existingDraws);
  const pastDezenasSets = new Set<string>(existingDraws.map(d => d.dezenas.join(',')));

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

    // Weighted Score: Historical Freq + Recent 20 Window + Delay Tension + Center Sum Fit
    let scoreAcc = 0;
    sorted.forEach(n => {
      const normFreqAll = (stats.frequencias[n] || 0) / maxFreqAll;
      const normFreq20 = (stats.freq20[n] || 0) / maxFreq20;
      const normDelay = Math.min((stats.atrasos[n] || 0) / maxDelay, 1);
      scoreAcc += normFreqAll * 4.5 + normFreq20 * 4.0 + normDelay * 4.0;
    });

    // Bonus for proximity to historical/recent sum center and dominant even/odd
    const sumDist = Math.abs(soma - stats.mediaSoma);
    const sumFitBonus = Math.max(0, 12 - sumDist * 0.25);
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

  // Greedy selection with inter-game diversity penalty to avoid repeating numbers across the batch
  const selectedBets: GeneratedBet[] = [];
  const usedNumberCounts: Record<number, number> = {};
  const pool = [...validCandidates];

  while (selectedBets.length < safeQuantity && pool.length > 0) {
    let bestIdx = 0;
    let bestAdjustedScore = -Infinity;

    // Inspect top 250 scored candidates for fast diverse selection
    const searchLimit = Math.min(pool.length, 250);
    for (let j = 0; j < searchLimit; j++) {
      const cand = pool[j];
      let overlapPenalty = 0;
      cand.dezenas.forEach(n => {
        overlapPenalty += (usedNumberCounts[n] || 0) * 14;
      });
      const adjusted = cand.rawScore - overlapPenalty;
      if (adjusted > bestAdjustedScore) {
        bestAdjustedScore = adjusted;
        bestIdx = j;
      }
    }

    const chosen = pool.splice(bestIdx, 1)[0];
    chosen.dezenas.forEach(n => {
      usedNumberCounts[n] = (usedNumberCounts[n] || 0) + 1;
    });

    selectedBets.push({
      id: Math.random().toString(36).substring(2, 9),
      concursoEsperado: nextConcurso,
      dataGeracao: new Date().toLocaleDateString('pt-BR'),
      dezenas: chosen.dezenas,
      score: chosen.rawScore,
      soma: chosen.soma,
      parImpar: chosen.parImpar,
      checked: false
    });
  }

  const filterLog: FilterLog = {
    totalGerados,
    descartadosRepeticao,
    descartadosSoma,
    descartadosParImpar,
    descartadosEspacial,
    candidatosValidos: validCandidates.length,
    selecionadasFinais: selectedBets.length
  };

  return { bets: selectedBets, filterLog };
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
  batches: WeeklyBatch[]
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
    ultimoConcurso: stats.ultimoConcurso,
    faixaSoma: {
      p15: stats.p15Soma,
      p85: stats.p85Soma,
      media: stats.mediaSoma,
      media20: stats.mediaSoma20
    },
    parImparDominante: stats.parImparDominante,
    parImparRecente20: stats.parImparRecente20,
    maioresAtrasos,
    maisQuentes20,
    lotesConferidosAgora,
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
