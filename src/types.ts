export interface Draw {
  concurso: number;
  data: string;
  dezenas: number[]; // sorted ascending, 6 numbers 1-60
  ganhadoresSena?: number;
  rateioSena?: number;
  ganhadoresQuina?: number;
  rateioQuina?: number;
  ganhadoresQuadra?: number;
  rateioQuadra?: number;
  acumulado?: number;
}

export interface DynamicWeights {
  pesoFreqHistorica: number;
  pesoJanela20: number;
  pesoJanela50: number;
  pesoAtraso: number;
  penalidadeSobreposicao: number;
  rigorSoma: number;
  ajusteResumo: string;
  cicloAtualizacao: number;
}

export interface FilterLog {
  totalGerados: number;
  descartadosRepeticao: number;
  descartadosSoma: number;
  descartadosParImpar: number;
  descartadosEspacial: number;
  candidatosValidos: number;
  poolEnviadoIA?: number;
  selecionadasFinais: number;
  baseIntervalo?: {
    inicio: number;
    fim: number;
    total: number;
  };
}

export type GenerationSource = 'Motor + IA Gemini' | 'Motor Estatístico Local';

export interface GenerationMetadata {
  source: GenerationSource;
  diagnostics: string[];
  fallbackReason?: string;
  wasAutoAdjusted?: boolean;
  adjustmentNotice?: string;
  modelUsed?: string;
}

export interface CandidatePoolItem {
  index: number;
  dezenas: number[];
  soma: number;
  parImpar: string;
  score: number;
  acimaDe31?: number;
}

export interface GeneratedBet {
  id: string;
  concursoEsperado: number;
  dataGeracao: string;
  dezenas: number[];
  score: number;
  soma: number;
  parImpar: string; // e.g., "3P / 3I"
  checked?: boolean;
  acertos?: number;
  premio?: 'SENA' | 'QUINA' | 'QUADRA' | 'NENHUM';
  concursoSorteadoReal?: number;
  premioEstimadoRecebido?: number;
}

export interface WeeklyBatch {
  id: string;
  semana: string;
  concursoEsperado: number;
  quantidadeJogos: number;
  custoTotal: number;
  jogos: GeneratedBet[];
  dataCriacao: string;
  conferido: boolean;
  balancoFinanceiro?: number;
  generationSource?: GenerationSource;
  aiDiagnostics?: string[];
}

export type PreferredPlayDay = 'terca' | 'quinta' | 'domingo';

export interface HistoricalAuditMetrics {
  maxSobreposicaoConsecutiva: number;
  sorteiosCom4MaisAcimaDe31: number;
  faixaSomaP15P85: { p15: number; p85: number };
  probabilidadesOficiais: {
    sena: string;
    quina: string;
    quadra: string;
  };
  avisoViesSelecao: string;
}

export interface StatsSummary {
  totalConcursos: number;
  mediaSoma: number;
  medianaSoma: number;
  minSoma: number;
  maxSoma: number;
  mediaSoma20: number;
  p15Soma: number;
  p85Soma: number;
  frequencias: Record<number, number>;
  freq20: Record<number, number>;
  freq50: Record<number, number>;
  atrasos: Record<number, number>;
  parImparDominante: string;
  parImparRecente20: string;
  parImparDistribuicao: Record<string, number>;
  ultimoConcurso: Draw | null;
  primeiroConcurso: Draw | null;
  auditoriaHistorica: HistoricalAuditMetrics;
}

export interface RefinementSummary {
  timestamp: string;
  novosConcursos: number;
  totalBase: number;
  primeiroConcurso: Draw | null;
  ultimoConcurso: Draw | null;
  faixaSoma: { p15: number; p85: number; media: number; mediana: number; min: number; max: number; media20: number };
  parImparDominante: string;
  parImparRecente20: string;
  maioresAtrasos: { dezena: number; atraso: number }[];
  maisQuentes20: { dezena: number; aparicoes: number }[];
  lotesConferidosAgora: number;
  weights: DynamicWeights;
  auditoriaHistorica: HistoricalAuditMetrics;
  resumoAcertos: {
    totalJogosConferidos: number;
    sena: number;
    quina: number;
    quadra: number;
    custoTotal: number;
    retornoTotal: number;
  };
}
