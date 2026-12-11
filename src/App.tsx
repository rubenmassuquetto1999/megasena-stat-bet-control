import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { QuickUploadStep } from './components/QuickUploadStep';
import { BudgetPanel } from './components/BudgetPanel';
import { GeneratorSection } from './components/GeneratorSection';
import { UploadSection } from './components/UploadSection';
import { CheckingSection } from './components/CheckingSection';
import { StatsSection } from './components/StatsSection';
import { Draw, GeneratedBet, WeeklyBatch, FilterLog, RefinementSummary } from './types';
import {
  generateFilteredBetsWithLogs,
  checkBatchAgainstDraws,
  buildRefinementSummary,
  sanitizeDrawsArray
} from './utils/megasena';

const STORAGE_DRAWS_KEY = 'megasena_v2_draws';
const STORAGE_BATCHES_KEY = 'megasena_v2_batches';

function sortDrawsDescending(list: Draw[]): Draw[] {
  return [...list].sort((a, b) => b.concurso - a.concurso);
}

export default function App() {
  const [draws, setDraws] = useState<Draw[]>(() => {
    try {
      localStorage.removeItem('megasena_draws');
      localStorage.removeItem('megasena_batches');

      const saved = localStorage.getItem(STORAGE_DRAWS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return sanitizeDrawsArray(parsed);
      }
    } catch {}
    return [];
  });

  const [weeklyBatches, setWeeklyBatches] = useState<WeeklyBatch[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_BATCHES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [selectedCount, setSelectedCount] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<string>('generator');
  const [currentBets, setCurrentBets] = useState<GeneratedBet[]>([]);
  const [filterLog, setFilterLog] = useState<FilterLog | null>(null);
  const [lastAddedCount, setLastAddedCount] = useState<number>(0);
  const [lastCheckedBatchesCount, setLastCheckedBatchesCount] = useState<number>(0);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  useEffect(() => {
    try {
      if (draws.length > 0) {
        localStorage.setItem(STORAGE_DRAWS_KEY, JSON.stringify(draws));
      } else {
        localStorage.removeItem(STORAGE_DRAWS_KEY);
      }
    } catch {}
  }, [draws]);

  useEffect(() => {
    try {
      if (weeklyBatches.length > 0) {
        localStorage.setItem(STORAGE_BATCHES_KEY, JSON.stringify(weeklyBatches));
      } else {
        localStorage.removeItem(STORAGE_BATCHES_KEY);
      }
    } catch {}
  }, [weeklyBatches]);

  const handleUpdateDraws = (newDraws: Draw[], addedCount: number) => {
    const sortedDraws = sortDrawsDescending(newDraws);
    setDraws(sortedDraws);
    setLastAddedCount(addedCount);

    if (sortedDraws.length > 0 && weeklyBatches.length > 0) {
      const checkedNow = weeklyBatches.reduce((count, batch) => {
        if (batch.conferido) return count;
        const { updatedBets } = checkBatchAgainstDraws(batch.jogos, sortedDraws);
        const allChecked = updatedBets.length > 0 && updatedBets.every(b => b.checked);
        return allChecked ? count + 1 : count;
      }, 0);

      setWeeklyBatches(prev =>
        prev.map(batch => {
          const { updatedBets, balancoFinanceiro } = checkBatchAgainstDraws(batch.jogos, sortedDraws);
          const allChecked = updatedBets.length > 0 && updatedBets.every(b => b.checked);
          return {
            ...batch,
            jogos: updatedBets,
            conferido: allChecked,
            balancoFinanceiro
          };
        })
      );

      setLastCheckedBatchesCount(checkedNow);
    } else {
      setLastCheckedBatchesCount(0);
    }
  };

  const handleGenerate = () => {
    if (draws.length === 0) return;
    setIsGenerating(true);

    setTimeout(() => {
      const latestConcurso = Math.max(...draws.map(d => d.concurso));
      const nextConcurso = latestConcurso + 1;
      const result = generateFilteredBetsWithLogs(draws, selectedCount, nextConcurso);

      setCurrentBets(result.bets);
      setFilterLog(result.filterLog);

      const newBatch: WeeklyBatch = {
        id: Math.random().toString(36).substring(2, 9),
        semana: `Semana ${new Date().toLocaleDateString('pt-BR')}`,
        concursoEsperado: nextConcurso,
        quantidadeJogos: result.bets.length,
        custoTotal: result.bets.length * 6,
        jogos: result.bets,
        dataCriacao: new Date().toLocaleDateString('pt-BR'),
        conferido: false
      };

      setWeeklyBatches(prev => [newBatch, ...prev]);
      setIsGenerating(false);
    }, 250);
  };

  const handleClearHistory = () => {
    setDraws([]);
    setCurrentBets([]);
    setFilterLog(null);
    setWeeklyBatches([]);
    setLastAddedCount(0);
    setLastCheckedBatchesCount(0);
    try {
      localStorage.removeItem(STORAGE_DRAWS_KEY);
      localStorage.removeItem(STORAGE_BATCHES_KEY);
      localStorage.removeItem('megasena_draws');
      localStorage.removeItem('megasena_batches');
    } catch {}
  };

  const refinementSummary: RefinementSummary | null = buildRefinementSummary(
    draws,
    lastAddedCount,
    lastCheckedBatchesCount,
    weeklyBatches
  );

  const nextConcurso = draws.length > 0 ? Math.max(...draws.map(d => d.concurso)) + 1 : null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500 selection:text-white">
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        totalDraws={draws.length}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {activeTab === 'generator' && (
          <>
            <QuickUploadStep
              draws={draws}
              refinementSummary={refinementSummary}
              onImportDraws={handleUpdateDraws}
              onOpenFullUpload={() => setActiveTab('upload')}
              onClearHistory={handleClearHistory}
            />
            <BudgetPanel
              selectedCount={selectedCount}
              onSelectCount={setSelectedCount}
              onGenerate={handleGenerate}
              isGenerating={isGenerating}
              totalConcursos={draws.length}
              nextConcurso={nextConcurso}
            />
            <GeneratorSection
              bets={currentBets}
              selectedCount={selectedCount}
              filterLog={filterLog}
            />
          </>
        )}

        {activeTab === 'upload' && (
          <UploadSection
            draws={draws}
            onUpdateDraws={handleUpdateDraws}
            onClearHistory={handleClearHistory}
          />
        )}

        {activeTab === 'checking' && (
          <CheckingSection
            batches={weeklyBatches}
            draws={draws}
            onUpdateBatches={setWeeklyBatches}
          />
        )}

        {activeTab === 'stats' && (
          <StatsSection
            draws={draws}
          />
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950 py-6 mt-12 text-center text-xs text-slate-500 px-4">
        <p>
          Mega-Sena Stat & Bet Control • Sorteios são eventos aleatórios independentes — o refinamento ajusta critérios estatísticos e registro de apostas, sem garantia de acertos.
        </p>
      </footer>
    </div>
  );
}
