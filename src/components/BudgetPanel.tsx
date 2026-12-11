import React from 'react';
import { DollarSign, ShieldCheck, Zap, AlertCircle } from 'lucide-react';

interface BudgetPanelProps {
  selectedCount: number;
  onSelectCount: (count: number) => void;
  onGenerate: () => void;
  isGenerating: boolean;
  totalConcursos: number;
  nextConcurso: number | null;
}

export const BudgetPanel: React.FC<BudgetPanelProps> = ({
  selectedCount,
  onSelectCount,
  onGenerate,
  isGenerating,
  totalConcursos,
  nextConcurso
}) => {
  const options = [
    { count: 1, weekly: 6, monthly: 24, label: "1 jogo/semana" },
    { count: 2, weekly: 12, monthly: 48, label: "2 jogos/semana" },
    { count: 3, weekly: 18, monthly: 72, label: "3 jogos/semana" },
    { count: 4, weekly: 24, monthly: 96, label: "4 jogos/semana" },
  ];

  const currentOpt = options.find(o => o.count === selectedCount) || options[0];

  return (
    <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-2xl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1">
            Passo 2 — Escala Semanal e Orçamento
          </div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-emerald-400" />
            Quantidade de Jogos (R$ 6,00 / aposta simples)
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Selecione entre 1 e 4 jogos por semana. O teto mensal acompanha automaticamente a escala escolhida.
          </p>
        </div>

        <div className="flex items-center gap-3 bg-slate-950/60 px-4 py-2.5 rounded-xl border border-slate-800">
          <ShieldCheck className="w-5 h-5 text-amber-400" />
          <div className="text-xs">
            <div className="text-slate-400">Próximo Concurso Alvo</div>
            <div className="text-white font-semibold">
              {nextConcurso ? `#${nextConcurso}` : 'Aguardando base'}
            </div>
          </div>
        </div>
      </div>

      {totalConcursos === 0 && (
        <div className="mb-5 p-4 bg-amber-950/40 border border-amber-500/50 rounded-xl flex items-center gap-3 text-amber-300 text-sm">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
          <span>Geração bloqueada: carregue a planilha oficial no Passo 1 antes de gerar os jogos.</span>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        {options.map(opt => {
          const isSelected = selectedCount === opt.count;
          return (
            <button
              key={opt.count}
              type="button"
              onClick={() => onSelectCount(opt.count)}
              className={`p-4 rounded-xl border text-left transition-all duration-200 relative overflow-hidden cursor-pointer ${
                isSelected
                  ? 'bg-emerald-950/40 border-emerald-500/80 shadow-lg shadow-emerald-500/10'
                  : 'bg-slate-950/40 border-slate-800/80 hover:border-slate-700 text-slate-300'
              }`}
            >
              {isSelected && (
                <div className="absolute top-0 right-0 w-16 h-16 bg-emerald-500/10 rounded-bl-full pointer-events-none" />
              )}
              <div className="text-xs font-medium text-slate-400 mb-1">{opt.label}</div>
              <div className="text-lg font-extrabold text-white">
                R$ {opt.weekly},00 <span className="text-xs font-normal text-slate-400">/sem</span>
              </div>
              <div className="text-xs text-emerald-400 mt-1 font-semibold">Teto: R$ {opt.monthly},00 / mês</div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-950/80 p-4 rounded-xl border border-slate-800">
        <div>
          <div className="text-xs text-slate-400">Orçamento da rodada:</div>
          <div className="text-sm font-semibold text-white">
            {currentOpt.label} — <span className="text-emerald-400 font-bold">R$ {currentOpt.weekly},00/semana</span>{' '}
            <span className="text-slate-400 font-normal">(Teto mensal: R$ {currentOpt.monthly},00)</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onGenerate}
          disabled={isGenerating || totalConcursos === 0}
          className="w-full sm:w-auto px-6 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold rounded-xl shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Zap className="w-5 h-5 text-amber-300" />
          {isGenerating ? 'Processando Filtros...' : `Gerar ${selectedCount} Jogo(s) Filtrado(s)`}
        </button>
      </div>
    </div>
  );
};
