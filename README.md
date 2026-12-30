# Imediato Sorteios

Arena interativa de sorteios para telão, eventos internos e convenções no estilo visual da **Imediato Comunicação Interna**.

**Demo online (GitHub Pages):** https://offlucas-off.github.io/imediato-sorteios/

---

## Formatos de Sorteio (4 jogos)

1. **Roleta da Sorte (`1`)** — Roda animada com ponteiro físico, desaceleração cinematográfica e leitura instantânea do item no ponteiro.
2. **Caça-Níquel (`2`)** — Três tambores sincronizados com revelação dramática e destaque central para telão.
3. **Corrida Turbo (`3`)** — Disputa ao vivo em pista com chegada emocionante e vencedor em destaque.
4. **Cartas Misteriosas (`4`)** — Grade interativa de cartas viráveis com revelação surpresa.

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
