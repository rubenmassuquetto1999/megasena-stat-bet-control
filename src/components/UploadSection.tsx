import React, { useState, useMemo, useEffect } from 'react';
import {
  FileText,
  Download,
  Trash2,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Search,
  ArrowUpDown,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight
} from 'lucide-react';
import { Draw } from '../types';
import { parseDrawsInput, parseXLSXFile, mergeDraws, sanitizeDrawsArray } from '../utils/megasena';

interface UploadSectionProps {
  draws: Draw[];
  onUpdateDraws: (newDraws: Draw[], addedCount: number) => void;
  onClearHistory: () => void;
}

export const UploadSection: React.FC<UploadSectionProps> = ({
  draws,
  onUpdateDraws,
  onClearHistory
}) => {
  const [pasteText, setPasteText] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Full history navigation state
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const sortedAndFilteredDraws = useMemo(() => {
    const ordered = [...draws].sort((a, b) =>
      sortOrder === 'asc' ? a.concurso - b.concurso : b.concurso - a.concurso
    );

    const q = searchQuery.trim().toLowerCase();
    if (!q) return ordered;

    const exactNum = /^\d+$/.test(q) ? parseInt(q, 10) : null;
    const filtered = ordered.filter(
      d => String(d.concurso).includes(q) || d.data.toLowerCase().includes(q)
    );

    if (exactNum !== null) {
      filtered.sort((a, b) => {
        if (a.concurso === exactNum) return -1;
        if (b.concurso === exactNum) return 1;
        return 0;
      });
    }

    return filtered;
  }, [draws, sortOrder, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(sortedAndFilteredDraws.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, sortOrder, pageSize, draws.length]);

  const paginatedDraws = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedAndFilteredDraws.slice(start, start + pageSize);
  }, [sortedAndFilteredDraws, safePage, pageSize]);

  const minConcurso = draws.length > 0 ? Math.min(...draws.map(d => d.concurso)) : null;
  const maxConcurso = draws.length > 0 ? Math.max(...draws.map(d => d.concurso)) : null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsLoading(true);
    setFeedbackMessage(null);
    setConfirmReset(false);

    try {
      if (file.name.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const sanitized = sanitizeDrawsArray(parsed);
        if (sanitized.length > 0) {
          const { merged, addedCount } = mergeDraws(draws, sanitized);
          onUpdateDraws(merged, addedCount);
          setFeedbackMessage({
            text: `Backup JSON importado com sucesso! ${addedCount} concurso(s) novo(s), total de ${merged.length}.`,
            type: 'success'
          });
        } else {
          setFeedbackMessage({ text: 'Formato JSON inválido ou sem concursos válidos.', type: 'error' });
        }
      } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        const parsedDraws = await parseXLSXFile(file);
        if (parsedDraws.length > 0) {
          const { merged, addedCount } = mergeDraws(draws, parsedDraws);
          onUpdateDraws(merged, addedCount);
          setFeedbackMessage({
            text: `Planilha processada: ${addedCount} concurso(s) novo(s) inserido(s). Base total: ${merged.length} concursos.`,
            type: 'success'
          });
        } else {
          setFeedbackMessage({ text: 'Nenhum concurso válido encontrado na planilha. Verifique as colunas Concurso e Bola1..Bola6.', type: 'error' });
        }
      } else {
        const content = await file.text();
        const parsedDraws = parseDrawsInput(content);
        if (parsedDraws.length > 0) {
          const { merged, addedCount } = mergeDraws(draws, parsedDraws);
          onUpdateDraws(merged, addedCount);
          setFeedbackMessage({
            text: `Arquivo importado: ${addedCount} concurso(s) novo(s) adicionado(s). Base total: ${merged.length}.`,
            type: 'success'
          });
        } else {
          setFeedbackMessage({ text: 'Nenhum concurso válido encontrado no arquivo.', type: 'error' });
        }
      }
    } catch {
      setFeedbackMessage({ text: 'Erro ao processar arquivo enviado.', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmReset(false);
    if (!pasteText.trim()) {
      setFeedbackMessage({ text: 'Cole os dados dos concursos na caixa de texto antes de processar.', type: 'error' });
      return;
    }

    const parsedDraws = parseDrawsInput(pasteText);
    if (parsedDraws.length > 0) {
      const { merged, addedCount } = mergeDraws(draws, parsedDraws);
      onUpdateDraws(merged, addedCount);
      setFeedbackMessage({
        text: `${addedCount} concurso(s) novo(s) adicionado(s) via texto! Total na base: ${merged.length}.`,
        type: 'success'
      });
      setPasteText('');
    } else {
      setFeedbackMessage({ text: 'Nenhum concurso válido detectado. Formato esperado: Concurso; Data; 6 dezenas.', type: 'error' });
    }
  };

  const exportJSON = () => {
    setConfirmReset(false);
    if (draws.length === 0) {
      setFeedbackMessage({ text: 'Não há concursos salvos para exportar.', type: 'error' });
      return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(draws, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `megasena_backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setFeedbackMessage({ text: 'Backup JSON exportado com sucesso!', type: 'success' });
  };

  const handleConfirmReset = () => {
    onClearHistory();
    setConfirmReset(false);
    setPasteText('');
    setSearchQuery('');
    setFeedbackMessage({ text: 'Base de concursos e histórico de apostas zerados com sucesso.', type: 'success' });
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-2xl">
        <h2 className="text-xl font-bold text-white flex items-center gap-2 mb-2">
          <FileSpreadsheet className="w-6 h-6 text-emerald-400" />
          Base Histórica, Colagem e Backup
        </h2>
        <p className="text-sm text-slate-400 mb-6">
          Envie a planilha oficial da Caixa (.xlsx), CSV/TXT, cole linhas manualmente ou gerencie backups JSON.
        </p>

        {feedbackMessage && (
          <div className={`p-4 rounded-xl mb-6 flex items-center gap-3 border ${
            feedbackMessage.type === 'success' ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300' : 'bg-rose-950/40 border-rose-500/50 text-rose-300'
          }`}>
            {feedbackMessage.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" /> : <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />}
            <span className="text-sm">{feedbackMessage.text}</span>
          </div>
        )}

        {isLoading && (
          <div className="p-4 rounded-xl mb-6 bg-slate-950 border border-slate-800 text-center text-emerald-400 text-sm animate-pulse">
            Lendo e processando arquivo...
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <label className="border-2 border-dashed border-slate-700 hover:border-emerald-500/60 rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer bg-slate-950/40 hover:bg-slate-950/60 transition-all duration-200">
            <FileSpreadsheet className="w-8 h-8 text-emerald-400 mb-2" />
            <span className="text-sm font-medium text-white">Carregar .XLSX Oficial / CSV / TXT / JSON</span>
            <span className="text-xs text-slate-400 mt-1">Aba MEGA SENA / Concurso / Bola1..Bola6</span>
            <input type="file" accept=".xlsx,.xls,.csv,.json,.txt" onChange={handleFileUpload} className="hidden" />
          </label>

          <div className="border border-slate-800 rounded-xl p-6 flex flex-col items-center justify-center text-center bg-slate-950/40 gap-3">
            <button
              type="button"
              onClick={exportJSON}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-400" /> Exportar Backup JSON
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full py-2.5 px-4 bg-rose-950/40 hover:bg-rose-950/70 border border-rose-900/50 text-rose-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-rose-400" /> Resetar / Zerar Tudo
              </button>
            ) : (
              <div className="w-full flex gap-2">
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="flex-1 py-2.5 px-3 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Confirmar Zerar Tudo
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handlePasteSubmit} className="space-y-3">
          <label className="block text-sm font-medium text-slate-300">
            Ou cole o texto / tabela dos concursos abaixo:
          </label>
          <textarea
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Cole as linhas no formato: Concurso; Data; Bola1; Bola2; Bola3; Bola4; Bola5; Bola6"
            className="w-full bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-mono"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-semibold shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
            >
              Processar e Adicionar Concursos
            </button>
          </div>
        </form>
      </div>

      {/* Full Historical Draws Table with Search, Sort, and Complete Pagination */}
      <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <FileText className="w-5 h-5 text-teal-400" />
              Histórico Completo ({draws.length} concursos)
            </h3>
            {minConcurso !== null && maxConcurso !== null && (
              <p className="text-xs text-slate-400 mt-1">
                Série disponível na tabela: <span className="text-emerald-400 font-semibold">#{minConcurso}</span> até{' '}
                <span className="text-emerald-400 font-semibold">#{maxConcurso}</span>
              </p>
            )}
          </div>

          {draws.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Buscar nº ou data..."
                  className="bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 w-44 sm:w-52"
                />
              </div>

              {/* Sort toggle */}
              <button
                type="button"
                onClick={() => setSortOrder(prev => (prev === 'desc' ? 'asc' : 'desc'))}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-teal-400" />
                {sortOrder === 'asc'
                  ? `Mais antigos (#${minConcurso} → #${maxConcurso})`
                  : `Mais recentes (#${maxConcurso} → #${minConcurso})`}
              </button>

              {/* Page size */}
              <select
                value={pageSize}
                onChange={e => setPageSize(Number(e.target.value))}
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                aria-label="Concursos por página"
              >
                <option value={50}>50 / página</option>
                <option value={100}>100 / página</option>
              </select>
            </div>
          )}
        </div>

        {draws.length === 0 ? (
          <div className="text-center py-12 text-slate-500">
            Aguardando upload da planilha Mega-Sena.xlsx. Nenhum concurso carregado no momento.
          </div>
        ) : sortedAndFilteredDraws.length === 0 ? (
          <div className="text-center py-12 text-slate-500">
            Nenhum concurso encontrado para "{searchQuery}".
          </div>
        ) : (
          <>
            <div className="overflow-x-auto max-h-[32rem] overflow-y-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-xs sticky top-0 z-10">
                  <tr>
                    <th className="p-3">Concurso</th>
                    <th className="p-3">Data</th>
                    <th className="p-3">Dezenas Sorteadas</th>
                    <th className="p-3">Soma</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {paginatedDraws.map(d => {
                    const soma = d.dezenas.reduce((a, b) => a + b, 0);
                    return (
                      <tr key={d.concurso} className="hover:bg-slate-800/40">
                        <td className="p-3 font-semibold text-white">#{d.concurso}</td>
                        <td className="p-3 text-slate-400">{d.data}</td>
                        <td className="p-3">
                          <div className="flex gap-1.5 flex-wrap">
                            {d.dezenas.map(n => (
                              <span key={n} className="w-7 h-7 bg-slate-800 text-emerald-400 font-bold rounded-lg flex items-center justify-center text-xs border border-slate-700">
                                {n < 10 ? `0${n}` : n}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3 text-xs text-slate-400 font-mono">{soma}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 text-xs text-slate-400">
              <div>
                Exibindo{' '}
                <strong className="text-white">
                  {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sortedAndFilteredDraws.length)}
                </strong>{' '}
                de <strong className="text-white">{sortedAndFilteredDraws.length}</strong> concursos
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage(1)}
                  disabled={safePage === 1}
                  className="p-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 rounded-lg text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                  title="Primeira página"
                >
                  <ChevronsLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={safePage === 1}
                  className="p-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 rounded-lg text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                  title="Página anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 font-semibold">
                  Página {safePage} de {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={safePage === totalPages}
                  className="p-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 rounded-lg text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                  title="Próxima página"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={safePage === totalPages}
                  className="p-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 rounded-lg text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                  title="Última página"
                >
                  <ChevronsRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
