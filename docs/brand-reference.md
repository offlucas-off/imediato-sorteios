# Referência Visual Oficial — Imediato (Somente Leitura)

Extraído por inspeção estritamente somente leitura de `https://imediato-onboarding.web.app/` ("Academia Imediato").
Nenhuma alteração foi feita na página original.

## 1. Paleta de Cores (Tokens Exatos)

### Núcleo da Marca
- `--navy`: `#001F40` — azul-marinho profundo principal (âncora do fundo, títulos `h2` em cards brancos, traços/contornos escuros em ilustrações)
- `--petrol-1`: `#06303A` — petróleo escuro (início do gradiente do fundo, backdrop de ilustrações)
- `--petrol-2`: `#003A48` — ciano-petróleo escuro (fim do gradiente do fundo)
- `--petrol-3`: `#04303B` / `#07505A` — superfícies escuras de ilustrações e painéis elevados no escuro
- `--nav-hover`: `#0E4A55` — preenchimento pill de hover em itens de menu no escuro
- `--esmeralda`: `#03AB80` / `#00AA80` — verde esmeralda oficial da marca (badge `academia`, símbolo/favicon, trilhas, checkmarks)
- `--menta`: `#59CCA7` — verde-menta luminoso (item ativo no menu + barra inferior `inset 0 -3px #59CCA7`, realces brilhantes)
- `--brisa`: `#D8F1EA` — menta-gelo claro (subtítulos sobre fundo escuro, superfícies suaves claras)
- `--amarelo`: `#FFC629` — amarelo-ouro vibrante (outline de hover `4px solid #FFC629`, núcleos, destaques de vitória/prêmios, pinos e selos)
- `--verde-circuito`: `#005A43` (base), `#0B6B51` (dot-matrix 20×20), `#2F9A78` (trilhas geométricas)
- `--teal-accent`: `#1B8C8B` — teal intermediário para órbitas/detalhes

### Superfícies e Tipografia
- Fundo da página (`body`): `linear-gradient(115deg, #06303A, #001F40 62%, #003A48)` (`background-attachment: fixed`)
- Cards claros: `#FFFFFF` com título `#001F40` e corpo `#3D5670`
- Texto primário no escuro: `#FFFFFF`
- Texto secundário no escuro: `#D8F1EA` (`--brisa`)
- Anel de foco acessível (`:focus-visible`): `3px solid #FFFFFF` (`outline-offset: 3px`)
- Hover de cards: `4px solid #FFC629` (outline firme e geométrico, sem drop-shadow borrado)

## 2. Tipografia
- **Display / Títulos (`h1`, `h2`, grandes números/vencedores):** `Prompt`, `"Segoe UI"`, sans-serif (`font-weight: 700`, `letter-spacing: -0.02em`, `line-height: 1.12`)
- **Corpo / UI / Navegação:** `Nunito`, `"Segoe UI"`, sans-serif (`font-weight: 600` e `700`, `line-height: 1.4`)
- Importar via Google Fonts (`Prompt:wght@600;700;800` e `Nunito:wght@500;600;700;800`) com fallback `"Segoe UI", sans-serif`.

## 3. Identidade, Logotipo e Ilustrações
- **Assinatura no Header (esquerda):** Ícone geométrico minimalista à esquerda + pill verde esmeralda (`#03AB80`, `border-radius: 999px`) com rótulo em minúsculas brancas (ex.: `sorteios` ou `comunicação`) empilhado diretamente sobre `imediato` em branco negrito minúsculo (`Prompt`, `700`).
- **Símbolo / Favicon:** Forma geométrica orgânica em `#03AB80` + detalhes em `#59CCA7` e `#FFC629`.
- **Estilo de ilustrações e ícones:** SVG geométrico flat, traços arredondados (`stroke-linecap="round"`, `stroke-linejoin="round"`), linhas limpas, padrão dot-matrix sutil (`20x20`) como textura de fundo tecnológica, pontos focais em `#FFC629` (amarelo-ouro).

## 4. Linguagem Visual & Ritmo
- **Tema:** Dark-mode-first (`color-scheme: dark`) com fundo atmosférico petróleo-marinho + contraste cirúrgico com cards brancos (`#FFFFFF`) e superfícies escuras translúcidas/sólidas (`#04303B` / `#06303A`) com bordas nítidas.
- **Raios de borda:** `12px` em cards e painéis principais, `8px` em links/botões da barra superior (`8px 8px 0 0` no ativo), `999px` em pills e badges.
- **Elevação:** Visual flat, nítido e moderno — zero sombras pesadas/sujas. Hierarquia construída por contraste de superfície (`#001F40` / `#04303B` / `#FFFFFF`), bordas claras/sutis e destaque `4px solid #FFC629` em estados interativos.
- **Barra superior:** `min-height: 60px`, logo à esquerda, menu horizontal limpo à direita com item ativo em `#59CCA7` + `box-shadow: inset 0 -3px #59CCA7` e hover em `#0E4A55`.
- **Tom de voz:** Português do Brasil acolhedor, direto, energético e moderno — voltado para engajamento real do time.
