# Mega-Sena Stat & Bet Control

Aplicação web para análise estatística, filtragem combinatória, geração de jogos e controle orçamentário semanal da Mega-Sena, com leitura direta da planilha oficial da Caixa (`Mega-Sena.xlsx`) via SheetJS no navegador.

---

## Principais Funcionalidades

### 1. Base 100% Zerada & Upload Semanal (`.xlsx`, `.csv`, `.txt`, `.json`)
- Inicia estritamente sem dados fictícios ou pré-populados.
- Leitura real da planilha oficial da Caixa (`Mega-Sena.xlsx`) priorizando a aba `MEGA SENA` e mapeando `Concurso`, `Data do Sorteio`, `Bola1` a `Bola6` e valores de rateio.
- **Merge incremental por `Concurso`**: adiciona apenas concursos inéditos sem duplicar registros já salvos no `localStorage`.
- Exportação/importação de backup em JSON e reset completo da base com confirmação inline.

### 2. Controle de Escala Semanal e Orçamento
- Seletor direto de **1 a 4 jogos simples por semana** (baseado no valor de R$ 6,00 por aposta):
  - **1 jogo/semana:** R$ 6,00/semana (teto de R$ 24,00/mês)
  - **2 jogos/semana:** R$ 12,00/semana (teto de R$ 48,00/mês)
  - **3 jogos/semana:** R$ 18,00/semana (teto de R$ 72,00/mês)
  - **4 jogos/semana:** R$ 24,00/semana (teto de R$ 96,00/mês)

### 3. Motor Estatístico, Filtros Combinatórios e Logs Transparentes
Avalia **12.000 combinações candidatas** a cada geração e exibe o funil exato de descarte por etapa:
- **Bloqueio de repetição exata:** descarta combinações idênticas a concursos já sorteados.
- **Faixa de Soma (P15–P85):** cálculo dinâmico dos percentis 15 e 85 da base atualizada.
- **Equilíbrio Par/Ímpar:** prioriza distribuições `3P/3I`, `4P/2I` e `2P/4I`.
- **Distribuição Espacial (Volante 6x10):** bloqueia concentrações acima de 3 dezenas na mesma linha ou coluna e evita sequências de 3 ou mais números consecutivos.
- **Pontuação Ponderada e Diversificação:** combina frequência histórica, janela recente (últimos 20 concursos) e atraso atual, aplicando penalidade para evitar repetição excessiva de dezenas entre os jogos da mesma semana.

### 4. Conferência Automática e Refinamento Contínuo
- Salva cada lote semanal associado ao próximo concurso esperado (`ultimo_concurso + 1`).
- Ao importar uma nova planilha semanal, cruza automaticamente os lotes pendentes com os novos resultados, destaca os acertos no volante visual `6x10` (Quadra, Quina, Sena) e recalcula todos os parâmetros estatísticos.

---

## Tecnologias Utilizadas

- **React 19** + **TypeScript** + **Vite**
- **Tailwind CSS v4**
- **SheetJS (`xlsx` via CDN)** para processamento local de planilhas Excel
- **Lucide React** para iconografia
- **LocalStorage API** para persistência local sem backend

---

## Como Executar Localmente

```bash
# Instalar dependências
npm install

# Iniciar servidor de desenvolvimento
npm run dev

# Gerar build de produção
npm run build
```

---

## Aviso Legal

Sorteios lotéricos são eventos aleatórios e independentes. Este projeto tem finalidade estritamente educacional para estudo de análise de dados, filtragem combinatória e controle financeiro de apostas, não oferecendo qualquer garantia de premiação.
