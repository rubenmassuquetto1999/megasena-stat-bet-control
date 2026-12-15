import React, { useState } from 'react';
import { Sparkles, Copy, Check, Eye, ChevronDown, ChevronUp, Layers, Info } from 'lucide-react';
import { GeneratedBet, FilterLog, GenerationMetadata } from '../types';
import { Volante } from './Volante';

interface GeneratorSectionProps {
  bets: GeneratedBet[];
  selectedCount: number;
  filterLog: FilterLog | null;
  generationMeta: GenerationMetadata | null;
}

export const GeneratorSection: React.FC<GeneratorSectionProps> = ({
  bets,
  generationMeta
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const copyBet = (bet: GeneratedBet) => {
    const text = `Mega-Sena | Concurso #${bet.concursoEsperado} | ${bet.dezenas.map(n => (n < 10 ? `0${n}` : n)).join(' - ')}`;
    navigator.clipboard.writeText(text);
    setCopiedId(bet.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const copyAllBets = () => {
    const text = bets
      .map(
        (b, i) =>
          `Jogo ${i + 1} (Concurso #${b.concursoEsperado}): ${b.dezenas.map(n => (n < 10 ? `0${n}` : n)).join(' - ')}`
      )
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  return (
    <div className="space-y-6">
      {bets.length === 0 ? (
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-10 text-center shadow-2xl space-y-4">
          <Layers className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">Passo 3 — Jogos Gerados</h3>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Após enviar a planilha no Passo 1 e escolher a escala (1 a 4 jogos) no Passo 2, clique em Gerar para visualizar os jogos aqui.
            </p>
          </div>
          <p className="text-xs text-slate-500 max-w-xl mx-auto">
            Cada sorteio da Mega-Sena é independente (1 em 50.063.860 na aposta simples de 6 dezenas) — sem garantia de acerto.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 shadow-2xl">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1">
                Passo 3 — Jogos Selecionados
              </div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400" />
                Jogos da Semana ({bets.length} {bets.length === 1 ? 'jogo' : 'jogos'})
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Salvos automaticamente para conferência no Concurso <span className="text-emerald-400 font-bold">#{bets[0]?.concursoEsperado}</span>
              </p>
            </div>

            <button
              type="button"
              onClick={copyAllBets}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition-all border border-slate-700 cursor-pointer"
            >
              {copiedAll ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copiedAll ? 'Copiados!' : 'Copiar Todos os Jogos'}
            </button>
          </div>

          {generationMeta && generationMeta.diagnostics.length > 0 && (
            <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-teal-400">
                Critérios Aplicados nesta Rodada
              </div>
              <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                {generationMeta.diagnostics.slice(0, 3).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="p-3.5 bg-slate-900/60 border border-slate-800/80 rounded-xl flex items-start gap-2.5 text-xs text-slate-400">
            <Info className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
            <span>
              Cada sorteio da Mega-Sena é um evento aleatório independente (<strong className="text-slate-200">1 em 50.063.860</strong> na aposta simples de 6 dezenas). Os filtros e a distribuição acima de 31 apenas organizam critérios, diversidade e orçamento, sem prometer ou aumentar a probabilidade real de acerto.
            </span>
          </div>

          {/* Simple Copyable Text List */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 font-mono text-xs text-slate-300 space-y-1.5">
            {bets.map((bet, idx) => (
              <div key={bet.id} className="flex items-center justify-between gap-2">
                <span>
                  <strong className="text-emerald-400">Jogo {idx + 1}:</strong>{' '}
                  {bet.dezenas.map(n => (n < 10 ? `0${n}` : n)).join(' - ')}{' '}
                  <span className="text-slate-500">(Soma {bet.soma} • {bet.parImpar} • Score {bet.score}%)</span>
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {bets.map((bet, index) => {
              const isExpanded = expandedId === bet.id;
              return (
                <div
                  key={bet.id}
                  className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-xl flex flex-col justify-between relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 px-3 py-1 bg-slate-800/90 text-slate-300 text-xs font-semibold rounded-bl-xl border-l border-b border-slate-700">
                    Jogo #{index + 1}
                  </div>

                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold text-sm">
                        {bet.score}%
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">Score Ponderado (Histórico + Recente)</div>
                        <div className="text-sm font-semibold text-white">Soma: {bet.soma} | {bet.parImpar}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 mb-4">
                      {bet.dezenas.map(n => (
                        <div
                          key={n}
                          className="w-11 h-11 bg-slate-950 border border-slate-800 text-emerald-400 font-extrabold rounded-xl flex items-center justify-center text-sm shadow-md"
                        >
                          {n < 10 ? `0${n}` : n}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : bet.id)}
                        className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 font-medium transition-colors cursor-pointer"
                      >
                        <Eye className="w-4 h-4 text-teal-400" />
                        {isExpanded ? 'Ocultar Volante' : 'Ver no Volante 6x10'}
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => copyBet(bet)}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                      >
                        {copiedId === bet.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === bet.id ? 'Copiado!' : 'Copiar Jogo'}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-4 pt-4 border-t border-slate-800">
                        <Volante dezenas={bet.dezenas} compact />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
