# Especificação de Produto & Direção Criativa — Aplicativo de Sorteios Interativos para Telão

> **Versão:** 1.0 (Decisões de Grill-the-Prompt consolidadas)
> **Público-alvo:** Equipes de Comunicação Interna, RH, Endomarketing e facilitadores de eventos corporativos (reuniões *all-hands*, confraternizações, treinamentos, retrospectivas e dinâmicas de integração).
> **Ambiente principal:** Projeção em telão, TV 4K/Full HD (1080p) ou compartilhamento de tela em eventos híbridos, operado por um apresentador via teclado ou mouse.

---

## 1. Resumo da Pesquisa e Referências Técnicas

As decisões abaixo combinam boas práticas de interfaces *10-foot UI* (TV/projetor), mecânicas de *game shows* corporativos, física 2D em Canvas e síntese de áudio procedural em Web Audio API.

### 1.1 Interface para Telão / Projetor (10-Foot UI)
- **Escala tipográfica para distância:** Textos de 14–16px são ilegíveis a 3+ metros. Em telas 1080p de projeção, o texto de leitura no palco deve iniciar em **28px–34px** e títulos principais entre **48px–72px**, com fontes *sans-serif* limpas em pesos **Regular, Medium ou Bold** (evitar pesos *Light/Thin* que somem em projetores) — `[só na busca]` (uiuxatlas.com, typographymaster.com, digitalsignage.com).
- **Regra de distância:** Altura mínima do texto ≈ Distância de visualização (em pés) ÷ 25 (em polegadas); linhas curtas (máximo de 6–7 palavras) para leitura rápida pela plateia — `[só na busca]` (digitalsignage.com, uxdesign.cc).
- **Contraste e fundo seguro:** Mirar contraste mínimo de **7:1** para texto principal e **4.5:1** para elementos de UI grandes, compensando luz ambiente de auditórios. **Evitar preto puro (`#000000`)** com branco brilhante, pois gera *blooming* e rastros em TVs OLED/LED; usar tons escuros profundos (ex.: `#0B0F1A` a `#121624`) — `[só na busca]` (uxdesign.cc, uiuxatlas.com).
- **Margens seguras (Safe Area):** TVs sofrem *overscan* e projetores sofrem corte de borda (*keystone*). Manter todo conteúdo crítico dentro de uma **zona segura de 85%–90%** (margem de 5% a 8%, equivalente a ~64px–96px em 1080p no Modo Telão) — `[só na busca]` (medium.com, smashingmagazine.com).
- **Estados de foco óbvios:** Combinar 3 sinais no elemento ativo/focado: aumento de escala (~1.05x–1.1x), mudança clara de luminância/cor e anel de foco espesso — `[só na busca]` (uiuxatlas.com).

### 1.2 Mecânicas de Sorteio para Eventos ao Vivo
- **Variedade de ritmo e participação:** Combinar mecânicas individuais rápidas (*Spinning Wheel*), suspense em etapas (*Slot Machine*), disputa coletiva simultânea (*Race* com narração ao vivo) e revelação interativa com a plateia (*Cartas/Caixas*) evita fadiga visual em eventos com múltiplos sorteios — `[só na busca]` + `[dedução]` (google.com / guia de gamificação de eventos ao vivo).
- **Teatro de palco e áudio:** Efeitos sonoros representam metade do engajamento em sorteios presenciais: tiques sincronizados, travas mecânicas, *slow-roll* de suspense e fanfarra de vitória — `[só na busca]` (google.com).
- **Eliminação de tempo morto:** Permitir trocar de lista/preset ou sortear novamente com um único toque (`Space`), sem telas burocráticas entre rodadas — `[só na busca]` + `[dedução]`.

### 1.3 Física de Roleta e Síntese Procedural de Áudio (Web Audio API)
- **Cinemática rotacional da Roleta:** Usar `angularVelocity` com impulso inicial aleatório + desaceleração contínua (`friction` exponencial combinada com micro-decaimento linear no final para parada limpa e decidida, sem arrastar infinitamente) — `[só na busca]` + `[dedução]`.
- **Ponteiro (Flapper) com física mola-amortecedor:** Modelar o ponteiro no topo com Lei de Hooke (`acceleration = -k * angle - damping * velocity`), recebendo impulso proporcional à velocidade angular da roleta sempre que um pino de divisão de fatia cruza o topo — `[só na busca]`.
- **Som de *tick-tick-tick* procedural:** Oscilador `triangle` com queda rápida de frequência (`800Hz -> 40Hz` em ~25–30ms) e envelope curto de ganho, somado a um micro-estalo de ruído branco filtrado (*bandpass* ~2.2kHz) para textura realista de pino batendo na palheta, disparado exatamente no cruzamento de fronteira de fatia (com *debounce* por índice de fatia) — `[só na busca]` + `[dedução]` (stackoverflow.com, zellio.io, css-tricks.com).
- **Música de fundo procedural sem drift:** Implementar o padrão **Lookahead Scheduler** (Chris Wilson): `setInterval` leve (25ms) agendando notas até `100ms` à frente no relógio de hardware `audioCtx.currentTime`, usando filtros `BiquadFilterNode` (*low-pass*) e rampas de ganho suaves para evitar cliques/estalos — `[só na busca]` (web.dev).

---

## 2. Decisões de Produto (Grill-the-Prompt Fechado)

### 2.1 Identidade e Experiência Geral
- **Estética:** Palco de *Game Show Moderno* em tema escuro profundo (`#0B1020` / `#131A2E`), acentos luminosos de alta saturação (dourado `#FACC15`, ciano `#22D3EE`, magenta `#F43F5E`, esmeralda `#10B981`, índigo `#6366F1`), tipografia geométrica forte e zero poluição visual no palco — `[dedução]`.
- **Arquitetura de Tela (2 Modos):**
  1. **Modo Operação (Padrão):** Barra superior compacta (seletor dos 4 jogos, controles de áudio/trilha, botão Modo Telão `F`) + Palco central amplo (~70%–75% da largura) + Painel lateral recolhível (~25%–30%) com Lista de Participantes, Presets, Toggle de Remoção Automática e Histórico.
  2. **Modo Telão (`F`):** Aciona Fullscreen API, oculta o painel lateral, reduz a barra superior a controles discretos de palco (que esmaecem após inatividade do mouse) e expande o jogo para o centro com **margem segura de 5%–8%**.

---

## 3. Os 4 Formatos de Jogo (Mecânicas Distintas)

Todos os 4 formatos compartilham exatamente a mesma **lista ativa de participantes/itens**, respeitam o toggle **"Remover sorteado automaticamente"** e alimentam o mesmo **Histórico de Sorteios** e **Modal de Vencedor Gigante**.

> **Regra de Integridade Estatística (Comum aos 4 formatos):** O sorteio deve ser **uniformemente justo** (`crypto.getRandomValues` quando disponível, com fallback para `Math.random`), sem viés de posição, cor ou tamanho de texto. Caso haja menos de 2 itens ativos, o botão de sortear informa claramente o apresentador (com 1 item, permite revelar o último restante ou restaurar a lista).

### Formato 1 (Obrigatório): Roleta da Sorte (`1`)
- **Dinâmica de palco:** Clássico de alta tensão auditiva e visual. Ideal para sorteios rápidos de prêmios, brindes e desafios.
- **Visual e Física (Canvas 2D DPR-aware):**
  - Roda centralizada de grande diâmetro (até ~75% da altura útil do palco no Modo Telão), moldura metálica com luzes/LEDs pulsantes sincronizados ao giro.
  - Fatias coloridas com alto contraste para o texto radial legível (truncamento elegante + ajuste dinâmico de fonte conforme quantidade de itens: de 2 até 60+ participantes).
  - Pinos brancos/dourados na borda entre cada fatia.
  - Ponteiro (*flapper*) no topo (12h) com simulação **mola-amortecedor**: cada pino que passa deflete o ponteiro proporcionalmente à velocidade da roda e ele ricocheteia de volta.
  - Desaceleração realista de **5 a 7 segundos** (impulso inicial forte + fricção suave + parada nítida, nunca parando exatamente em cima da linha divisória — se cair muito próximo de uma fronteira, aplica micro-impulso natural antes de parar).
- **Áudio sincronizado:** A cada cruzamento de pino/fatia, dispara o `playPegTick(speedRatio)` — rápido no início (*trrrrrr...*) e espaçado no final (*tick... tick... ... tick!*).

### Formato 2: Caça-Níquel de Sorteio / Slot Machine (`2`)
- **Dinâmica de palco:** Suspense teatral em 3 atos com ritmo de *game show* de TV. Ideal para anúncios de grandes prêmios ou revelações dramáticas.
- **Visual e Mecânica:**
  - Gabinete luminoso estilizado ocupando o centro do telão com **3 rolos verticais gigantes** e linha central de pagamento destacada (moldura dourada + setas laterais).
  - Ao acionar (`Space` ou alavanca/botão "PUXAR"), os 3 rolos giram em alta velocidade exibindo os nomes/itens da lista em faixa vertical contínua.
  - **Parada sequencial em 3 atos (~4,5s a 5,5s no total):**
    1. **Rolo 1 trava** (~1,8s) no nome sorteado (com *overshoot* elástico e som grave `clunk`).
    2. **Rolo 2 trava** (~3,0s) confirmando o mesmo nome sorteado (tensão sobe; luzes do gabinete piscam mais rápido).
    3. **Rolo 3 entra em *slow-roll*** (~1,5s finais desacelerando quadro a quadro) até cravar o nome vencedor no centro, disparando o efeito *JACKPOT!* e abrindo o modal de vitória.
  - Para listas curtas ou longas, os nomes exibidos nos rolos mantêm tipografia gigante (`>= 32px` no telão) com fundo de alto contraste por célula.

### Formato 3: Corrida Turbo / Pista de Participantes (`3`)
- **Dinâmica de palco:** Energia coletiva máxima — toda a sala torce e o apresentador narra as ultrapassagens ao vivo (*play-by-play*). Ideal para sorteios de nomes de colaboradores.
- **Visual e Mecânica:**
  - Pista horizontal estilizada com linha de largada, marcações de distância (25%, 50%, 75%) e linha de chegada quadriculada.
  - **Escalabilidade de lista:**
    - Até **10 itens**: todos correm em raias individuais grandes e super legíveis, cada um com avatar/corredor colorido (ícone geométrico/foguete/carro/bolinha numerada) e etiqueta de nome em alto contraste.
    - Mais de **10 itens**: o sistema sorteia de forma justa uma bateria finalista de até 10 corredores (garantindo que o vencedor estatístico da lista inteira esteja presente e com chance 100% justa) — com aviso discreto no topo da pista *"Bateria Final — 10 de N participantes"* — mantendo legibilidade impecável no telão.
  - **Coreografia da Corrida (~6 a 7 segundos):**
    - Contagem regressiva rápida de largada: `3 - 2 - 1 - JÁ!` (1,2s total, ágil).
    - Corredores avançam com variações de velocidade, pequenos *boosts* visuais (rastro luminoso) e trocas de liderança nos primeiros 75% da pista para gerar emoção.
    - Nos últimos 25% (*sprint final*), a física conduz o vencedor pré-sorteado (ou líder natural sem viés) a cruzar a linha quadriculada com foto-finish e explosão de faíscas.

### Formato 4: Cartas Misteriosas / Cofres Premiados (`4`)
- **Dinâmica de palco:** Interação direta com o público ("Qual número vocês escolhem?"). Ideal para dinâmicas de quebra-gelo, temas de retrospectiva e sorteios onde um voluntário escolhe a carta no telão.
- **Visual e Mecânica:**
  - Grade limpa e centralizada de **6 a 12 cartas numeradas** (adaptada ao tamanho da lista: `min(itensAtivos.length, 12)`), com verso luxuoso (padrão geométrico + número gigante `01`, `02`, ... legível do fundo da sala).
  - Botão/atalho **"Embaralhar"** (ou início automático da rodada): executa animação fluida de embaralhamento (*shuffle* com deslocamento suave das cartas e som de *whoosh*), escondendo qual item está atrás de cada carta.
  - **Dois modos de revelação:**
    - **Escolha da Plateia (Clique):** O apresentador clica na carta gritada pela plateia; a carta cresce, gira em 3D (`rotateY(180deg)`) e revela o item sorteado (atribuído de forma 100% justa de todo o pool ativo no momento do embaralhamento).
    - **Escolha Rápida (`Space`):** Se o apresentador apertar `Space`, o destaque percorre rapidamente as cartas (*spotlight* com cliques sonoros) e trava aleatoriamente em uma delas, virando-a automaticamente.
  - Opção de iniciar nova rodada embaralhada imediatamente após a revelação.

---

## 4. Especificação de Áudio Procedural (Web Audio API)

**Princípio Zero-Dependência:** Todo som (efeitos e trilhas de fundo) é sintetizado em tempo real via **Web Audio API**. Não há dependência de arquivos `.mp3`/`.wav` externos nem risco de links quebrados em redes corporativas restritas.

### 4.1 Arquitetura do Motor de Áudio (`AudioEngine`)
- **Inicialização segura:** O `AudioContext` é criado/retomado (`resume()`) no primeiro gesto do usuário (clique ou tecla), respeitando políticas de autoplay dos navegadores — `[só na busca]` (zellio.io).
- **Grafo de Ganho (Mixer):**
  - `masterGain` (controlado pelo slider de volume 0–100% e pelo toggle Mute `M`).
  - `musicGain` -> `masterGain` (com suporte a *ducking* automático: cai para 25% durante a fanfarra de vitória e sobe suavemente em 1,2s após fechar o modal).
  - `sfxGain` -> `masterGain` (sempre audível acima da trilha).
- **Lookahead Scheduler para Música:**
  - `lookahead = 25ms`, `scheduleAheadTime = 0.1s` (100ms), agendamento ancorado em `audioCtx.currentTime` — `[só na busca]` (web.dev).

### 4.2 Trilhas de Fundo Opcionais (4 Modos)
O apresentador alterna entre as trilhas em um seletor compacto na barra superior:
1. **`Desligada` (Off):** Apenas efeitos sonoros (SFX) ativos. (Recomendado como padrão inicial ou facilmente ligável em 1 clique para evitar surpresa sonora ao abrir a página.)
2. **`Upbeat Lounge` (112 BPM):** Progressão alegre em Dó Maior / Lá Menor com *pads* mornos filtrados (*low-pass* 600Hz), baixo `triangle` sincopado e chimbal sintético suave (ruído filtrado *high-pass*). Clima de abertura de evento corporativo.
3. **`Game Show` (124 BPM):** Ritmo energético de auditório com baixo pulsante em oitavas, arpejos curtos de onda `square`/`triangle` filtrados e marcação percussiva clara. Clima de sorteio de prêmios.
4. **`Chill Lo-Fi` (78 BPM):** Acordes com sétima suaves (*sawtooth* com filtro *low-pass* 420Hz e ataque lento), sub-baixo redondo e pulso minimalista. Clima de retrospectiva e quebra-gelo.

### 4.3 Biblioteca de SFX Procedurais
| Evento | Síntese Web Audio |
|---|---|
| **Tick da Roleta** (`playPegTick`) | Oscilador `triangle` 800Hz→40Hz (28ms) + burst curto de ruído branco filtrado (*bandpass* 2200Hz, 12ms). Ganho e pitch variam sutilmente com a velocidade angular. |
| **Giro / Trava do Caça-Níquel** | Clique rápido durante o giro + trava grave (`sine` 180Hz→55Hz + clique metálico `triangle` 1200Hz) nos Rolos 1 e 2 + pulso crescente no *slow-roll* do Rolo 3. |
| **Largada & Sprint da Corrida** | 3 bipes curtos (`sine` 440Hz) + bipe agudo de largada (`880Hz`, 350ms) + *whoosh* curto em ultrapassagens/turbos. |
| **Embaralhar & Virar Carta** | *Whoosh* (ruído branco com filtro *bandpass* varrendo 400Hz→1800Hz) + *snap* seco ao virar a carta. |
| **Fanfarra de Vitória** | Arpejo triunfante em tríade maior (`C5, E5, G5, C6` + acorde final brilhante com leve *detune* e decaimento de 1.2s) + estalos sutis de confete. |
| **Clique de UI** | Micro-pulso limpo (`sine` 600Hz→300Hz, 15ms) em volume baixo. |

---

## 5. Recursos do Apresentador e Comunicação Interna

### 5.1 Gerenciador de Participantes / Itens
- **Entrada multilinha:** Área de texto para colar listas diretamente do Excel, Google Sheets, Teams ou Slack (1 item por linha).
- **Ações rápidas:**
  - Adição rápida de item único.
  - Remoção de linhas vazias automática + botão "Remover duplicados" + botão "Embaralhar lista".
  - Visualização em **chips coloridos** (com a mesma cor da fatia/corredor) permitindo remover um item específico em 1 clique.
  - Contador visível: `Ativos: X` (e `Removidos: Y`, quando o modo sem repetição estiver ligado).

### 5.2 Presets Prontos de Comunicação Interna
Botões de carregamento em 1 clique (com confirmação apenas se houver edição customizada não salva, ou troca instantânea fluida):
1. **Time / Participantes** (10 itens): `Ana Paula`, `Bruno Silva`, `Camila Rocha`, `Diego Mendes`, `Fernanda Lima`, `Gabriel Costa`, `Juliana Alves`, `Lucas Ferreira`, `Mariana Souza`, `Rafael Oliveira`.
2. **Quebra-Gelo & Desafios** (8 itens): `Qual foi seu melhor café da semana?`, `Mostre a aba mais aleatória aberta`, `Conte um fato curioso sobre você`, `Indique uma série ou filme`, `Qual música define sua semana?`, `Um talento escondido seu`, `Se tivesse um superpoder hoje...`, `Elogie alguém do time agora!`.
3. **Prêmios & Brindes** (8 itens): `Day Off Premiado`, `Vale-Presente R$ 200`, `Kit Café Especial`, `Almoço por Conta da Casa`, `Fone Bluetooth`, `Mochila Corporativa`, `Livro à Escolha`, `Voucher Cinema + Pipoca`.
4. **Temas de Retrospectiva** (8 itens): `Vitória que mereceu aplauso`, `Gargalo que precisamos destravar`, `Aprendizado da semana`, `Ideia fora da caixa`, `O que podemos simplificar?`, `Parceria que fez diferença`, `Risco no radar`, `Próximo experimento do time`.

### 5.3 Controle de Repetição, Histórico e Persistência
- **Toggle "Remover sorteado automaticamente":**
  - Quando ligado, ao concluir o sorteio (ou ao fechar o modal de vitória), o vencedor sai da lista ativa e entra na lista de "Já sorteados".
  - Botão **"Restaurar todos"** devolve todos os sorteados para a lista ativa em 1 clique.
- **Painel de Histórico de Sorteios:**
  - Lista cronológica inversa exibindo: `#Ordem`, `Nome/Item sorteado`, `Badge do formato usado` (Roleta / Slot / Corrida / Cartas) e `Horário (HH:MM)`.
  - Botões: **Copiar Histórico** (texto formatado para colar no Teams/Slack/WhatsApp), **Exportar CSV** (download UTF-8) e **Limpar Histórico**.
- **Persistência (`localStorage`):**
  - Salva automaticamente sob chave dedicada (ex.: `sorteios_telao_v1`): lista ativa, itens removidos, histórico, formato ativo (`1-4`), toggle de remoção automática, volume mestre, estado mute e trilha de fundo selecionada.

### 5.4 Modal de Vencedor Gigante & Confete
- **Legibilidade à distância:** Overlay escuro translúcido com cartão central de alto destaque, rótulo superior (`PARABÉNS!` / `SORTEADO!`), nome do vencedor em tipografia gigante responsiva (`clamp(2.75rem, 7vw, 6.5rem)`, peso 800, contraste >= 7:1) e selo do formato utilizado.
- **Confete em Canvas dedicado:** Explosão imediata de 120–160 partículas coloridas com gravidade, arrasto do ar e rotação 3D simulada a 60fps, encerrando suavemente sem pesar na CPU.
- **Ações no Modal:** Botão primário **"Continuar / Próximo Sorteio (`Space`)"** e botão secundário **"Fechar (`Esc`)"**.

### 5.5 Atalhos de Teclado do Apresentador
Todos os atalhos são ignorados automaticamente quando o foco está dentro de um `<input>` ou `<textarea>`, garantindo que digitar nomes nunca dispare ações acidentais:

| Tecla | Ação |
|---|---|
| `Space` | Inicia o sorteio no formato atual (ou fecha o Modal de Vencedor se estiver aberto) |
| `F` | Alterna **Modo Telão** (Fullscreen + oculta painel lateral + aplica Safe Area) |
| `M` | Alterna **Mudo Global** (silencia/restaura SFX e Música) |
| `1` / `2` / `3` / `4` | Alterna entre Roleta (`1`), Caça-Níquel (`2`), Corrida (`3`) e Cartas (`4`) (bloqueado durante animação em curso) |
| `Esc` | Fecha o Modal de Vencedor ou recolhe o painel lateral |

Uma legenda discreta dos atalhos (`Espaço: Sortear · F: Telão · M: Mudo · 1-4: Jogos`) fica visível no rodapé do palco para o apresentador consultar sem esforço.

---

## 6. Critérios de Qualidade e Aceite (Checklist para Implementação)

1. **Legibilidade no Telão (1920x1080 e 1280x720):** Nenhum texto de palco abaixo de 20px; nome do vencedor acima de 64px; contraste mínimo 7:1 no texto principal; margem segura de 5%–8% no Modo Telão.
2. **Roleta Realista:** Física suave a 60fps, ponteiro com ricochete real nos pinos, som `tick-tick-tick` rigorosamente sincronizado com a passagem de cada pino/fatia, e correspondência exata entre a fatia apontada pelo ponteiro e o nome anunciado no modal de vencedor.
3. **4 Formatos Genuinamente Distintos:** Roleta, Caça-Níquel, Corrida e Cartas Misteriosas totalmente jogáveis, com animações polidas, sem erros de console e respeitando a mesma lista e histórico.
4. **Áudio 100% Procedural Funcional:** 4 opções de trilha (Off, Upbeat Lounge, Game Show, Chill Lo-Fi), SFX distintos por jogo, slider de volume, mute `M` e *ducking* automático sem cliques/distorções.
5. **Robustez Operacional:** Suporte a listas de 2 até 60+ itens sem quebrar layout; persistência em `localStorage`; remoção automática de sorteados funcionando nos 4 jogos; atalhos `Space`, `F`, `M`, `1-4` bloqueados durante edição de texto.
