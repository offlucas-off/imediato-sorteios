# Imediato Sorteios

Arena interativa de sorteios para telão, eventos internos e convenções no estilo visual da **Imediato Comunicação Interna**.

**Demo online (GitHub Pages):** https://offlucas-off.github.io/imediato-sorteios/

---

## Formatos de Sorteio (4 jogos)

1. **Roleta da Sorte (`1`)** — Roda animada com ponteiro físico, desaceleração cinematográfica e leitura instantânea do item no ponteiro.
2. **Caça-Níquel (`2`)** — Três tambores sincronizados com revelação dramática e destaque central para telão.
3. **Corrida Turbo (`3`)** — Disputa ao vivo em pista com chegada emocionante e vencedor em destaque.
4. **Cartas Misteriosas (`4`)** — Grade interativa de cartas viráveis com revelação surpresa.

## Modo Sorteio Tenso (`T`)

- Ative ou desative o **Sorteio Tenso** pelo botão dedicado na barra do palco ou pela tecla `T` (disponível tanto no **Modo Operação** quanto no **Modo Telão**).
- Adiciona suspense aleatório, reviravoltas imprevisíveis e trilhas/SFX procedurais de tensão nos **4 formatos**, mantendo 100% de justiça estatística no sorteio:
  - **Roleta da Sorte:** desaceleração dramática com câmera lenta no ponteiro, quase-paradas e viradas inesperadas.
  - **Caça-Níquel:** 3º tambor estendido com *slow-roll*, quase-acertos e batimentos cardíacos procedurais.
  - **Corrida Turbo:** roteiros aleatórios de prova (*virada milagrosa*, *foto-finish* e *caos na pista*) com alertas ao vivo no palco.
  - **Cartas Misteriosas:** suspense crescente antes da virada 3D tanto na escolha da plateia quanto no holofote automático.
- O modal de vencedor sinaliza com o selo discreto **Tenso** quando o sorteio ocorreu nesse modo.

## Duas Camadas Independentes (Pessoas & Prêmios Corporativos)

- **Pessoas** e **Prêmios Corporativos** possuem listas, contadores, presets e opção de remoção automática independentes, persistidos em `localStorage`.
- **Fluxo combinado (`Pessoa → Prêmio`):** após sortear um participante na camada **Pessoas**, o modal de vencedor oferece o botão **"Sortear Prêmio para \<Nome\>"**, que alterna automaticamente para a camada **Prêmios**, exibe o banner dourado de destinatário acima do palco e registra o vínculo completo no **Histórico** (com exportação em CSV e cópia rápida).
- **12 brindes corporativos padrão** já carregados (`Caneta Executiva Imediato`, `Caderno Capa Dura Personalizado`, `Bottom Exclusivo da Equipe`, `Caneca Térmica Imediato`, `Garrafa Squeeze Inox`, entre outros) + **6 presets categorizados**.

## Áudio Procedural (Web Audio API)

- Sintetizador procedural 100% nativo no navegador (sem arquivos MP3 externos): efeitos sonoros para cliques, roleta, tambores, corrida, cartas e fanfarra de vitória.
- 3 trilhas de fundo opcionais (**Upbeat Lounge**, **Game Show**, **Chill Lo-Fi**), controle de volume e silenciamento rápido.

## Atalhos de Teclado do Apresentador

| Tecla | Ação |
| :---: | :--- |
| `Espaço` | Iniciar sorteio / próximo sorteio |
| `L` | Alternar camada (**Pessoas** ↔ **Prêmios**) |
| `T` | Ativar / desativar **Sorteio Tenso** (suspense e reviravoltas) |
| `F` | Alternar **Modo Telão** (tela limpa para projeção) |
| `M` | Silenciar / ativar áudio |
| `1` – `4` | Alternar entre os 4 formatos de sorteio |
| `Esc` | Fechar modal de vencedor |

## Desenvolvimento Local

```bash
npm install
npm run dev
```

Build de produção (usado automaticamente no deploy para o GitHub Pages):

```bash
npm run build
npm run preview
```
