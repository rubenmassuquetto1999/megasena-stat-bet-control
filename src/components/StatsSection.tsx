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

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <Hash className="w-4 h-4 text-emerald-400" /> Total de Concursos
          </div>
          <div className="text-2xl font-extrabold text-white">{stats.totalConcursos}</div>
        </div>

        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-teal-400" /> Média Histórica da Soma
          </div>
          <div className="text-2xl font-extrabold text-white">
            {stats.totalConcursos > 0 ? stats.mediaSoma : '--'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {stats.totalConcursos > 0 ? `Faixa P15-P85: ${stats.p15Soma} - ${stats.p85Soma}` : 'Aguardando base'}
          </div>
        </div>

        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <PieChart className="w-4 h-4 text-amber-400" /> Par / Ímpar Dominante
          </div>
          <div className="text-2xl font-extrabold text-white">{stats.parImparDominante}</div>
          <div className="text-xs text-slate-500 mt-1">Equilíbrio estatístico padrão</div>
        </div>

        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-xl">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-emerald-400" /> Status da Base
          </div>
          <div className={`text-2xl font-extrabold ${stats.totalConcursos > 0 ? 'text-emerald-400' : 'text-slate-500'}`}>
            {stats.totalConcursos > 0 ? 'Ativa' : 'Vazia'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {stats.totalConcursos > 0 ? 'Filtros combinatórios ativos' : 'Aguardando upload .xlsx'}
          </div>
        </div>
      </div>

      {stats.totalConcursos === 0 ? (
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-12 text-center shadow-2xl">
          <BarChart3 className="w-12 h-12 text-slate-600 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-white mb-2">Nenhuma estatística disponível</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Aguardando upload da planilha Mega-Sena.xlsx na aba "Histórico & Upload" para calcular frequências, atrasos e percentis.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Top 10 Frequent */}
          <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-xl">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
              <BarChart3 className="w-5 h-5 text-emerald-400" />
              Dezenas Mais Frequentes (Quentes)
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
              Dezenas Mais Atrasadas (Frias)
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
      )}

      {/* Disclaimer Footer */}
      <div className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-5 flex items-start gap-4 text-slate-400 text-xs">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-300">Aviso Legal e Científico:</span> Sorteios lotéricos são eventos aleatórios independentes. Este aplicativo tem fins estritamente educacionais e de estudo de dados históricos, filtragem combinatória avançada e controle financeiro de apostas.
        </div>
      </div>
    </div>
  );
};
