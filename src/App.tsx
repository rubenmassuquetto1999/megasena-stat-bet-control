import React, { useState, useEffect, useMemo, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Lock, ShieldAlert, LogOut, Sparkles, Loader2 } from 'lucide-react';
import { Header } from './components/Header';
import { QuickUploadStep } from './components/QuickUploadStep';
import { BudgetPanel } from './components/BudgetPanel';
import { GeneratorSection } from './components/GeneratorSection';
import { UploadSection } from './components/UploadSection';
import { CheckingSection } from './components/CheckingSection';
import { StatsSection } from './components/StatsSection';
import {
  auth,
  ALLOWED_EMAIL,
  isAuthorizedGoogleUser,
  signInWithGoogle,
  signOutUser
} from './firebase';
import {
  Draw,
  GeneratedBet,
  WeeklyBatch,
  FilterLog,
  RefinementSummary,
  DynamicWeights,
  GenerationMetadata,
  PreferredPlayDay
} from './types';
import {
  DEFAULT_WEIGHTS,
  checkBatchAgainstDraws,
  buildRefinementSummary,
  sanitizeDrawsArray,
  computeAutoAdjustedWeights,
  prepareCandidatePool25,
  buildBetsFromSelectedIndices,
  selectLocalBestFromPool,
  invalidateAnalysisCache,
  getCachedAnalysisSnapshot
} from './utils/megasena';
import {
  validateAndDiversifySelection,
  validateBatchInvariants
} from '../shared/selectionValidator';

const STORAGE_DRAWS_KEY = 'megasena_v2_draws';
const STORAGE_BATCHES_KEY = 'megasena_v2_batches';
const STORAGE_WEIGHTS_KEY = 'megasena_v2_weights';
const STORAGE_PLAY_DAY_KEY = 'megasena_v2_preferred_day';

function sortDrawsDescending(list: Draw[]): Draw[] {
  return [...list].sort((a, b) => b.concurso - a.concurso);
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [draws, setDraws] = useState<Draw[]>([]);
  const [weeklyBatches, setWeeklyBatches] = useState<WeeklyBatch[]>([]);
  const [weights, setWeights] = useState<DynamicWeights>({ ...DEFAULT_WEIGHTS });
  const [preferredPlayDay, setPreferredPlayDay] = useState<PreferredPlayDay>('quinta');

  const hasHydratedStorageRef = useRef<boolean>(false);

  const [selectedCount, setSelectedCount] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<string>('generator');
  const [currentBets, setCurrentBets] = useState<GeneratedBet[]>([]);
  const [filterLog, setFilterLog] = useState<FilterLog | null>(null);
  const [generationMeta, setGenerationMeta] = useState<GenerationMetadata | null>(null);
  const [lastAddedCount, setLastAddedCount] = useState<number>(0);
  const [lastCheckedBatchesCount, setLastCheckedBatchesCount] = useState<number>(0);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  const isAuthorized = isAuthorizedGoogleUser(user);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, currentUser => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Only load localStorage data when the authorized Google user is authenticated
  useEffect(() => {
    if (!authReady) return;

    if (!isAuthorized) {
      hasHydratedStorageRef.current = false;
      invalidateAnalysisCache();
      setDraws([]);
      setWeeklyBatches([]);
      setWeights({ ...DEFAULT_WEIGHTS });
      setCurrentBets([]);
      setFilterLog(null);
      setGenerationMeta(null);
      setLastAddedCount(0);
      setLastCheckedBatchesCount(0);
      return;
    }

    try {
      localStorage.removeItem('megasena_draws');
      localStorage.removeItem('megasena_batches');

      const savedDraws = localStorage.getItem(STORAGE_DRAWS_KEY);
      if (savedDraws) {
        setDraws(sanitizeDrawsArray(JSON.parse(savedDraws)));
      } else {
        setDraws([]);
      }

      const savedBatches = localStorage.getItem(STORAGE_BATCHES_KEY);
      if (savedBatches) {
        const parsedBatches = JSON.parse(savedBatches);
        setWeeklyBatches(Array.isArray(parsedBatches) ? parsedBatches : []);
      } else {
        setWeeklyBatches([]);
      }

      const savedWeights = localStorage.getItem(STORAGE_WEIGHTS_KEY);
      if (savedWeights) {
        const parsedWeights = JSON.parse(savedWeights);
        if (parsedWeights && typeof parsedWeights.pesoFreqHistorica === 'number') {
          setWeights(parsedWeights as DynamicWeights);
        } else {
          setWeights({ ...DEFAULT_WEIGHTS });
        }
      } else {
        setWeights({ ...DEFAULT_WEIGHTS });
      }

      const savedDay = localStorage.getItem(STORAGE_PLAY_DAY_KEY);
      if (savedDay === 'terca' || savedDay === 'quinta' || savedDay === 'domingo') {
        setPreferredPlayDay(savedDay);
      } else {
        setPreferredPlayDay('quinta');
      }
    } catch {
      setDraws([]);
      setWeeklyBatches([]);
      setWeights({ ...DEFAULT_WEIGHTS });
      setPreferredPlayDay('quinta');
    }

    hasHydratedStorageRef.current = true;
  }, [authReady, isAuthorized]);

  useEffect(() => {
    if (!isAuthorized || !hasHydratedStorageRef.current) return;
    try {
      localStorage.setItem(STORAGE_PLAY_DAY_KEY, preferredPlayDay);
    } catch {}
  }, [preferredPlayDay, isAuthorized]);

  useEffect(() => {
    if (!isAuthorized || !hasHydratedStorageRef.current) return;
    try {
      if (draws.length > 0) {
        localStorage.setItem(STORAGE_DRAWS_KEY, JSON.stringify(draws));
      } else {
        localStorage.removeItem(STORAGE_DRAWS_KEY);
      }
    } catch {}
  }, [draws, isAuthorized]);

  useEffect(() => {
    if (!isAuthorized || !hasHydratedStorageRef.current) return;
    try {
      if (weeklyBatches.length > 0) {
        localStorage.setItem(STORAGE_BATCHES_KEY, JSON.stringify(weeklyBatches));
      } else {
        localStorage.removeItem(STORAGE_BATCHES_KEY);
      }
    } catch {}
  }, [weeklyBatches, isAuthorized]);

  useEffect(() => {
    if (!isAuthorized || !hasHydratedStorageRef.current) return;
    try {
      if (draws.length > 0) {
        localStorage.setItem(STORAGE_WEIGHTS_KEY, JSON.stringify(weights));
      } else {
        localStorage.removeItem(STORAGE_WEIGHTS_KEY);
      }
    } catch {}
  }, [weights, draws.length, isAuthorized]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Login cancelado antes da conclusão.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('O navegador bloqueou o popup de login do Google. Libere popups para continuar.');
      } else {
        setAuthError('Não foi possível autenticar com o Google. Tente novamente.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUpdateDraws = (newDraws: Draw[], addedCount: number) => {
    if (!isAuthorized) return;
    const sortedDraws = sortDrawsDescending(newDraws);
    setDraws(sortedDraws);
    setLastAddedCount(addedCount);

    let updatedBatchesSnapshot = weeklyBatches;

    if (sortedDraws.length > 0 && weeklyBatches.length > 0) {
      const checkedNow = weeklyBatches.reduce((count, batch) => {
        if (batch.conferido) return count;
        const { updatedBets } = checkBatchAgainstDraws(batch.jogos, sortedDraws);
        const allChecked = updatedBets.length > 0 && updatedBets.every(b => b.checked);
        return allChecked ? count + 1 : count;
      }, 0);

      updatedBatchesSnapshot = weeklyBatches.map(batch => {
        const { updatedBets, balancoFinanceiro } = checkBatchAgainstDraws(batch.jogos, sortedDraws);
        const allChecked = updatedBets.length > 0 && updatedBets.every(b => b.checked);
        return {
          ...batch,
          jogos: updatedBets,
          conferido: allChecked,
          balancoFinanceiro
        };
      });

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

    if (sortedDraws.length > 0) {
      const nextWeights = computeAutoAdjustedWeights(sortedDraws, updatedBatchesSnapshot, weights);
      setWeights(nextWeights);
    } else {
      setWeights({ ...DEFAULT_WEIGHTS });
    }
  };

  const handleGenerate = async () => {
    if (!isAuthorized || !user || draws.length === 0 || isGenerating) return;
    setIsGenerating(true);

    try {
      const latestConcurso = Math.max(...draws.map(d => d.concurso));
      const nextConcurso = latestConcurso + 1;
      const { pool25, filterLog: baseLog, stats } = prepareCandidatePool25(
        draws,
        selectedCount,
        weights
      );

      let totalJogosConferidos = 0;
      let totalHits = 0;
      let quadras = 0;
      let quinas = 0;
      let senas = 0;

      weeklyBatches.forEach(b => {
        b.jogos.forEach(j => {
          if (j.checked) {
            totalJogosConferidos++;
            totalHits += j.acertos || 0;
            if (j.premio === 'QUADRA') quadras++;
            if (j.premio === 'QUINA') quinas++;
            if (j.premio === 'SENA') senas++;
          }
        });
      });

      const topQuentes20 = Object.entries(stats.freq20)
        .map(([dez, aparicoes]) => ({ dezena: parseInt(dez, 10), aparicoes }))
        .sort((a, b) => b.aparicoes - a.aparicoes)
        .slice(0, 6);

      const topAtrasos = Object.entries(stats.atrasos)
        .map(([dez, atraso]) => ({ dezena: parseInt(dez, 10), atraso }))
        .sort((a, b) => b.atraso - a.atraso)
        .slice(0, 6);

      let finalBets: GeneratedBet[] = [];
      let finalMeta: GenerationMetadata | null = null;

      const { pastDezenasSets } = getCachedAnalysisSnapshot(draws);
      const historicalDrawsList = draws.map(d => [...d.dezenas].sort((a, b) => a - b).join(','));

      try {
        const idToken = await user.getIdToken();
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);

        const response = await fetch('/api/refine-bets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`
          },
          signal: controller.signal,
          body: JSON.stringify({
            quantity: selectedCount,
            nextConcurso,
            historicalDrawsSet: historicalDrawsList,
            statsSummary: {
              totalConcursos: stats.totalConcursos,
              primeiroConcurso: stats.primeiroConcurso?.concurso ?? 1,
              ultimoConcurso: stats.ultimoConcurso?.concurso ?? latestConcurso,
              p15Soma: stats.p15Soma,
              p85Soma: stats.p85Soma,
              mediaSoma: stats.mediaSoma,
              medianaSoma: stats.medianaSoma,
              mediaSoma20: stats.mediaSoma20,
              parImparDominante: stats.parImparDominante,
              parImparRecente20: stats.parImparRecente20,
              topQuentes20,
              topAtrasos,
              auditoriaHistorica: {
                maxSobreposicaoConsecutiva: stats.auditoriaHistorica.maxSobreposicaoConsecutiva,
                sorteiosCom4MaisAcimaDe31: stats.auditoriaHistorica.sorteiosCom4MaisAcimaDe31,
                faixaSomaP15P85: stats.auditoriaHistorica.faixaSomaP15P85
              }
            },
            pastBetsSummary: {
              totalJogosConferidos,
              mediaAcertos:
                totalJogosConferidos > 0
                  ? Number((totalHits / totalJogosConferidos).toFixed(2))
                  : 0,
              quadras,
              quinas,
              senas
            },
            weights,
            diversityConfig: {
              maxCommonNumbers: 2,
              preferAbove31: true,
              avoidLinearPatterns: true,
              antiOverfittingRule:
                'Não tratar números quentes/atrasados de janelas curtas (20/50) como vantagem causal ou previsão.',
              note: 'Organizar critérios e diversidade além de 1–31 (Sena: 1 em 50.063.860 | Quina: 1 em 154.518 | Quadra: 1 em 2.332).'
            },
            candidates25: pool25
          })
        });

        clearTimeout(timeoutId);

        if (response.status === 401 || response.status === 403) {
          setAuthError('Sessão expirada ou não autorizada para acessar o servidor.');
          return;
        }

        if (response.ok) {
          const data = (await response.json()) as {
            source?: 'Motor + IA Gemini' | 'Motor Estatístico Local';
            selectedIndices?: number[];
            diagnostics?: string[];
            wasAutoAdjusted?: boolean;
            adjustmentNotice?: string;
            modelUsed?: string;
          };

          const clientValidation = validateAndDiversifySelection({
            rawCandidateIndices: data.selectedIndices,
            pool25,
            quantity: selectedCount,
            historicalDrawsSet: pastDezenasSets,
            penalidadeSobreposicao: weights.penalidadeSobreposicao,
            maxCommonNumbers: 2
          });

          if (clientValidation.selectedCandidates.length === selectedCount) {
            const validatedIndicesInOrder = clientValidation.selectedCandidates.map(c => c.index);
            const built = buildBetsFromSelectedIndices(
              pool25,
              validatedIndicesInOrder,
              nextConcurso
            );

            if (
              validateBatchInvariants({
                bets: built,
                expectedQuantity: selectedCount,
                historicalDrawsSet: pastDezenasSets,
                maxCommonNumbers: 2
              })
            ) {
              const serverIsLocal = data.source === 'Motor Estatístico Local';

              finalBets = built;
              finalMeta = {
                source: serverIsLocal ? 'Motor Estatístico Local' : 'Motor + IA Gemini',
                diagnostics:
                  Array.isArray(data.diagnostics) && data.diagnostics.length > 0
                    ? data.diagnostics.slice(0, 3)
                    : [
                        `Critérios estatísticos aplicados sobre a base completa (#${stats.primeiroConcurso?.concurso ?? 1} ao #${latestConcurso}).`,
                        `Diversidade além de 1–31 e trava de até 2 dezenas em comum entre jogos para o Concurso #${nextConcurso}.`
                      ],
                wasAutoAdjusted: false,
                modelUsed: data.modelUsed
              };
            }
          }
        }
      } catch {
        // Silent automatic fallback handled immediately below
      }

      if (
        !finalMeta ||
        !validateBatchInvariants({
          bets: finalBets,
          expectedQuantity: selectedCount,
          historicalDrawsSet: pastDezenasSets,
          maxCommonNumbers: 2
        })
      ) {
        const localResult = selectLocalBestFromPool(
          pool25,
          selectedCount,
          nextConcurso,
          weights,
          stats,
          undefined,
          pastDezenasSets
        );
        finalBets = localResult.bets;
        finalMeta = localResult.metadata;
      }

      setCurrentBets(finalBets);
      setFilterLog({
        ...baseLog,
        selecionadasFinais: finalBets.length
      });
      setGenerationMeta(finalMeta);

      const newBatch: WeeklyBatch = {
        id: Math.random().toString(36).substring(2, 9),
        semana: `Semana ${new Date().toLocaleDateString('pt-BR')}`,
        concursoEsperado: nextConcurso,
        quantidadeJogos: finalBets.length,
        custoTotal: finalBets.length * 6,
        jogos: finalBets,
        dataCriacao: new Date().toLocaleDateString('pt-BR'),
        conferido: false,
        generationSource: finalMeta.source,
        aiDiagnostics: finalMeta.diagnostics
      };

      setWeeklyBatches(prev => [newBatch, ...prev]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClearHistory = () => {
    invalidateAnalysisCache();
    setDraws([]);
    setCurrentBets([]);
    setFilterLog(null);
    setGenerationMeta(null);
    setWeeklyBatches([]);
    setWeights({ ...DEFAULT_WEIGHTS });
    setLastAddedCount(0);
    setLastCheckedBatchesCount(0);
    try {
      localStorage.removeItem(STORAGE_DRAWS_KEY);
      localStorage.removeItem(STORAGE_BATCHES_KEY);
      localStorage.removeItem(STORAGE_WEIGHTS_KEY);
      localStorage.removeItem(STORAGE_PLAY_DAY_KEY);
      localStorage.removeItem('megasena_draws');
      localStorage.removeItem('megasena_batches');
    } catch {}
  };

  const refinementSummary: RefinementSummary | null = useMemo(() => {
    if (!isAuthorized) return null;
    return buildRefinementSummary(
      draws,
      lastAddedCount,
      lastCheckedBatchesCount,
      weeklyBatches,
      weights
    );
  }, [isAuthorized, draws, lastAddedCount, lastCheckedBatchesCount, weeklyBatches, weights]);

  const nextConcurso =
    isAuthorized && draws.length > 0 ? Math.max(...draws.map(d => d.concurso)) + 1 : null;

  // Loading state while Firebase Auth initializes
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          Verificando sessão...
        </div>
      </div>
    );
  }

  // Unauthenticated gate: show only Google login screen
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4">
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-md bg-slate-900/95 border border-slate-800 rounded-2xl p-8 shadow-2xl space-y-6 text-center">
            <div className="w-14 h-14 mx-auto bg-gradient-to-tr from-emerald-600 to-teal-500 rounded-2xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Sparkles className="w-7 h-7 text-white" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-black text-white tracking-tight">
                Mega-Sena Stat & Bet Control
              </h1>
              <p className="text-sm text-slate-400">
                Acesso privado restrito. Autentique-se com sua conta Google autorizada para acessar o sistema.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={authBusy}
              className="w-full py-3 px-4 bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm rounded-xl shadow-lg flex items-center justify-center gap-3 transition-all disabled:opacity-60 cursor-pointer"
            >
              <Lock className="w-4 h-4 text-emerald-600" />
              {authBusy ? 'Conectando ao Google...' : 'Entrar com Google'}
            </button>

            <p className="text-[11px] text-slate-500">
              Login exclusivo via Google • Sem cadastro público ou acesso anônimo
            </p>
          </div>
        </div>

        <footer className="py-4 text-center text-xs text-slate-600">
          Mega-Sena Stat & Bet Control • Sorteios são eventos aleatórios independentes — sem garantia de acertos.
        </footer>
      </div>
    );
  }

  // Signed-in with a different or unverified Google account: strict block
  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4">
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-md bg-slate-900/95 border border-rose-900/60 rounded-2xl p-8 shadow-2xl space-y-6 text-center">
            <div className="w-14 h-14 mx-auto bg-rose-950/80 border border-rose-500/40 rounded-2xl flex items-center justify-center">
              <ShieldAlert className="w-7 h-7 text-rose-400" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-black text-white">Acesso restrito</h1>
              <p className="text-sm text-slate-400">
                A conta conectada (<span className="text-rose-300 font-semibold">{user.email || 'desconhecida'}</span>) não possui permissão para acessar esta aplicação.
              </p>
              <p className="text-xs text-slate-500">
                Somente o e-mail verificado <span className="text-slate-300 font-mono">{ALLOWED_EMAIL}</span> está autorizado.
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sair e trocar de conta
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleSignOut();
                  await handleGoogleSignIn();
                }}
                disabled={authBusy}
                className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-xl border border-slate-700 transition-all cursor-pointer"
              >
                Entrar com outra conta Google
              </button>
            </div>
          </div>
        </div>

        <footer className="py-4 text-center text-xs text-slate-600">
          Mega-Sena Stat & Bet Control • Acesso privado restrito.
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500 selection:text-white">
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        totalDraws={draws.length}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {authError && (
          <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-sm text-rose-300 flex items-center justify-between gap-3">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-xs text-rose-200 underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}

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
              preferredPlayDay={preferredPlayDay}
              onSelectPreferredPlayDay={setPreferredPlayDay}
              onGenerate={handleGenerate}
              isGenerating={isGenerating}
              totalConcursos={draws.length}
              nextConcurso={nextConcurso}
            />
            <GeneratorSection
              bets={currentBets}
              selectedCount={selectedCount}
              filterLog={filterLog}
              generationMeta={generationMeta}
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
          Mega-Sena Stat & Bet Control • Cada sorteio é independente (1 em 50.063.860 na aposta simples de 6 dezenas). A filtragem organiza critérios, diversidade e orçamento — sem prometer ou aumentar a probabilidade real de acerto.
        </p>
      </footer>
    </div>
  );
}
