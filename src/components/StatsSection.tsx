import React from 'react';
import { BarChart3, Shield, TrendingUp, Hash, PieChart, AlertTriangle } from 'lucide-react';
import { Draw } from '../types';
import { calculateStats } from '../utils/megasena';

interface StatsSectionProps {
  draws: Draw[];
}

export const StatsSection: React.FC<StatsSectionProps> = ({ draws }) => {
  const stats = calculateStats(draws);

  const sortedFreq = Object.entries(stats.frequencias)
    .map(([num, count]) => ({ num: parseInt(num, 10), count }))
    .sort((a, b) => b.count - a.count);

  const top10 = sortedFreq.slice(0, 10);
  const bottom10 = sortedFreq.slice(-10).reverse();

  const piOrder = ['3P / 3I', '4P / 2I', '2P / 4I', 'Outros'];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <Hash className="w-4 h-4 text-emerald-400" /> Série Histórica Completa
          </div>
          <div className="text-2xl font-extrabold text-white">{stats.totalConcursos}</div>
          <div className="text-xs text-emerald-400 mt-1 font-medium">
            {stats.totalConcursos > 0 && stats.primeiroConcurso && stats.ultimoConcurso
              ? `Base completa: #${stats.primeiroConcurso.concurso} ao #${stats.ultimoConcurso.concurso}`
              : 'Aguardando upload .xlsx'}
          </div>
        </div>

        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-teal-400" /> Soma (Série Completa)
          </div>
          <div className="text-2xl font-extrabold text-white">
            {stats.totalConcursos > 0 ? `${stats.mediaSoma}` : '--'}
            {stats.totalConcursos > 0 && (
              <span className="text-xs font-normal text-slate-400 ml-1.5">(Mediana {stats.medianaSoma})</span>
            )}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {stats.totalConcursos > 0
              ? `P15–P85: ${stats.p15Soma}–${stats.p85Soma} • Mín/Máx: ${stats.minSoma}–${stats.maxSoma}`
              : 'Aguardando base'}
          </div>
        </div>

        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <PieChart className="w-4 h-4 text-amber-400" /> Par / Ímpar Dominante
          </div>
          <div className="text-2xl font-extrabold text-white">{stats.parImparDominante}</div>
          <div className="text-xs text-slate-500 mt-1">
            {stats.totalConcursos > 0 ? `Recente (20): ${stats.parImparRecente20}` : 'Equilíbrio estatístico padrão'}
          </div>
        </div>

        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-emerald-400" /> Status da Base
          </div>
          <div className={`text-2xl font-extrabold ${stats.totalConcursos > 0 ? 'text-emerald-400' : 'text-slate-500'}`}>
            {stats.totalConcursos > 0 ? 'Ativa (100%)' : 'Vazia'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {stats.totalConcursos > 0 ? 'Varredura integral do histórico' : 'Aguardando upload .xlsx'}
          </div>
        </div>
      </div>

      {stats.totalConcursos === 0 ? (
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-12 text-center shadow-2xl">
          <BarChart3 className="w-12 h-12 text-slate-600 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-white mb-2">Nenhuma estatística disponível</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Aguardando upload da planilha Mega-Sena.xlsx para calcular frequências, atrasos e percentis de 100% da base.
          </p>
        </div>
      ) : (
        <>
          {/* Descriptive Historical Audit Metrics (no prediction claim) */}
          <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Shield className="w-5 h-5 text-teal-400" />
                Métricas Descritivas de Auditoria Histórica (#{stats.primeiroConcurso?.concurso} ao #{stats.ultimoConcurso?.concurso})
              </h3>
              <span className="text-xs text-slate-400">
                Referência estritamente descritiva — sem previsão
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div className="text-xs text-slate-400">Sobreposição Máx. Consecutiva</div>
                <div className="text-lg font-extrabold text-white mt-0.5">
                  {stats.auditoriaHistorica.maxSobreposicaoConsecutiva} <span className="text-xs font-normal text-slate-400">dezena(s)</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Máximo observado entre sorteios seguidos</div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div className="text-xs text-slate-400">Sorteios com 4+ Dezenas &gt;31</div>
                <div className="text-lg font-extrabold text-teal-300 mt-0.5">
                  {stats.auditoriaHistorica.sorteiosCom4MaisAcimaDe31}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({((stats.auditoriaHistorica.sorteiosCom4MaisAcimaDe31 / stats.totalConcursos) * 100).toFixed(1)}%)
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Concentração na metade superior (32–60)</div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div className="text-xs text-slate-400">Distribuição de Soma (P15–P85)</div>
                <div className="text-lg font-extrabold text-white mt-0.5">
                  {stats.auditoriaHistorica.faixaSomaP15P85.p15} – {stats.auditoriaHistorica.faixaSomaP15P85.p85}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Intervalo central histórico (70% dos sorteios)</div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                <div className="text-xs text-slate-400">Probabilidades Reais (6 dezenas)</div>
                <div className="text-xs font-semibold text-slate-200 mt-1 space-y-0.5">
                  <div>Sena: <span className="text-emerald-400">{stats.auditoriaHistorica.probabilidadesOficiais.sena}</span></div>
                  <div>Quina: <span className="text-teal-300">{stats.auditoriaHistorica.probabilidadesOficiais.quina}</span> • Quadra: <span className="text-amber-300">{stats.auditoriaHistorica.probabilidadesOficiais.quadra}</span></div>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-400 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
              {stats.auditoriaHistorica.avisoViesSelecao}
            </p>
          </div>

          {/* Historical Even/Odd Distribution Breakdown */}
          <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-xl">
            <h3 className="text-base font-bold text-white flex items-center gap-2 mb-4">
              <PieChart className="w-5 h-5 text-amber-400" />
              Distribuição Histórica Par / Ímpar (#{stats.primeiroConcurso?.concurso} ao #{stats.ultimoConcurso?.concurso})
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {piOrder.map(label => {
                const count = stats.parImparDistribuicao[label] || 0;
                const pct = ((count / stats.totalConcursos) * 100).toFixed(1);
                return (
                  <div key={label} className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                    <div className="text-xs text-slate-400">{label}</div>
                    <div className="text-lg font-extrabold text-white mt-0.5">{pct}%</div>
                    <div className="text-xs text-slate-500">{count} sorteios</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Top 10 Frequent */}
            <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-xl">
              <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
                <BarChart3 className="w-5 h-5 text-emerald-400" />
                Dezenas Mais Frequentes (Série Completa)
              </h3>

              <div className="space-y-2.5">
                {top10.map(item => (
                  <div key={item.num} className="flex items-center justify-between bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 bg-emerald-950 text-emerald-400 border border-emerald-800 font-bold rounded-lg flex items-center justify-center text-xs">
                        {item.num < 10 ? `0${item.num}` : item.num}
                      </span>
                      <span className="text-sm font-medium text-slate-200">Dezena {item.num}</span>
                    </div>
                    <div className="text-xs text-slate-400 font-semibold">{item.count} saídas</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Top 10 Delayed / Atrasadas */}
            <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-xl">
              <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
                <TrendingUp className="w-5 h-5 text-amber-400" />
                Dezenas Mais Atrasadas (Até #{stats.ultimoConcurso?.concurso})
              </h3>

              <div className="space-y-2.5">
                {bottom10.map(item => (
                  <div key={item.num} className="flex items-center justify-between bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 bg-amber-950 text-amber-400 border border-amber-800 font-bold rounded-lg flex items-center justify-center text-xs">
                        {item.num < 10 ? `0${item.num}` : item.num}
                      </span>
                      <span className="text-sm font-medium text-slate-200">Dezena {item.num}</span>
                    </div>
                    <div className="text-xs text-amber-400 font-semibold">{stats.atrasos[item.num] || 0} concursos sem sair</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Disclaimer Footer */}
      <div className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-5 flex items-start gap-4 text-slate-400 text-xs">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-300">Aviso Legal e Científico:</span> Sorteios lotéricos são eventos aleatórios independentes. Este aplicativo tem fins estritamente educacionais e de estudo de dados históricos, filtragem combinatória avançada e controle financeiro de apostas, sem garantia de acertos.
        </div>
      </div>
    </div>
  );
};
