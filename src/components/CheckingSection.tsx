import React from 'react';
import { Award, CheckCircle2, AlertCircle, Calendar, RefreshCw, DollarSign } from 'lucide-react';
import { WeeklyBatch, Draw } from '../types';
import { checkBatchAgainstDraws } from '../utils/megasena';
import { Volante } from './Volante';

interface CheckingSectionProps {
  batches: WeeklyBatch[];
  draws: Draw[];
  onUpdateBatches: (updated: WeeklyBatch[]) => void;
}

export const CheckingSection: React.FC<CheckingSectionProps> = ({
  batches,
  draws,
  onUpdateBatches
}) => {
  const handleCheckAll = () => {
    const updated = batches.map(batch => {
      const { updatedBets, balancoFinanceiro } = checkBatchAgainstDraws(batch.jogos, draws);
      const allChecked = updatedBets.every(b => b.checked);
      return {
        ...batch,
        jogos: updatedBets,
        conferido: allChecked,
        balancoFinanceiro
      };
    });
    onUpdateBatches(updated);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-2xl">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Award className="w-6 h-6 text-emerald-400" />
            Conferência Automática e Balanço Financeiro
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Verifique seus jogos salvos contra a base oficial de concursos e acompanhe o balanço financeiro.
          </p>
        </div>

        <button
          onClick={handleCheckAll}
          disabled={batches.length === 0 || draws.length === 0}
          className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-sm font-semibold flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
        >
          <RefreshCw className="w-4 h-4" />
          Conferir Todos os Lotes Salvos
        </button>
      </div>

      {batches.length === 0 ? (
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-12 text-center shadow-2xl">
          <Calendar className="w-12 h-12 text-slate-600 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-white mb-2">Nenhum lote de apostas salvo</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Gere jogos na aba principal para salvá-los automaticamente no histórico de conferência.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {batches.map(batch => {
            const matchingDraw = draws.find(d => d.concurso === batch.concursoEsperado);
            return (
              <div key={batch.id} className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-6 border-b border-slate-800">
                  <div>
                    <div className="text-xs text-slate-400">Lote gerado em {batch.dataCriacao}</div>
                    <div className="text-lg font-bold text-white flex items-center gap-3">
                      <span>Concurso Alvo: #{batch.concursoEsperado}</span>
                      <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                        batch.conferido ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-amber-950 text-amber-400 border border-amber-800'
                      }`}>
                        {batch.conferido ? 'Conferido' : 'Aguardando Sorteio'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-sm">
                    <div>
                      <span className="text-slate-400">Custo:</span> <span className="text-white font-bold">R$ {batch.custoTotal},00</span>
                    </div>
                    {batch.balancoFinanceiro !== undefined && batch.conferido && (
                      <div className={`px-3 py-1 rounded-xl border text-xs font-bold ${
                        batch.balancoFinanceiro >= 0 ? 'bg-emerald-950 text-emerald-400 border-emerald-800' : 'bg-rose-950 text-rose-400 border-rose-800'
                      }`}>
                        Balanço: R$ {batch.balancoFinanceiro.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </div>
                    )}
                  </div>
                </div>

                {matchingDraw ? (
                  <div className="mb-6 p-4 bg-slate-950/80 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-400">Resultado Oficial Concurso #{matchingDraw.concurso} ({matchingDraw.data})</div>
                      <div className="flex gap-2 mt-2">
                        {matchingDraw.dezenas.map(n => (
                          <span key={n} className="w-8 h-8 bg-emerald-950 text-emerald-400 border border-emerald-800 font-bold rounded-lg flex items-center justify-center text-xs">
                            {n < 10 ? `0${n}` : n}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mb-6 p-4 bg-slate-950/40 rounded-xl border border-slate-800/60 text-xs text-slate-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    Concurso #{batch.concursoEsperado} ainda não foi encontrado na base de dados carregada para conferência automática.
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {batch.jogos.map((bet, jIdx) => (
                    <div key={bet.id} className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-semibold text-slate-400">Jogo #{jIdx + 1}</span>
                          {bet.checked ? (
                            <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                              bet.premio === 'SENA' ? 'bg-amber-500 text-slate-950' :
                              bet.premio === 'QUINA' ? 'bg-emerald-500 text-white' :
                              bet.premio === 'QUADRA' ? 'bg-teal-600 text-white' :
                              'bg-slate-800 text-slate-400'
                            }`}>
                              {bet.acertos} Acertos ({bet.premio})
                            </span>
                          ) : (
                            <span className="text-xs text-slate-500">Não conferido</span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 mb-3">
                          {bet.dezenas.map(n => {
                            const isHit = matchingDraw?.dezenas.includes(n);
                            return (
                              <span
                                key={n}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold border ${
                                  isHit
                                    ? 'bg-emerald-500 text-white border-emerald-400 shadow-sm shadow-emerald-500/30'
                                    : 'bg-slate-900 text-slate-300 border-slate-800'
                                }`}
                              >
                                {n < 10 ? `0${n}` : n}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {matchingDraw && (
                        <div className="mt-2 pt-2 border-t border-slate-800/60">
                          <Volante dezenas={bet.dezenas} winningDezenas={matchingDraw.dezenas} compact />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
