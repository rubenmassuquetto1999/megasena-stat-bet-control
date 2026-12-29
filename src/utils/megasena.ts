import {
  Draw,
  GeneratedBet,
  StatsSummary,
  FilterLog,
  WeeklyBatch,
  RefinementSummary,
  DynamicWeights,
  CandidatePoolItem,
  GenerationMetadata,
  PreferredPlayDay,
  HistoricalAuditMetrics
} from '../types';
import {
  validateAndDiversifySelection,
  countCommonNumbers,
  countNumbersAbove31,
  hasTrivialLinearSequence
} from '../../shared/selectionValidator';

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

function stripWrappingQuotes(str: string): string {
  return str.replace(/^\uFEFF/, '').trim().replace(/^["']+|["']+$/g, '').trim();
}

function normalizeHeaderCell(val: unknown): string {
  return stripWrappingQuotes(String(val ?? ''))
    .replace(/[\r\n\u00A0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parseStrictIntCell(val: unknown): number {
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return NaN;
    const rounded = Math.round(val);
    return Math.abs(val - rounded) < 1e-6 ? rounded : NaN;
  }
  const s = stripWrappingQuotes(String(val ?? ''));
  if (!s) return NaN;
  // Reject obvious dates, currency values, or multi-number strings
  if (/[/\\]/.test(s) || /R\$/i.test(s)) return NaN;
  // Check Portuguese thousands format (e.g. "1.000", "2.810", "3.098") BEFORE decimal-zero format
  if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
    return parseInt(s.replace(/\./g, ''), 10);
  }
  if (/^\d+[.,]0+$/.test(s)) {
    return parseInt(s.split(/[.,]/)[0], 10);
  }
  if (/^\d+$/.test(s)) {
    return parseInt(s, 10);
  }
  const concMatch = s.match(/^(?:#|conc(?:urso)?\s*(?:n[º°o.]?)?\s*)(\d+)$/i);
  if (concMatch) {
    return parseInt(concMatch[1], 10);
  }
  return NaN;
}

function extractSixNumbersFromText(text: string): number[] {
  const tokens = stripWrappingQuotes(text).match(/\d+/g) || [];
  const nums: number[] = [];
  for (const tok of tokens) {
    const n = parseInt(tok, 10);
    if (n >= 1 && n <= 60 && !nums.includes(n)) {
      nums.push(n);
    }
  }
  return nums.length === 6 ? nums : [];
}

function excelSerialToBRDate(serial: number): string {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return '';
  const wholeDays = Math.floor(serial);
  // Excel 1900 leap-year bug compatibility: serial 60 is 1900-02-29, serial >= 61 uses 1899-12-30 epoch
  const epochMs = wholeDays < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
  const dt = new Date(epochMs + wholeDays * 86400000);
  if (isNaN(dt.getTime())) return '';
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = String(dt.getUTCFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

function formatDateCell(rawDate: unknown): string {
  if (rawDate === null || rawDate === undefined) return '';
  if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
    const dd = String(rawDate.getDate()).padStart(2, '0');
    const mm = String(rawDate.getMonth() + 1).padStart(2, '0');
    const yyyy = String(rawDate.getFullYear());
    return `${dd}/${mm}/${yyyy}`;
  }
  if (typeof rawDate === 'number' && Number.isFinite(rawDate)) {
    if (typeof window !== 'undefined' && window.XLSX?.SSF?.parse_date_code) {
      const parsedDate = window.XLSX.SSF.parse_date_code(rawDate);
      if (parsedDate && parsedDate.d && parsedDate.m && parsedDate.y) {
        const dd = String(parsedDate.d).padStart(2, '0');
        const mm = String(parsedDate.m).padStart(2, '0');
        const yyyy = String(parsedDate.y);
        return `${dd}/${mm}/${yyyy}`;
      }
    }
    const converted = excelSerialToBRDate(rawDate);
    if (converted) return converted;
  }
  const str = stripWrappingQuotes(String(rawDate));
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
  }
  const brMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (brMatch) {
    const dd = brMatch[1].padStart(2, '0');
    const mm = brMatch[2].padStart(2, '0');
    const yearRaw = brMatch[3];
    const yyyy =
      yearRaw.length === 2
        ? parseInt(yearRaw, 10) >= 90
          ? `19${yearRaw}`
          : `20${yearRaw}`
        : yearRaw;
    return `${dd}/${mm}/${yyyy}`;
  }
  return str;
}

export interface ParseRowsDiagnostics {
  sheetName?: string;
  headerRowIndex: number;
  headersFound: string[];
  totalRowsScanned: number;
  rejectedConcurso: number;
  rejectedBolas: number;
  validCount: number;
}

export interface ParseRowsResult {
  draws: Draw[];
  diagnostics: ParseRowsDiagnostics;
}

export interface ParseFileResult {
  draws: Draw[];
  diagnosticMessage: string;
  diagnostics: {
    fileName: string;
    inspectedSheets: string[];
    primarySheet: string;
    headersFound: string[];
    totalRowsScanned: number;
    rejectedConcurso: number;
    rejectedBolas: number;
  };
}

function expandWorksheetRange(worksheet: any, XLSX: any): void {
  if (!worksheet || !XLSX?.utils?.decode_cell || !XLSX?.utils?.encode_range) return;
  const cellKeys = Object.keys(worksheet).filter(k => !k.startsWith('!') && /^[A-Z]+\d+$/i.test(k));
  if (cellKeys.length === 0) return;

  let minR = Infinity;
  let minC = Infinity;
  let maxR = -1;
  let maxC = -1;

  if (worksheet['!ref'] && typeof worksheet['!ref'] === 'string') {
    try {
      const existing = XLSX.utils.decode_range(worksheet['!ref']);
      minR = existing.s.r;
      minC = existing.s.c;
      maxR = existing.e.r;
      maxC = existing.e.c;
    } catch {
      // Malformed !ref will be recalculated from populated cell keys
    }
  }

  for (const key of cellKeys) {
    const addr = XLSX.utils.decode_cell(key);
    if (addr.r < minR) minR = addr.r;
    if (addr.c < minC) minC = addr.c;
    if (addr.r > maxR) maxR = addr.r;
    if (addr.c > maxC) maxC = addr.c;
  }

  if (minR <= maxR && minC <= maxC) {
    worksheet['!ref'] = XLSX.utils.encode_range({ s: { r: minR, c: minC }, e: { r: maxR, c: maxC } });
  }
}

function extractWorksheetRows(worksheet: any, XLSX: any, raw = true): any[][] {
  if (!worksheet) return [];
  expandWorksheetRange(worksheet, XLSX);
  return XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw }) as any[][];
}

function formatFailureDiagnosticMessage(params: {
  fileName?: string;
  inspectedSheets: string[];
  primarySheet: string;
  headersFound: string[];
  totalRowsScanned: number;
  rejectedConcurso: number;
  rejectedBolas: number;
}): string {
  const sheetLabel = params.primarySheet
    ? `aba "${params.primarySheet}"`
    : 'planilha/arquivo';
  const allSheetsNote =
    params.inspectedSheets.length > 1
      ? ` (abas encontradas: ${params.inspectedSheets.join(', ')})`
      : '';
  const headersPreview =
    params.headersFound.length > 0
      ? params.headersFound.slice(0, 12).join(', ') + (params.headersFound.length > 12 ? ', ...' : '')
      : 'nenhum cabeçalho compatível identificado';

  return (
    `Nenhum concurso válido encontrado na ${sheetLabel}${allSheetsNote}. ` +
    `Cabeçalhos encontrados: [${headersPreview}]. ` +
    `Linhas analisadas: ${params.totalRowsScanned} | ` +
    `Rejeitadas por Concurso inválido: ${params.rejectedConcurso} | ` +
    `Rejeitadas por Bola1..Bola6 inválidos: ${params.rejectedBolas}.`
  );
}

export function parseXLSXFileWithDiagnostics(file: File): Promise<ParseFileResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const XLSX = window.XLSX;
        if (!XLSX) {
          throw new Error("SheetJS (XLSX) não carregado.");
        }

        const workbook = XLSX.read(data, { type: 'array', cellDates: false });
        const sheetNames: string[] = Array.isArray(workbook.SheetNames) ? workbook.SheetNames : [];

        // Prioritize sheets named "MEGA SENA" / "MEGA-SENA" / containing "MEGA", then fall back to all others
        const normalizeSheet = (n: string) =>
          n.toUpperCase().replace(/[-_\s]+/g, ' ').trim();

        const prioritizedSheets = [
          ...sheetNames.filter(n => normalizeSheet(n) === 'MEGA SENA' || normalizeSheet(n) === 'MEGASENA'),
          ...sheetNames.filter(n => n.toUpperCase().includes('MEGA') && normalizeSheet(n) !== 'MEGA SENA' && normalizeSheet(n) !== 'MEGASENA'),
          ...sheetNames.filter(n => !n.toUpperCase().includes('MEGA'))
        ];

        const sheetDiagnostics: ParseRowsDiagnostics[] = [];

        for (const sheetName of prioritizedSheets) {
          const worksheet = workbook.Sheets[sheetName];
          const jsonData = extractWorksheetRows(worksheet, XLSX, true);
          const rawResult = parseJsonRowsWithDiagnostics(jsonData, sheetName);
          if (rawResult.draws.length > 0) {
            resolve({
              draws: rawResult.draws,
              diagnosticMessage: '',
              diagnostics: {
                fileName: file.name,
                inspectedSheets: sheetNames,
                primarySheet: sheetName,
                headersFound: rawResult.diagnostics.headersFound,
                totalRowsScanned: rawResult.diagnostics.totalRowsScanned,
                rejectedConcurso: rawResult.diagnostics.rejectedConcurso,
                rejectedBolas: rawResult.diagnostics.rejectedBolas
              }
            });
            return;
          }

          // Retry with formatted values (raw: false) in case formulas/custom formats are needed
          const formattedData = extractWorksheetRows(worksheet, XLSX, false);
          const formattedResult = parseJsonRowsWithDiagnostics(formattedData, sheetName);
          if (formattedResult.draws.length > 0) {
            resolve({
              draws: formattedResult.draws,
              diagnosticMessage: '',
              diagnostics: {
                fileName: file.name,
                inspectedSheets: sheetNames,
                primarySheet: sheetName,
                headersFound: formattedResult.diagnostics.headersFound,
                totalRowsScanned: formattedResult.diagnostics.totalRowsScanned,
                rejectedConcurso: formattedResult.diagnostics.rejectedConcurso,
                rejectedBolas: formattedResult.diagnostics.rejectedBolas
              }
            });
            return;
          }

          sheetDiagnostics.push(
            rawResult.diagnostics.totalRowsScanned >= formattedResult.diagnostics.totalRowsScanned
              ? rawResult.diagnostics
              : formattedResult.diagnostics
          );
        }

        // Pick the best sheet diagnostic to explain why 0 draws were extracted
        const bestDiag =
          sheetDiagnostics.find(d => d.headerRowIndex !== -1) ||
          sheetDiagnostics.sort((a, b) => b.totalRowsScanned - a.totalRowsScanned)[0] || {
            sheetName: prioritizedSheets[0] || '',
            headerRowIndex: -1,
            headersFound: [],
            totalRowsScanned: 0,
            rejectedConcurso: 0,
            rejectedBolas: 0,
            validCount: 0
          };

        const summaryDiag = {
          fileName: file.name,
          inspectedSheets: sheetNames,
          primarySheet: bestDiag.sheetName || prioritizedSheets[0] || '',
          headersFound: bestDiag.headersFound,
          totalRowsScanned: bestDiag.totalRowsScanned,
          rejectedConcurso: bestDiag.rejectedConcurso,
          rejectedBolas: bestDiag.rejectedBolas
        };

        resolve({
          draws: [],
          diagnosticMessage: formatFailureDiagnosticMessage(summaryDiag),
          diagnostics: summaryDiag
        });
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsArrayBuffer(file);
  });
}

export async function parseXLSXFile(file: File): Promise<Draw[]> {
  const res = await parseXLSXFileWithDiagnostics(file);
  return res.draws;
}

function matchBallColumnNumber(h: string): { slot: number; isExplicitLabel: boolean } | null {
  const explicitPatterns = [
    /^(?:bola|dezena|dez|numero|num|n|d|b)[\s_.\-:#ºª]*(?:n[º°o.]?[\s_.\-]*)?0*([1-6])(?:[\s_.\-]*[aAoOªº])?$/,
    /^0*([1-6])[\s_.\-]*(?:a|o|ª|º)?[\s_.\-]*(?:bola|dezena|dez|numero|num)$/
  ];
  for (const rx of explicitPatterns) {
    const m = h.match(rx);
    if (m) return { slot: parseInt(m[1], 10), isExplicitLabel: true };
  }
  const bareMatch = h.match(/^0*([1-6])$/);
  if (bareMatch) return { slot: parseInt(bareMatch[1], 10), isExplicitLabel: false };
  return null;
}

function formatRawHeaderLabel(val: unknown): string {
  return stripWrappingQuotes(String(val ?? ''))
    .replace(/[\r\n\u00A0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseJsonRowsWithDiagnostics(rows: any[][], sheetName?: string): ParseRowsResult {
  if (!rows || rows.length === 0) {
    return {
      draws: [],
      diagnostics: {
        sheetName,
        headerRowIndex: -1,
        headersFound: [],
        totalRowsScanned: 0,
        rejectedConcurso: 0,
        rejectedBolas: 0,
        validCount: 0
      }
    };
  }

  // Locate header row dynamically across up to 100 initial rows, tolerating title/notice banners above
  let headerRowIndex = -1;
  let headers: string[] = [];
  let rawHeaders: string[] = [];
  let bestHeaderScore = -1;

  for (let i = 0; i < Math.min(rows.length, 100); i++) {
    const rawRow = rows[i];
    if (!Array.isArray(rawRow) || rawRow.length < 2) continue;
    const row = rawRow.map(normalizeHeaderCell);
    const nonEmptyCount = row.filter(Boolean).length;
    if (nonEmptyCount < 2) continue;

    let concursoScore = 0;
    for (const c of row) {
      if (c === 'concurso' || c === 'conc' || c === 'num concurso' || c === 'numero concurso' || c === 'numero do concurso' || c === 'n concurso' || c === 'no concurso') {
        concursoScore = Math.max(concursoScore, 20);
      } else if (c.startsWith('concurso')) {
        concursoScore = Math.max(concursoScore, 15);
      } else if (c.includes('concurso') && c.length <= 30) {
        concursoScore = Math.max(concursoScore, 6);
      }
    }

    const matchedBallSlots = new Set<number>();
    let explicitBallLabels = 0;
    let hasSingleDezenasCol = false;

    row.forEach(c => {
      const match = matchBallColumnNumber(c);
      if (match !== null) {
        if (!matchedBallSlots.has(match.slot) && match.isExplicitLabel) {
          explicitBallLabels++;
        }
        matchedBallSlots.add(match.slot);
      }
      if (c === 'dezenas' || c === 'dezenas sorteadas' || c === 'numeros' || c === 'resultado' || c === 'bolas') {
        hasSingleDezenasCol = true;
      }
    });

    if (concursoScore > 0 && (matchedBallSlots.size === 6 || hasSingleDezenasCol)) {
      const score =
        concursoScore +
        matchedBallSlots.size * 10 +
        explicitBallLabels * 5 +
        (hasSingleDezenasCol ? 20 : 0) +
        (row.some(c => c.includes('data')) ? 8 : 0);
      if (score > bestHeaderScore) {
        bestHeaderScore = score;
        headerRowIndex = i;
        headers = row;
        rawHeaders = rawRow.map(formatRawHeaderLabel);
      }
      if (concursoScore >= 15 && matchedBallSlots.size === 6 && explicitBallLabels === 6) {
        break;
      }
    } else if (
      bestHeaderScore < 0 &&
      concursoScore > 0 &&
      (matchedBallSlots.size > 0 || row.some(c => c.includes('bola') || c.includes('dezena')))
    ) {
      bestHeaderScore = matchedBallSlots.size;
      headerRowIndex = i;
      headers = row;
      rawHeaders = rawRow.map(formatRawHeaderLabel);
    }
  }

  let concursoIdx = -1;
  let dataIdx = -1;
  let dezenasSingleIdx = -1;
  const ballSlotToIdx = new Map<number, number>();
  let ganhadores6Idx = -1;
  let rateio6Idx = -1;
  let rateio5Idx = -1;
  let rateio4Idx = -1;

  if (headerRowIndex !== -1) {
    // Prefer exact 'concurso' before partial matches
    concursoIdx = headers.findIndex(h => h === 'concurso' || h === 'conc');
    if (concursoIdx === -1) {
      concursoIdx = headers.findIndex(h => h.startsWith('concurso'));
    }
    if (concursoIdx === -1) {
      concursoIdx = headers.findIndex(h => h.includes('concurso'));
    }

    headers.forEach((h, idx) => {
      if (dataIdx === -1 && (h.includes('data') || h === 'sorteio')) {
        dataIdx = idx;
      }
      const match = matchBallColumnNumber(h);
      if (match !== null && !ballSlotToIdx.has(match.slot)) {
        ballSlotToIdx.set(match.slot, idx);
      }
      if (
        dezenasSingleIdx === -1 &&
        (h === 'dezenas' || h === 'dezenas sorteadas' || h === 'numeros' || h === 'resultado' || h === 'bolas')
      ) {
        dezenasSingleIdx = idx;
      }
      if (ganhadores6Idx === -1 && h.includes('ganhadores') && (h.includes('6') || h.includes('sena'))) ganhadores6Idx = idx;
      if (rateio6Idx === -1 && h.includes('rateio') && (h.includes('6') || h.includes('sena'))) rateio6Idx = idx;
      if (rateio5Idx === -1 && h.includes('rateio') && (h.includes('5') || h.includes('quina'))) rateio5Idx = idx;
      if (rateio4Idx === -1 && h.includes('rateio') && (h.includes('4') || h.includes('quadra'))) rateio4Idx = idx;
    });
  }

  const bolaIndices = [1, 2, 3, 4, 5, 6]
    .map(slot => ballSlotToIdx.get(slot))
    .filter((idx): idx is number => idx !== undefined);

  const firstNonEmptyRowLabels =
    rows.find(r => Array.isArray(r) && r.some(cell => formatRawHeaderLabel(cell) !== ''))
      ?.map(formatRawHeaderLabel)
      .filter(Boolean) || [];

  const headersFound =
    headerRowIndex !== -1 ? rawHeaders.filter(Boolean) : firstNonEmptyRowLabels.slice(0, 15);

  const draws: Draw[] = [];
  const startRow = headerRowIndex !== -1 ? headerRowIndex + 1 : 0;

  let totalRowsScanned = 0;
  let rejectedConcurso = 0;
  let rejectedBolas = 0;

  for (let i = startRow; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r) || r.length === 0) continue;

    const hasAnyCellContent = r.some(cell => cell !== null && cell !== undefined && String(cell).trim() !== '');
    if (!hasAnyCellContent) continue;

    totalRowsScanned++;

    let concurso = NaN;
    let data = '';
    let dezenas: number[] = [];

    if (concursoIdx !== -1 && r[concursoIdx] !== undefined) {
      concurso = parseStrictIntCell(r[concursoIdx]);
    }

    if (dataIdx !== -1 && r[dataIdx] !== undefined) {
      data = formatDateCell(r[dataIdx]);
    }

    if (bolaIndices.length === 6) {
      bolaIndices.forEach(bIdx => {
        const val = parseStrictIntCell(r[bIdx]);
        if (!isNaN(val) && val >= 1 && val <= 60 && !dezenas.includes(val)) {
          dezenas.push(val);
        }
      });
    } else if (dezenasSingleIdx !== -1 && r[dezenasSingleIdx] !== undefined) {
      dezenas = extractSixNumbersFromText(String(r[dezenasSingleIdx]));
    } else if (headerRowIndex === -1) {
      // Unheadered text/table fallback: extract contest, date, and 6 unique numbers 1-60
      for (let cIdx = 0; cIdx < r.length; cIdx++) {
        const cellStr = stripWrappingQuotes(String(r[cIdx] ?? ''));
        if (!cellStr) continue;

        if (cIdx === 0 && isNaN(concurso)) {
          const maybeConc = parseStrictIntCell(cellStr);
          if (!isNaN(maybeConc) && maybeConc > 0) {
            concurso = maybeConc;
            continue;
          }
        }

        if (!data && (cellStr.match(/^\d{1,2}\/\d{1,2}\/\d{2,4}$/) || cellStr.match(/^\d{4}-\d{1,2}-\d{1,2}/))) {
          data = formatDateCell(cellStr);
          continue;
        }

        if (dezenas.length === 0) {
          const packed = extractSixNumbersFromText(cellStr);
          if (packed.length === 6 && !/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(cellStr)) {
            dezenas = packed;
            continue;
          }
        }

        if (dezenas.length < 6 && (/^\d{1,2}$/.test(cellStr) || /^\d{1,2}[.,]0+$/.test(cellStr))) {
          const n = parseStrictIntCell(cellStr);
          if (n >= 1 && n <= 60 && !dezenas.includes(n)) {
            dezenas.push(n);
          }
        }
      }
    }

    if (concursoIdx === -1 && isNaN(concurso) && r[0] !== undefined) {
      const firstNum = parseStrictIntCell(r[0]);
      if (!isNaN(firstNum) && firstNum > 0) concurso = firstNum;
    }

    if (isNaN(concurso) || concurso <= 0) {
      rejectedConcurso++;
      continue;
    }

    if (dezenas.length !== 6) {
      rejectedBolas++;
      continue;
    }

    if (!data) data = '--/--/----';

    const sorted = [...dezenas].sort((a, b) => a - b);
    draws.push({
      concurso,
      data,
      dezenas: sorted,
      ganhadoresSena: ganhadores6Idx !== -1 ? (parseStrictIntCell(r[ganhadores6Idx]) || 0) : 0,
      rateioSena: rateio6Idx !== -1 ? parseCurrencyBR(r[rateio6Idx]) : 0,
      rateioQuina: rateio5Idx !== -1 ? parseCurrencyBR(r[rateio5Idx]) : 0,
      rateioQuadra: rateio4Idx !== -1 ? parseCurrencyBR(r[rateio4Idx]) : 0
    });
  }

  // Deduplicate by concurso, sort descending by concurso (latest first)
  const map = new Map<number, Draw>();
  draws.forEach(d => map.set(d.concurso, d));
  const uniqueSortedDraws = Array.from(map.values()).sort((a, b) => b.concurso - a.concurso);

  return {
    draws: uniqueSortedDraws,
    diagnostics: {
      sheetName,
      headerRowIndex,
      headersFound,
      totalRowsScanned,
      rejectedConcurso,
      rejectedBolas,
      validCount: uniqueSortedDraws.length
    }
  };
}

export function parseJsonRows(rows: any[][]): Draw[] {
  return parseJsonRowsWithDiagnostics(rows).draws;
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

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectTextDelimiter(lines: string[]): string | null {
  const sample = lines.slice(0, 5).join('\n');
  const candidates = ['\t', ';', '|', ','];
  let best: string | null = null;
  let bestCount = 0;
  for (const delim of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < sample.length; i++) {
      if (sample[i] === '"') inQuotes = !inQuotes;
      else if (sample[i] === delim && !inQuotes) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : null;
}

function parseHTMLTableRows(htmlText: string): any[][] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const trs = Array.from(doc.querySelectorAll('table tr'));
  return trs
    .map(tr =>
      Array.from(tr.querySelectorAll('th, td')).map(cell => (cell.textContent || '').trim())
    )
    .filter(row => row.length > 0);
}

export function parseDrawsInputWithDiagnostics(rawText: string, sourceName = 'texto/CSV'): ParseRowsResult {
  const cleanText = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return {
      draws: [],
      diagnostics: {
        sheetName: sourceName,
        headerRowIndex: -1,
        headersFound: [],
        totalRowsScanned: 0,
        rejectedConcurso: 0,
        rejectedBolas: 0,
        validCount: 0
      }
    };
  }

  if (/<table[\s>]/i.test(cleanText) && /<tr[\s>]/i.test(cleanText)) {
    const htmlRows = parseHTMLTableRows(cleanText);
    const htmlResult = parseJsonRowsWithDiagnostics(htmlRows, sourceName);
    if (htmlResult.draws.length > 0) return htmlResult;
  }

  const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return {
      draws: [],
      diagnostics: {
        sheetName: sourceName,
        headerRowIndex: -1,
        headersFound: [],
        totalRowsScanned: 0,
        rejectedConcurso: 0,
        rejectedBolas: 0,
        validCount: 0
      }
    };
  }

  const delimiter = detectTextDelimiter(lines);
  const rows = lines.map(line =>
    delimiter ? splitDelimitedLine(line, delimiter) : line.split(/\s+/).map(p => p.trim())
  );
  return parseJsonRowsWithDiagnostics(rows, sourceName);
}

export function parseDrawsInput(rawText: string): Draw[] {
  return parseDrawsInputWithDiagnostics(rawText).draws;
}

export async function parseDrawsFileWithDiagnostics(file: File): Promise<ParseFileResult> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.json')) {
    const text = await file.text();
    const parsed = sanitizeDrawsArray(JSON.parse(text));
    return {
      draws: parsed,
      diagnosticMessage:
        parsed.length > 0
          ? ''
          : `Nenhum concurso válido encontrado no JSON "${file.name}". Verifique se o arquivo contém objetos com "concurso" e "dezenas" (6 números de 1 a 60).`,
      diagnostics: {
        fileName: file.name,
        inspectedSheets: ['JSON'],
        primarySheet: 'JSON',
        headersFound: ['concurso', 'dezenas'],
        totalRowsScanned: 0,
        rejectedConcurso: 0,
        rejectedBolas: 0
      }
    };
  }

  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerName.endsWith('.xlsm') || lowerName.endsWith('.ods')) {
    let xlsxResult: ParseFileResult | null = null;
    try {
      xlsxResult = await parseXLSXFileWithDiagnostics(file);
      if (xlsxResult.draws.length > 0) return xlsxResult;
    } catch (err) {
      // If SheetJS itself wasn't loaded and file is non-ZIP text/HTML, allow text fallback
      const text = await file.text();
      if (!text.startsWith('PK')) {
        const fallback = parseDrawsInputWithDiagnostics(text, file.name);
        if (fallback.draws.length > 0) {
          return {
            draws: fallback.draws,
            diagnosticMessage: '',
            diagnostics: {
              fileName: file.name,
              inspectedSheets: [file.name],
              primarySheet: file.name,
              headersFound: fallback.diagnostics.headersFound,
              totalRowsScanned: fallback.diagnostics.totalRowsScanned,
              rejectedConcurso: fallback.diagnostics.rejectedConcurso,
              rejectedBolas: fallback.diagnostics.rejectedBolas
            }
          };
        }
      }
      throw err;
    }

    // Some .xls exports (like Caixa HTML tables or TSV/CSV renamed .xls) parse cleanly as text/HTML
    const text = await file.text();
    if (!text.startsWith('PK')) {
      const textRes = parseDrawsInputWithDiagnostics(text, file.name);
      if (textRes.draws.length > 0) {
        return {
          draws: textRes.draws,
          diagnosticMessage: '',
          diagnostics: {
            fileName: file.name,
            inspectedSheets: [file.name],
            primarySheet: file.name,
            headersFound: textRes.diagnostics.headersFound,
            totalRowsScanned: textRes.diagnostics.totalRowsScanned,
            rejectedConcurso: textRes.diagnostics.rejectedConcurso,
            rejectedBolas: textRes.diagnostics.rejectedBolas
          }
        };
      }
    }

    if (xlsxResult) return xlsxResult;
  }

  const text = await file.text();
  const textRes = parseDrawsInputWithDiagnostics(text, file.name);
  if (textRes.draws.length > 0) {
    return {
      draws: textRes.draws,
      diagnosticMessage: '',
      diagnostics: {
        fileName: file.name,
        inspectedSheets: [file.name],
        primarySheet: file.name,
        headersFound: textRes.diagnostics.headersFound,
        totalRowsScanned: textRes.diagnostics.totalRowsScanned,
        rejectedConcurso: textRes.diagnostics.rejectedConcurso,
        rejectedBolas: textRes.diagnostics.rejectedBolas
      }
    };
  }

  if (typeof window !== 'undefined' && window.XLSX) {
    try {
      const workbook = window.XLSX.read(text, { type: 'string' });
      for (const sheetName of workbook.SheetNames || []) {
        const rows = extractWorksheetRows(workbook.Sheets[sheetName], window.XLSX, true);
        const parsed = parseJsonRowsWithDiagnostics(rows, sheetName);
        if (parsed.draws.length > 0) {
          return {
            draws: parsed.draws,
            diagnosticMessage: '',
            diagnostics: {
              fileName: file.name,
              inspectedSheets: workbook.SheetNames || [sheetName],
              primarySheet: sheetName,
              headersFound: parsed.diagnostics.headersFound,
              totalRowsScanned: parsed.diagnostics.totalRowsScanned,
              rejectedConcurso: parsed.diagnostics.rejectedConcurso,
              rejectedBolas: parsed.diagnostics.rejectedBolas
            }
          };
        }
      }
    } catch {
      // Keep text diagnostic below
    }
  }

  const summaryDiag = {
    fileName: file.name,
    inspectedSheets: [file.name],
    primarySheet: file.name,
    headersFound: textRes.diagnostics.headersFound,
    totalRowsScanned: textRes.diagnostics.totalRowsScanned,
    rejectedConcurso: textRes.diagnostics.rejectedConcurso,
    rejectedBolas: textRes.diagnostics.rejectedBolas
  };

  return {
    draws: [],
    diagnosticMessage: formatFailureDiagnosticMessage(summaryDiag),
    diagnostics: summaryDiag
  };
}

export async function parseDrawsFile(file: File): Promise<Draw[]> {
  const res = await parseDrawsFileWithDiagnostics(file);
  return res.draws;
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

const OFFICIAL_ODDS_SUMMARY = {
  sena: '1 em 50.063.860',
  quina: '1 em 154.518',
  quadra: '1 em 2.332'
} as const;

const SELECTION_BIAS_DISCLAIMER =
  'Testes históricos e correções de múltiplos testes (viés de seleção) têm caráter estritamente descritivo e não aumentam a chance real de acerto (Sena: 1 em 50.063.860, Quina: 1 em 154.518, Quadra: 1 em 2.332 na aposta simples).';

function createEmptyAuditMetrics(): HistoricalAuditMetrics {
  return {
    maxSobreposicaoConsecutiva: 0,
    sorteiosCom4MaisAcimaDe31: 0,
    faixaSomaP15P85: { p15: 0, p85: 0 },
    probabilidadesOficiais: { ...OFFICIAL_ODDS_SUMMARY },
    avisoViesSelecao: SELECTION_BIAS_DISCLAIMER
  };
}

export interface RecommendedPlayDayInfo {
  preferredDay: PreferredPlayDay;
  preferredDayLabel: string;
  operationalNote: string;
  isMegaDaViradaWindow: boolean;
  specialWindowTitle?: string;
  specialWindowDetail?: string;
  equalOddsDisclaimer: string;
}

const PLAY_DAY_LABELS: Record<PreferredPlayDay, string> = {
  terca: 'Terça-feira',
  quinta: 'Quinta-feira',
  domingo: 'Domingo'
};

export function getRecommendedPlayDayInfo(
  preferredDay: PreferredPlayDay,
  referenceDate: Date = new Date()
): RecommendedPlayDayInfo {
  const month = referenceDate.getMonth(); // 0-indexed (11 = December)
  const day = referenceDate.getDate();
  const isMegaDaViradaWindow = month === 11 && day >= 15;
  const preferredDayLabel = PLAY_DAY_LABELS[preferredDay] || 'Quinta-feira';

  const operationalNote =
    preferredDay === 'domingo'
      ? 'Fluxo configurado para domingo: ideal para revisar a base semanal com calma antes dos concursos da semana.'
      : preferredDay === 'terca'
      ? 'Fluxo configurado para terça-feira: alinhado ao fechamento de início de semana para manter disciplina de orçamento.'
      : 'Fluxo configurado para quinta-feira: bom ponto de controle no meio da semana para atualizar a planilha e registrar o lote.';

  return {
    preferredDay,
    preferredDayLabel,
    operationalNote,
    isMegaDaViradaWindow,
    specialWindowTitle: isMegaDaViradaWindow
      ? 'Janela Especial: Mega da Virada (sorteio em 1º de janeiro)'
      : undefined,
    specialWindowDetail: isMegaDaViradaWindow
      ? 'Últimas semanas de dezembro detectadas: o concurso especial da Mega da Virada ocorre em 1º de janeiro. Antecipe a conferência do seu orçamento semanal antes do encerramento das apostas.'
      : undefined,
    equalOddsDisclaimer:
      'A probabilidade matemática do sorteio é rigorosamente idêntica em qualquer dia da semana (1 em 50.063.860 na aposta simples).'
  };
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
      primeiroConcurso: null,
      auditoriaHistorica: createEmptyAuditMetrics()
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

  let maxSobreposicaoConsecutiva = 0;
  let sorteiosCom4MaisAcimaDe31 = 0;

  sortedAsc.forEach((draw, index) => {
    pastDezenasSets.add(draw.dezenas.join(','));
    if (index > 0) {
      const overlap = countCommonNumbers(sortedAsc[index - 1].dezenas, draw.dezenas);
      if (overlap > maxSobreposicaoConsecutiva) {
        maxSobreposicaoConsecutiva = overlap;
      }
    }
    if (countNumbersAbove31(draw.dezenas) >= 4) {
      sorteiosCom4MaisAcimaDe31++;
    }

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

  const auditoriaHistorica: HistoricalAuditMetrics = {
    maxSobreposicaoConsecutiva,
    sorteiosCom4MaisAcimaDe31,
    faixaSomaP15P85: { p15: p15Soma, p85: p85Soma },
    probabilidadesOficiais: { ...OFFICIAL_ODDS_SUMMARY },
    avisoViesSelecao: SELECTION_BIAS_DISCLAIMER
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
    primeiroConcurso: sortedAsc[0],
    auditoriaHistorica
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

export function computeAntiCalendarDiversityBonus(dezenas: number[]): {
  bonus: number;
  above31Count: number;
  hasLinearPattern: boolean;
} {
  const above31Count = countNumbersAbove31(dezenas);
  const hasLinearPattern = hasTrivialLinearSequence(dezenas);

  // Light bonus for covering numbers above 31 (avoiding 1-31 calendar concentration)
  // Does not alter real draw probability; only organizes diversity criteria.
  let bonus = 0;
  if (above31Count >= 2 && above31Count <= 4) {
    bonus += 3;
  } else if (above31Count === 1 || above31Count >= 5) {
    bonus += 1.5;
  } else {
    bonus -= 2.5;
  }

  bonus += hasLinearPattern ? -3 : 1;

  return { bonus, above31Count, hasLinearPattern };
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
    acimaDe31: number;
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
    const { bonus: antiCalendarBonus, above31Count } = computeAntiCalendarDiversityBonus(sorted);

    const rawScore = Math.min(
      99,
      Math.max(55, Math.round(scoreAcc + sumFitBonus + piBonus + antiCalendarBonus))
    );

    validCandidates.push({
      dezenas: sorted,
      soma,
      parImpar: piKey,
      rawScore,
      acimaDe31: above31Count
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
      let newAbove31 = 0;
      cand.dezenas.forEach(n => {
        overlap += (usedInPool[n] || 0) * 3;
        if (n > 31 && !usedInPool[n]) {
          newAbove31 += 0.6;
        }
      });
      const adjusted = cand.rawScore - overlap + Math.min(2, newAbove31);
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
      score: picked.rawScore,
      acimaDe31: picked.acimaDe31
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
  const today = new Date().toLocaleDateString('pt-BR');

  // Defensive guarantee: ensure final output always has exact safeQuantity valid & diverse bets
  if (bets.length < safeQuantity) {
    const seenKeys = new Set<string>(bets.map(b => b.dezenas.join(',')));
    let attempts = 0;
    while (bets.length < safeQuantity && attempts < 4000) {
      attempts++;
      const strictFilters = attempts <= 2500;
      const candidate = pickRandomCombination().sort((a, b) => a - b);
      const key = candidate.join(',');
      if (seenKeys.has(key) || historicalDrawsSet.has(key)) continue;

      const soma = candidate.reduce((a, b) => a + b, 0);
      const pares = candidate.filter(n => n % 2 === 0).length;
      const piKey = `${pares}P / ${6 - pares}I`;

      if (strictFilters) {
        if (stats.p85Soma > stats.p15Soma && (soma < stats.p15Soma || soma > stats.p85Soma)) continue;
        if (piKey !== '3P / 3I' && piKey !== '4P / 2I' && piKey !== '2P / 4I') continue;
        if (!passesSpatialFilter(candidate)) continue;
      }

      const sharesTooMany = bets.some(existing => countCommonNumbers(candidate, existing.dezenas) > 2);
      if (sharesTooMany) continue;

      const { bonus, above31Count } = computeAntiCalendarDiversityBonus(candidate);
      if (strictFilters && above31Count === 0 && attempts < 1800) continue;

      seenKeys.add(key);
      bets.push({
        id: Math.random().toString(36).substring(2, 9),
        concursoEsperado: nextConcurso,
        dataGeracao: today,
        dezenas: candidate,
        score: Math.min(99, Math.max(60, Math.round(74 + bonus))),
        soma,
        parImpar: piKey,
        checked: false
      });
    }
  }

  const uniqueAbove31 = new Set(bets.flatMap(b => b.dezenas.filter(n => n > 31))).size;
  const diagnostics = [
    `Faixa de soma P15–P85 (${stats.p15Soma} a ${stats.p85Soma}) e paridade (${stats.parImparDominante}) sobre ${stats.totalConcursos} concurso(s).`,
    `Diversidade além de 1–31: ${uniqueAbove31} dezena(s) distintas acima de 31 no lote, evitando concentração em datas de calendário ou sequências lineares.`,
    `Trava de até 2 dezenas em comum entre os ${bets.length} jogo(s) (probabilidade real mantida em 1 em 50.063.860 por aposta simples).`
  ];

  return {
    bets,
    metadata: {
      source: 'Motor Estatístico Local',
      diagnostics,
      fallbackReason,
      wasAutoAdjusted: false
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
    auditoriaHistorica: stats.auditoriaHistorica,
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
