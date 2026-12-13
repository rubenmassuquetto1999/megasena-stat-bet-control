# Mega-Sena Stat & Bet Control

> **Análise estatística, filtragem combinatória, seleção híbrida com Gemini e controle orçamentário semanal para a Mega-Sena** — com leitura direta da planilha oficial (`Mega-Sena.xlsx`) e controle rigoroso de gastos.

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Gemini API](https://img.shields.io/badge/Gemini_API-@google%2Fgenai-8E75B2)](https://ai.google.dev/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/)

---

## Visão Geral

O **Mega-Sena Stat & Bet Control** nasceu como um projeto prático de programação, análise de dados e integração com IA para acompanhar resultados históricos, gerar combinações filtradas dentro de um teto financeiro semanal e conferir apostas sem perder o controle do orçamento.

* **Base 100% zerada na largada:** sem dados mockados ou sorteios fictícios pré-carregados.
* **Varredura histórica completa:** processa toda a série do concurso `#1` até o último sorteio disponível na planilha.
* **Arquitetura híbrida:** motor matemático/estatístico local combinado com seleção assistida por **Gemini (`@google/genai`)**, validação estrita de diversidade e fallback instantâneo.
* **Acesso protegido:** autenticação exclusiva via Google (`rubenmassuquetto1999@gmail.com`) via Firebase Authentication, validação de token no backend e bloqueio de indexação (`noindex, nofollow` + `robots.txt`).

---

## Principais Funcionalidades

### 1. Importação Semanal e Histórico Completo
- **Leitura de `.xlsx`, `.csv`, `.txt` e `.json`:** prioriza a aba `MEGA SENA` da planilha oficial da Caixa (`Concurso`, `Data do Sorteio`, `Bola1` a `Bola6` e dados de rateio).
- **Merge incremental por `Concurso`:** adiciona apenas concursos inéditos sem duplicar registros já salvos.
- **Histórico navegável desde o `#1`:** permite buscar por concurso/data, alternar ordenação (`#1 → #último` ou `#último → #1`) e paginar sem perder a série completa.
- **Backup e reset limpo:** exportação/importação em JSON e limpeza total sem `window.confirm()`.

### 2. Escala Semanal e Controle de Orçamento
Baseado no valor de **R$ 6,00** por aposta simples de 6 dezenas (de `01` a `60`), com foco em disciplina de gastos:

| Escala Semanal | Custo por Semana | Teto Mensal (4 semanas) |
| :--- | :---: | :---: |
| **1 jogo / semana** | R$ 6,00 | R$ 24,00 |
| **2 jogos / semana** | R$ 12,00 | R$ 48,00 |
| **3 jogos / semana** | R$ 18,00 | R$ 72,00 |
| **4 jogos / semana** | R$ 24,00 | R$ 96,00 |

### 3. Motor Estatístico, Filtros e IA por Baixo dos Panos
- **Funil de filtragem com logs:** avalia **12.000 combinações candidatas** por rodada e mostra quantas saem em cada etapa:
  - Bloqueio de repetição exata de combinações já sorteadas no histórico.
  - Faixa de soma calculada dinamicamente pelos percentis **P15–P85** da base.
  - Equilíbrio entre pares e ímpares (com destaque para `3P/3I`, `4P/2I` e `2P/4I`).
  - Distribuição no volante `6x10` (evitando excesso na mesma linha/coluna e sequências longas).
- **Seleção híbrida + trava de diversidade:** gera um pool pré-filtrado, consulta a **Gemini API** via `/api/refine-bets` com saída estruturada em JSON, aplica validação rigorosa (`maxCommonNumbers: 2` entre jogos do lote) e faz fallback automático para o seletor local se necessário.
- **Volante visual e cópia rápida:** exibe os jogos gerados no volante `6x10` e em formato pronto para copiar com um clique.

### 4. Conferência Automática e Refinamento Contínuo
- Registra cada lote semanal vinculado ao próximo concurso esperado (`ultimo_concurso + 1`).
- Ao subir a tabela atualizada na semana seguinte, confere automaticamente os acertos (`0` a `6`, destacando Quadra, Quina e Sena), atualiza o balanço e recalibra os pesos estatísticos para o próximo ciclo.

---

## Stack Tecnológica

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React
- **Planilhas:** SheetJS (`xlsx`)
- **IA:** Google Gen AI SDK (`@google/genai`) via rota `/api/refine-bets`
- **Auth, Banco e Segurança:** Firebase Authentication (login Google restrito), Cloud Firestore, `robots.txt` e cabeçalhos `X-Robots-Tag`

---

## Como Rodar Localmente

```bash
# 1. Instalar dependências
npm install

# 2. Rodar em modo de desenvolvimento
npm run dev

# 3. Verificar tipagem e gerar build de produção
npx tsc --noEmit
npm run build