import React from 'react';
import { Sparkles, BarChart3, Upload, Award, LogOut } from 'lucide-react';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  totalDraws: number;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  totalDraws,
  onSignOut
}) => {
  const tabs = [
    { id: 'generator', label: 'Fluxo Semanal (3 Passos)', icon: Sparkles },
    { id: 'upload', label: 'Base & Colagem', icon: Upload },
    { id: 'checking', label: 'Conferência', icon: Award },
    { id: 'stats', label: 'Diagnóstico', icon: BarChart3 },
  ];

  return (
    <header className="bg-slate-900/95 backdrop-blur-xl border-b border-slate-800 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-gradient-to-tr from-emerald-600 to-teal-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black text-white tracking-tight truncate">
                Mega-Sena Stat & Bet Control
              </h1>
              <p className="text-xs text-slate-400 truncate">
                Análise Estatística, Refinamento & Controle Semanal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex px-3 py-1 bg-slate-950 border border-slate-800 text-xs text-emerald-400 font-semibold rounded-xl">
              {totalDraws} Concursos na Base
            </span>
            <button
              type="button"
              onClick={onSignOut}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-all cursor-pointer"
              title="Sair da conta Google"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>

        <div className="flex space-x-1 overflow-x-auto pb-3 pt-1 scrollbar-none">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};
