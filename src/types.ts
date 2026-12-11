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

export interface FilterLog {
  totalGerados: number;
  descartadosRepeticao: number;
  descartadosSoma: number;
  descartadosParImpar: number;
  descartadosEspacial: number;
  candidatosValidos: number;
  selecionadasFinais: number;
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
}

export interface StatsSummary {
  totalConcursos: number;
  mediaSoma: number;
  mediaSoma20: number;
  p15Soma: number;
  p85Soma: number;
  frequencias: Record<number, number>;
  freq20: Record<number, number>;
  freq50: Record<number, number>;
  atrasos: Record<number, number>;
  parImparDominante: string;
  parImparRecente20: string;
  ultimoConcurso: Draw | null;
  primeiroConcurso: Draw | null;
}

export interface RefinementSummary {
  timestamp: string;
  novosConcursos: number;
  totalBase: number;
  ultimoConcurso: Draw | null;
  faixaSoma: { p15: number; p85: number; media: number; media20: number };
  parImparDominante: string;
  parImparRecente20: string;
  maioresAtrasos: { dezena: number; atraso: number }[];
  maisQuentes20: { dezena: number; aparicoes: number }[];
  lotesConferidosAgora: number;
  resumoAcertos: {
    totalJogosConferidos: number;
    sena: number;
    quina: number;
    quadra: number;
    custoTotal: number;
    retornoTotal: number;
  };
}
