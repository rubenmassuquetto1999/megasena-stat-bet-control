import React, { useState } from 'react';
import { FileSpreadsheet, CheckCircle2, AlertCircle, RefreshCw, ArrowRight, Flame, Clock, Award, Trash2 } from 'lucide-react';
import { Draw, RefinementSummary } from '../types';
import { parseXLSXFile, parseDrawsInput, mergeDraws, sanitizeDrawsArray } from '../utils/megasena';

interface QuickUploadStepProps {
  draws: Draw[];
  refinementSummary: RefinementSummary | null;
  onImportDraws: (merged: Draw[], addedCount: number) => void;
  onOpenFullUpload: () => void;
  onClearHistory: () => void;
}

export const QuickUploadStep: React.FC<QuickUploadStepProps> = ({
  draws,
  refinementSummary,
  onImportDraws,
  onOpenFullUpload,
  onClearHistory
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsLoading(true);
    setFeedback(null);
    setConfirmReset(false);

    try {
      let incoming: Draw[] = [];
      if (file.name.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        incoming = sanitizeDrawsArray(parsed);
      } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        incoming = await parseXLSXFile(file);
      } else {
        const text = await file.text();
        incoming = parseDrawsInput(text);
      }

      if (incoming.length > 0) {
        const { merged, addedCount } = mergeDraws(draws, incoming);
        onImportDraws(merged, addedCount);
        setFeedback({
          text:
            addedCount > 0
              ? `${addedCount} concurso(s) novo(s) adicionado(s)! Total na base: ${merged.length}.`
              : `Arquivo processado: nenhum concurso inédito encontrado (base atualizada com ${merged.length} concursos).`,
          type: 'success'
        });
      } else {
        setFeedback({
          text: 'Nenhum concurso válido encontrado. Verifique se o arquivo possui colunas Concurso e Bola1..Bola6.',
          type: 'error'
        });
      }
    } catch {
      setFeedback({ text: 'Erro ao ler o arquivo selecionado.', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-2xl space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1">
            Passo 1 — Base Semanal
          </div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            Upload da Planilha Atualizada
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Envie <span className="text-slate-200 font-medium">Mega-Sena.xlsx</span> (aba MEGA SENA), <span className="text-slate-200 font-medium">.csv</span> ou <span className="text-slate-200 font-medium">.txt</span>. Novos concursos são mesclados sem duplicar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20 transition-all">
            <FileSpreadsheet className="w-4 h-4" />
            {isLoading ? 'Processando...' : 'Enviar Planilha (.xlsx / .csv)'}
            <input type="file" accept=".xlsx,.xls,.csv,.txt,.json" onChange={handleFile} className="hidden" />
          </label>

          <button
            type="button"
            onClick={onOpenFullUpload}
            className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-all cursor-pointer"
          >
            Colar / Backup <ArrowRight className="w-3.5 h-3.5" />
          </button>

          {draws.length > 0 && !confirmReset && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3 py-2.5 bg-rose-950/40 hover:bg-rose-950/70 text-rose-300 border border-rose-900/50 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
              title="Zerar base e histórico"
            >
              <Trash2 className="w-3.5 h-3.5" /> Zerar
            </button>
          )}

          {confirmReset && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmReset(false);
                  setFeedback(null);
                }}
                className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Confirmar Zerar
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl flex items-center gap-2.5 border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {draws.length === 0 ? (
        <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl text-xs text-slate-400 flex items-center justify-between">
          <span>Base zerada: <strong className="text-white">0 concursos</strong> carregados. Aguardando upload da planilha oficial.</span>
        </div>
      ) : (
        refinementSummary && (
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-400 uppercase tracking-wider">
                <RefreshCw className="w-4 h-4" />
                Resumo do Refinamento Estatístico (100% da Base)
              </div>
              <div className="text-xs text-slate-400">
                Base completa:{' '}
                <strong className="text-white">
                  #{refinementSummary.primeiroConcurso?.concurso ?? 1} ao #{refinementSummary.ultimoConcurso?.concurso ?? refinementSummary.totalBase}
                </strong>{' '}
                ({refinementSummary.totalBase} concursos)
                {refinementSummary.novosConcursos > 0 && (
                  <span className="ml-2 px-2 py-0.5 bg-emerald-950 text-emerald-400 border border-emerald-700/50 rounded-md font-semibold">
                    +{refinementSummary.novosConcursos} novo(s)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {/* Último Concurso */}
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                <div className="text-slate-400 mb-1">Último Concurso Registrado</div>
                {refinementSummary.ultimoConcurso && (
                  <>
                    <div className="text-white font-bold">
                      #{refinementSummary.ultimoConcurso.concurso}{' '}
                      <span className="text-slate-400 font-normal">({refinementSummary.ultimoConcurso.data})</span>
                    </div>
                    <div className="flex gap-1 mt-1.5 flex-wrap">
                      {refinementSummary.ultimoConcurso.dezenas.map(n => (
                        <span key={n} className="px-1.5 py-0.5 bg-slate-800 text-emerald-400 font-bold rounded">
                          {n < 10 ? `0${n}` : n}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Faixa de Soma & Par/Impar */}
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                <div className="text-slate-400 mb-1">Série Completa (P15–P85)</div>
                <div className="text-white font-bold">
                  Soma: {refinementSummary.faixaSoma.p15} a {refinementSummary.faixaSoma.p85}
                </div>
                <div className="text-slate-400 mt-1">
                  Média: {refinementSummary.faixaSoma.media} • Mediana: {refinementSummary.faixaSoma.mediana}
                </div>
                <div className="text-slate-500 mt-0.5">
                  Amplitude: {refinementSummary.faixaSoma.min} a {refinementSummary.faixaSoma.max} • {refinementSummary.parImparDominante}
                </div>
              </div>

              {/* Maior Atraso & Quentes */}
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                <div className="text-slate-400 mb-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-400" /> Maior Atraso / <Flame className="w-3.5 h-3.5 text-emerald-400" /> Recentes (20)
                </div>
                <div className="text-amber-300 font-semibold">
                  Atrasadas:{' '}
                  {refinementSummary.maioresAtrasos
                    .slice(0, 4)
                    .map(x => `${x.dezena < 10 ? `0${x.dezena}` : x.dezena}(${x.atraso})`)
                    .join(', ')}
                </div>
                <div className="text-emerald-300 font-semibold mt-1">
                  Quentes 20:{' '}
                  {refinementSummary.maisQuentes20
                    .slice(0, 4)
                    .map(x => `${x.dezena < 10 ? `0${x.dezena}` : x.dezena}(${x.aparicoes}x)`)
                    .join(', ')}
                </div>
              </div>

              {/* Conferência dos Anteriores */}
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                <div className="text-slate-400 mb-1 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-emerald-400" /> Conferência Acumulada
                </div>
                {refinementSummary.resumoAcertos.totalJogosConferidos === 0 ? (
                  <div className="text-slate-500 mt-1">Nenhum lote anterior conferido ainda.</div>
                ) : (
                  <>
                    <div className="text-white font-bold">
                      {refinementSummary.resumoAcertos.totalJogosConferidos} jogo(s) conferido(s)
                    </div>
                    <div className="text-emerald-400 mt-1">
                      Quadra: {refinementSummary.resumoAcertos.quadra} • Quina: {refinementSummary.resumoAcertos.quina} • Sena: {refinementSummary.resumoAcertos.sena}
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Custo: R$ {refinementSummary.resumoAcertos.custoTotal},00
                    </div>
                  </>
                )}
              </div>
            </div>

            {refinementSummary.weights && (
              <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="text-slate-300">
                  <span className="text-teal-400 font-semibold">Autoajuste (Ciclo #{refinementSummary.weights.cicloAtualizacao}):</span>{' '}
                  {refinementSummary.weights.ajusteResumo}
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-400 shrink-0">
                  <span>Hist: {refinementSummary.weights.pesoFreqHistorica}</span>
                  <span>•</span>
                  <span>20c: {refinementSummary.weights.pesoJanela20}</span>
                  <span>•</span>
                  <span>50c: {refinementSummary.weights.pesoJanela50}</span>
                  <span>•</span>
                  <span>Atraso: {refinementSummary.weights.pesoAtraso}</span>
                </div>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
};
