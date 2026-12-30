import './styles/tokens.css';
import './styles/app.css';

import { store, PRESETS, getItemColor, getContrastText } from './state/store.js';
import { soundEngine } from './audio/soundEngine.js';
import { createRouletteGame } from './games/rouletteGame.js';
import { createSlotGame } from './games/slotGame.js';
import { createRaceGame } from './games/raceGame.js';
import { createCardsGame } from './games/cardsGame.js';
import { createConfetti } from './ui/confetti.js';
import {
  brandMarkSvg,
  tenseIconSvg,
  layerIconSvg,
  gameIconSvg,
  volumeIconSvg,
  musicNoteIconSvg,
  fullscreenIconSvg,
  sidebarToggleIconSvg,
  presetIconSvg,
  actionIconSvg,
} from './ui/brandIcons.js';

const GAMES = [
  { id: 'roulette', key: '1', label: 'Roleta', fullName: 'Roleta da Sorte', factory: createRouletteGame },
  { id: 'slot', key: '2', label: 'Caça-Níquel', fullName: 'Caça-Níquel', factory: createSlotGame },
  { id: 'race', key: '3', label: 'Corrida Turbo', fullName: 'Corrida Turbo', factory: createRaceGame },
  { id: 'cards', key: '4', label: 'Cartas Misteriosas', fullName: 'Cartas Misteriosas', factory: createCardsGame },
];

const TRACK_OPTIONS = [
  { id: 'off', label: 'Sem trilha' },
  { id: 'lounge', label: 'Upbeat Lounge' },
  { id: 'gameshow', label: 'Game Show' },
  { id: 'lofi', label: 'Chill Lo-Fi' },
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(str, maxLen = 24) {
  const clean = String(str ?? '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

function bootstrapApp() {
  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = `
    <div class="app-shell" id="app-shell" data-layer="people">
      <header class="app-header" id="app-header">
        <div class="brand-lockup" aria-label="Imediato Sorteios">
          ${brandMarkSvg()}
          <div class="brand-wordmark">
            <span class="brand-pill">sorteios</span>
            <span class="brand-name">imediato</span>
          </div>
        </div>

        <nav class="game-nav" id="game-nav" aria-label="Formatos de sorteio">
          ${GAMES.map(
            (g) => `
              <button
                type="button"
                class="game-nav-btn"
                data-game-id="${g.id}"
                aria-pressed="false"
                title="${g.fullName} (Tecla ${g.key})"
              >
                ${gameIconSvg(g.id)}
                <span>${g.label}</span>
                <span class="game-nav-key">${g.key}</span>
              </button>
            `
          ).join('')}
        </nav>

        <div class="header-controls">
          <div class="audio-cluster" aria-label="Controles de áudio">
            <label class="track-select-wrap" title="Trilha de fundo procedural">
              ${musicNoteIconSvg()}
              <span class="sr-only">Trilha de fundo</span>
              <select class="track-select" id="track-select" aria-label="Trilha de fundo">
                ${TRACK_OPTIONS.map(
                  (t) => `<option value="${t.id}">${t.label}</option>`
                ).join('')}
              </select>
            </label>

            <input
              type="range"
              id="volume-slider"
              class="volume-slider"
              min="0"
              max="100"
              step="1"
              aria-label="Volume geral"
              title="Volume geral"
            />

            <button
              type="button"
              id="mute-btn"
              class="icon-btn"
              aria-label="Silenciar áudio (M)"
              title="Silenciar áudio (M)"
            ></button>
          </div>

          <button
            type="button"
            id="sidebar-toggle-btn"
            class="icon-btn btn-sidebar-toggle"
            aria-label="Recolher ou expandir painel do apresentador"
            title="Painel do apresentador"
          ></button>

          <button
            type="button"
            id="telao-btn"
            class="icon-btn btn-telao"
            aria-label="Alternar Modo Telão (F)"
            title="Modo Telão (F)"
          >
            <span id="telao-icon"></span>
            <span id="telao-label">Telão</span>
            <span class="kbd-inline">F</span>
          </button>
        </div>
      </header>

      <main class="workspace">
        <section class="stage-column" aria-label="Palco do sorteio">
          <div class="stage-layer-bar" id="stage-layer-bar" aria-label="Camada de sorteio">
            <div
              class="layer-switcher"
              id="stage-layer-switcher"
              role="tablist"
              aria-label="Alternar entre Pessoas e Prêmios Corporativos"
            >
              <button
                type="button"
                role="tab"
                class="layer-pill-btn layer-pill-btn--people is-active"
                data-layer="people"
                aria-selected="true"
                title="Sortear Pessoas (Tecla L)"
              >
                ${layerIconSvg('people', 15)}
                <span>Pessoas</span>
                <span class="layer-pill-count" id="stage-people-count">0</span>
              </button>
              <button
                type="button"
                role="tab"
                class="layer-pill-btn layer-pill-btn--prizes"
                data-layer="prizes"
                aria-selected="false"
                title="Sortear Prêmios Corporativos (Tecla L)"
              >
                ${layerIconSvg('prizes', 15)}
                <span>Prêmios</span>
                <span class="layer-pill-count" id="stage-prizes-count">0</span>
              </button>
              <kbd class="kbd-inline layer-shortcut-kbd" title="Alternar camada (Tecla L)">L</kbd>
            </div>

            <button
              type="button"
              class="tense-toggle-btn"
              id="tense-toggle-btn"
              aria-pressed="false"
              title="Ativar Sorteio Tenso — suspense extra e reviravoltas (Tecla T)"
            >
              <span class="tense-toggle-icon" aria-hidden="true">${tenseIconSvg(15)}</span>
              <span class="tense-toggle-label" id="tense-toggle-label">Tenso</span>
              <span class="tense-toggle-state" id="tense-toggle-state" hidden>ON</span>
              <kbd class="kbd-inline tense-shortcut-kbd">T</kbd>
            </button>

            <div class="recipient-banner" id="recipient-banner" role="status" hidden>
              <span class="recipient-banner-icon" aria-hidden="true">${layerIconSvg('prizes', 15)}</span>
              <span class="recipient-banner-text">
                Sorteando prêmio para: <strong id="recipient-banner-name"></strong>
              </span>
              <button
                type="button"
                class="recipient-banner-clear"
                id="clear-recipient-btn"
                aria-label="Limpar destinatário do prêmio"
                title="Limpar destinatário"
              >
                ${actionIconSvg('close')}
              </button>
            </div>
          </div>

          <div class="game-stage" id="game-stage" data-layer="people"></div>

          <footer class="stage-footer" aria-label="Atalhos de teclado do apresentador">
            <div class="shortcut-strip">
              <span class="shortcut-item"><kbd class="kbd-inline">Espaço</kbd> Sortear</span>
              <span class="shortcut-item"><kbd class="kbd-inline">L</kbd> Camada</span>
              <span class="shortcut-item"><kbd class="kbd-inline">T</kbd> Tenso</span>
              <span class="shortcut-item"><kbd class="kbd-inline">F</kbd> Telão</span>
              <span class="shortcut-item"><kbd class="kbd-inline">M</kbd> Mudo</span>
              <span class="shortcut-item"><kbd class="kbd-inline">1–4</kbd> Jogos</span>
              <span class="shortcut-item"><kbd class="kbd-inline">Esc</kbd> Fechar</span>
            </div>
            <div class="stage-status-pill" id="stage-status-pill">
              <span class="status-dot" aria-hidden="true"></span>
              <span id="stage-count-label">Ativos: 0</span>
            </div>
          </footer>
        </section>

        <aside class="presenter-sidebar" id="presenter-sidebar" aria-label="Painel do apresentador">
          <div class="sidebar-top">
            <div
              class="sidebar-layer-switcher"
              id="sidebar-layer-switcher"
              role="tablist"
              aria-label="Alternar lista entre Pessoas e Prêmios"
            >
              <button
                type="button"
                role="tab"
                class="sidebar-layer-btn sidebar-layer-btn--people is-active"
                data-layer="people"
                aria-selected="true"
              >
                ${layerIconSvg('people', 14)}
                <span>Pessoas</span>
                <span class="sidebar-layer-count" id="sidebar-people-count">0</span>
              </button>
              <button
                type="button"
                role="tab"
                class="sidebar-layer-btn sidebar-layer-btn--prizes"
                data-layer="prizes"
                aria-selected="false"
              >
                ${layerIconSvg('prizes', 14)}
                <span>Prêmios</span>
                <span class="sidebar-layer-count" id="sidebar-prizes-count">0</span>
              </button>
            </div>
            <div class="sidebar-counters" id="sidebar-counters"></div>
          </div>

          <div class="sidebar-tabs" role="tablist" aria-label="Seções do painel">
            <button
              type="button"
              role="tab"
              class="sidebar-tab-btn is-active"
              data-tab="participants"
              aria-selected="true"
            >
              <span id="items-tab-label">Participantes</span>
            </button>
            <button
              type="button"
              role="tab"
              class="sidebar-tab-btn"
              data-tab="presets"
              aria-selected="false"
            >
              Presets
            </button>
            <button
              type="button"
              role="tab"
              class="sidebar-tab-btn"
              data-tab="history"
              aria-selected="false"
            >
              Histórico <span class="tab-count" id="history-tab-count">0</span>
            </button>
          </div>

          <div class="sidebar-body">
            <!-- Aba 1: Lista da Camada Ativa (Participantes ou Prêmios) -->
            <div class="tab-panel is-active" id="tab-participants" role="tabpanel">
              <form class="quick-add-form" id="quick-add-form">
                <input
                  type="text"
                  id="quick-add-input"
                  class="text-input"
                  placeholder="Adicionar participante..."
                  autocomplete="off"
                />
                <button type="submit" class="btn-primary-sm" aria-label="Adicionar item">
                  ${actionIconSvg('plus')}
                  <span>Adicionar</span>
                </button>
              </form>

              <label class="toggle-row" for="auto-remove-toggle">
                <span class="toggle-copy">
                  <span class="toggle-title" id="auto-remove-title">Remover sorteado automaticamente</span>
                  <span class="toggle-desc" id="auto-remove-desc">Evita repetições na mesma rodada</span>
                </span>
                <span class="switch-control">
                  <input type="checkbox" id="auto-remove-toggle" />
                  <span class="switch-track"></span>
                </span>
              </label>

              <div class="restore-banner" id="restore-banner" hidden>
                <span id="restore-banner-text">0 já sorteados</span>
                <button type="button" class="btn-secondary-sm btn-warn-sm" id="restore-removed-btn">
                  ${actionIconSvg('restore')}
                  <span>Restaurar todos</span>
                </button>
              </div>

              <div class="utility-row">
                <button type="button" class="btn-secondary-sm" id="bulk-toggle-btn">
                  ${actionIconSvg('paste')}
                  <span>Colar em lote</span>
                </button>
                <button type="button" class="btn-secondary-sm" id="shuffle-btn">
                  ${actionIconSvg('shuffle')}
                  <span>Embaralhar</span>
                </button>
                <button type="button" class="btn-secondary-sm" id="dedupe-btn">
                  ${actionIconSvg('dedupe')}
                  <span>Sem duplicados</span>
                </button>
              </div>

              <div class="bulk-drawer" id="bulk-drawer" hidden>
                <textarea
                  id="bulk-textarea"
                  class="bulk-textarea"
                  placeholder="Cole sua lista do Excel, Sheets ou Teams (1 item por linha)..."
                ></textarea>
                <div class="bulk-actions">
                  <button type="button" class="btn-secondary-sm" id="bulk-append-btn">
                    Acrescentar
                  </button>
                  <button type="button" class="btn-primary-sm" id="bulk-replace-btn">
                    Aplicar lista
                  </button>
                </div>
              </div>

              <div class="chips-list" id="chips-list"></div>
            </div>

            <!-- Aba 2: Presets -->
            <div class="tab-panel" id="tab-presets" role="tabpanel">
              <div class="presets-list" id="presets-list"></div>
            </div>

            <!-- Aba 3: Histórico -->
            <div class="tab-panel" id="tab-history" role="tabpanel">
              <div class="history-actions">
                <button type="button" class="btn-secondary-sm" id="copy-history-btn">
                  ${actionIconSvg('copy')}
                  <span>Copiar</span>
                </button>
                <button type="button" class="btn-secondary-sm" id="export-csv-btn">
                  ${actionIconSvg('download')}
                  <span>Exportar CSV</span>
                </button>
                <button type="button" class="btn-secondary-sm btn-warn-sm" id="clear-history-btn">
                  ${actionIconSvg('trash')}
                  <span>Limpar</span>
                </button>
              </div>
              <div id="history-container"></div>
            </div>
          </div>
        </aside>
      </main>
    </div>

    <canvas class="confetti-canvas" id="confetti-canvas" aria-hidden="true"></canvas>

    <div
      class="winner-modal-backdrop"
      id="winner-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-modal-name"
      aria-hidden="true"
    >
      <div class="winner-card" id="winner-card" data-layer="people">
        <div class="winner-top-row">
          <span class="winner-hero-icon" id="winner-modal-icon">${actionIconSvg('trophy')}</span>
          <span class="winner-game-badge" id="winner-modal-badge"></span>
          <span class="winner-tense-badge" id="winner-tense-badge" hidden>
            ${tenseIconSvg(14)}
            <span>Tenso</span>
          </span>
        </div>
        <p class="winner-recipient-kicker" id="winner-recipient-kicker" hidden></p>
        <h2 class="winner-name" id="winner-modal-name"></h2>
        <p class="winner-subinfo" id="winner-modal-subinfo"></p>
        <div class="winner-actions">
          <button type="button" class="btn-modal-gold" id="winner-chain-prize-btn" hidden>
            ${actionIconSvg('gift')}
            <span id="winner-chain-prize-label">Sortear Prêmio</span>
          </button>
          <button type="button" class="btn-modal-people" id="winner-back-people-btn" hidden>
            ${actionIconSvg('people')}
            <span>Voltar para Pessoas</span>
          </button>
          <button type="button" class="btn-modal-primary" id="winner-next-btn">
            <span id="winner-next-label">Próximo Sorteio</span>
            <kbd class="kbd-inline">Espaço</kbd>
          </button>
          <button type="button" class="btn-modal-secondary" id="winner-close-btn">
            <span>Fechar</span>
            <kbd class="kbd-inline">Esc</kbd>
          </button>
        </div>
      </div>
    </div>

    <div class="toast-banner" id="toast-banner" role="status" aria-live="polite"></div>
  `;

  // Referências de DOM
  const appShell = document.getElementById('app-shell');
  const appHeader = document.getElementById('app-header');
  const gameNav = document.getElementById('game-nav');
  const gameStage = document.getElementById('game-stage');
  const stageLayerSwitcher = document.getElementById('stage-layer-switcher');
  const stagePeopleCount = document.getElementById('stage-people-count');
  const stagePrizesCount = document.getElementById('stage-prizes-count');
  const tenseToggleBtn = document.getElementById('tense-toggle-btn');
  const tenseToggleLabel = document.getElementById('tense-toggle-label');
  const tenseToggleState = document.getElementById('tense-toggle-state');
  const recipientBanner = document.getElementById('recipient-banner');
  const recipientBannerName = document.getElementById('recipient-banner-name');
  const clearRecipientBtn = document.getElementById('clear-recipient-btn');
  const sidebarLayerSwitcher = document.getElementById('sidebar-layer-switcher');
  const sidebarPeopleCount = document.getElementById('sidebar-people-count');
  const sidebarPrizesCount = document.getElementById('sidebar-prizes-count');
  const itemsTabLabel = document.getElementById('items-tab-label');

  const trackSelect = document.getElementById('track-select');
  const volumeSlider = document.getElementById('volume-slider');
  const muteBtn = document.getElementById('mute-btn');
  const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
  const telaoBtn = document.getElementById('telao-btn');
  const telaoIcon = document.getElementById('telao-icon');
  const telaoLabel = document.getElementById('telao-label');
  const stageStatusPill = document.getElementById('stage-status-pill');
  const stageCountLabel = document.getElementById('stage-count-label');
  const sidebarCounters = document.getElementById('sidebar-counters');
  const historyTabCount = document.getElementById('history-tab-count');

  const quickAddForm = document.getElementById('quick-add-form');
  const quickAddInput = document.getElementById('quick-add-input');
  const autoRemoveToggle = document.getElementById('auto-remove-toggle');
  const autoRemoveTitle = document.getElementById('auto-remove-title');
  const autoRemoveDesc = document.getElementById('auto-remove-desc');
  const restoreBanner = document.getElementById('restore-banner');
  const restoreBannerText = document.getElementById('restore-banner-text');
  const restoreRemovedBtn = document.getElementById('restore-removed-btn');
  const bulkToggleBtn = document.getElementById('bulk-toggle-btn');
  const bulkDrawer = document.getElementById('bulk-drawer');
  const bulkTextarea = document.getElementById('bulk-textarea');
  const bulkAppendBtn = document.getElementById('bulk-append-btn');
  const bulkReplaceBtn = document.getElementById('bulk-replace-btn');
  const shuffleBtn = document.getElementById('shuffle-btn');
  const dedupeBtn = document.getElementById('dedupe-btn');
  const chipsList = document.getElementById('chips-list');
  const presetsList = document.getElementById('presets-list');
  const copyHistoryBtn = document.getElementById('copy-history-btn');
  const exportCsvBtn = document.getElementById('export-csv-btn');
  const clearHistoryBtn = document.getElementById('clear-history-btn');
  const historyContainer = document.getElementById('history-container');

  const confettiCanvas = document.getElementById('confetti-canvas');
  const winnerModal = document.getElementById('winner-modal');
  const winnerCard = document.getElementById('winner-card');
  const winnerModalIcon = document.getElementById('winner-modal-icon');
  const winnerModalBadge = document.getElementById('winner-modal-badge');
  const winnerTenseBadge = document.getElementById('winner-tense-badge');
  const winnerRecipientKicker = document.getElementById('winner-recipient-kicker');
  const winnerModalName = document.getElementById('winner-modal-name');
  const winnerModalSubinfo = document.getElementById('winner-modal-subinfo');
  const winnerChainPrizeBtn = document.getElementById('winner-chain-prize-btn');
  const winnerChainPrizeLabel = document.getElementById('winner-chain-prize-label');
  const winnerBackPeopleBtn = document.getElementById('winner-back-people-btn');
  const winnerNextBtn = document.getElementById('winner-next-btn');
  const winnerNextLabel = document.getElementById('winner-next-label');
  const winnerCloseBtn = document.getElementById('winner-close-btn');
  const toastBanner = document.getElementById('toast-banner');

  // Estado local da UI
  const confetti = createConfetti(confettiCanvas);
  let activeGameId = null;
  let activeGameInstance = null;
  let isBusy = false;
  let isWinnerOpen = false;
  let isSidebarCollapsed = false;
  let isTelao = false;
  let isAudioUnlocked = false;
  let telaoIdleTimer = null;
  let toastTimer = null;
  let lastItemsSignature = '';
  let lastLayerRendered = store.getActiveLayer();
  let pendingItemsSync = false;
  let lastWinnerItem = null;

  // Helpers de Áudio seguro
  function ensureAudioUnlocked() {
    if (typeof soundEngine?.unlock === 'function') {
      soundEngine.unlock();
    }
    if (!isAudioUnlocked) {
      isAudioUnlocked = true;
      const { audio } = store.getState();
      syncAudioEngine(audio);
    }
  }

  function syncAudioEngine(audio) {
    if (!soundEngine) return;
    if (typeof soundEngine.setVolume === 'function') {
      soundEngine.setVolume(audio.volume);
    }
    if (typeof soundEngine.setMuted === 'function') {
      soundEngine.setMuted(audio.muted);
    }
    if (isAudioUnlocked && typeof soundEngine.setTrack === 'function') {
      soundEngine.setTrack(audio.track);
    }
  }

  function playUiClick() {
    ensureAudioUnlocked();
    if (typeof soundEngine?.playUiClick === 'function') {
      soundEngine.playUiClick();
    }
  }

  // Toast
  function showToast(message) {
    toastBanner.textContent = message;
    toastBanner.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastBanner.classList.remove('is-visible');
    }, 2400);
  }

  // Renderização da Camada Ativa (Palco + Sidebar + Banner Destinatário)
  function renderLayerControls(state) {
    const layer = state.activeLayer;
    const isPrizes = layer === 'prizes';
    const counts = store.getLayerCounts();

    appShell.dataset.layer = layer;
    gameStage.dataset.layer = layer;
    stageStatusPill.dataset.layer = layer;

    stagePeopleCount.textContent = String(counts.people);
    stagePrizesCount.textContent = String(counts.prizes);
    sidebarPeopleCount.textContent = String(counts.people);
    sidebarPrizesCount.textContent = String(counts.prizes);

    stageLayerSwitcher.querySelectorAll('.layer-pill-btn').forEach((btn) => {
      const active = btn.dataset.layer === layer;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.disabled = isBusy && !active;
    });

    sidebarLayerSwitcher.querySelectorAll('.sidebar-layer-btn').forEach((btn) => {
      const active = btn.dataset.layer === layer;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.disabled = isBusy && !active;
    });

    const hasRecipient = isPrizes && Boolean(state.pendingRecipient);
    recipientBanner.hidden = !hasRecipient;
    if (hasRecipient) {
      recipientBannerName.textContent = state.pendingRecipient;
      recipientBannerName.title = state.pendingRecipient;
    }

    const isTense = Boolean(state.tenseMode);
    appShell.classList.toggle('is-tense-mode', isTense);
    tenseToggleBtn.classList.toggle('is-active', isTense);
    tenseToggleBtn.setAttribute('aria-pressed', isTense ? 'true' : 'false');
    tenseToggleBtn.disabled = isBusy;
    tenseToggleLabel.textContent = isTense ? 'Sorteio Tenso' : 'Tenso';
    tenseToggleState.hidden = !isTense;
    tenseToggleBtn.title = isTense
      ? 'Desativar Sorteio Tenso (Tecla T)'
      : 'Ativar Sorteio Tenso — suspense extra e reviravoltas (Tecla T)';
  }

  // Renderização de Controles de Header
  function renderHeaderState(state) {
    const navButtons = gameNav.querySelectorAll('.game-nav-btn');
    navButtons.forEach((btn) => {
      const id = btn.dataset.gameId;
      const active = id === state.activeGame;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.disabled = isBusy && !active;
    });

    trackSelect.value = state.audio.track;
    volumeSlider.value = String(Math.round(state.audio.volume * 100));
    muteBtn.innerHTML = volumeIconSvg(state.audio.muted, state.audio.volume);
    muteBtn.classList.toggle('is-muted', state.audio.muted);
    muteBtn.setAttribute(
      'aria-label',
      state.audio.muted ? 'Ativar áudio (M)' : 'Silenciar áudio (M)'
    );
    muteBtn.title = state.audio.muted ? 'Ativar áudio (M)' : 'Silenciar áudio (M)';

    sidebarToggleBtn.innerHTML = sidebarToggleIconSvg(!isSidebarCollapsed);
    sidebarToggleBtn.setAttribute(
      'aria-expanded',
      isSidebarCollapsed ? 'false' : 'true'
    );

    telaoIcon.innerHTML = fullscreenIconSvg(isTelao);
    telaoLabel.textContent = isTelao ? 'Sair' : 'Telão';

    renderLayerControls(state);
  }

  // Renderização do Painel Lateral
  function renderSidebar(state) {
    const layer = state.activeLayer;
    const isPrizes = layer === 'prizes';
    const activeCount = state.items.length;
    const removedCount = state.removedItems.length;

    const layerWord = isPrizes ? 'Prêmios' : 'Pessoas';
    stageCountLabel.textContent =
      removedCount > 0
        ? `${layerWord} ativos: ${activeCount} · Já sorteados: ${removedCount}`
        : `${layerWord} ativos: ${activeCount}`;

    sidebarCounters.innerHTML = `
      <span class="count-badge ${isPrizes ? 'count-badge--prizes' : 'count-badge--active'}">Ativos: ${activeCount}</span>
      ${
        removedCount > 0
          ? `<span class="count-badge count-badge--removed">Removidos: ${removedCount}</span>`
          : ''
      }
    `;

    itemsTabLabel.textContent = isPrizes ? 'Prêmios' : 'Participantes';
    quickAddInput.placeholder = isPrizes
      ? 'Adicionar prêmio corporativo...'
      : 'Adicionar participante...';
    bulkTextarea.placeholder = isPrizes
      ? 'Cole sua lista de brindes ou prêmios (1 prêmio por linha)...'
      : 'Cole sua lista do Excel, Sheets ou Teams (1 participante por linha)...';

    autoRemoveTitle.textContent = isPrizes
      ? 'Remover prêmio após sortear'
      : 'Remover sorteado automaticamente';
    autoRemoveDesc.textContent = isPrizes
      ? 'Ideal para brindes físicos com estoque limitado'
      : 'Evita repetições na mesma rodada';

    historyTabCount.textContent = String(state.history.length);
    autoRemoveToggle.checked = state.autoRemove;

    if (removedCount > 0) {
      restoreBanner.hidden = false;
      restoreBannerText.textContent = isPrizes
        ? removedCount === 1
          ? '1 prêmio já entregue'
          : `${removedCount} prêmios já entregues`
        : removedCount === 1
          ? '1 pessoa já sorteada'
          : `${removedCount} pessoas já sorteadas`;
    } else {
      restoreBanner.hidden = true;
    }

    // Chips da camada ativa
    if (activeCount === 0) {
      chipsList.innerHTML = `
        <div class="empty-panel-box">
          <strong>${isPrizes ? 'Nenhum prêmio ativo' : 'Nenhum participante ativo'}</strong>
          ${
            isPrizes
              ? 'Adicione brindes corporativos acima, carregue um preset de prêmios ou restaure os já sorteados.'
              : 'Adicione participantes acima, carregue um preset ou restaure os itens já sorteados.'
          }
        </div>
      `;
    } else {
      chipsList.innerHTML = state.items
        .map((item, idx) => {
          const bg = getItemColor(idx);
          const fg = getContrastText(bg);
          return `
            <span class="item-chip" style="background:${bg};color:${fg};">
              <span class="item-chip-label" title="${escapeHtml(item)}">${escapeHtml(item)}</span>
              <button
                type="button"
                class="item-chip-remove"
                data-remove-index="${idx}"
                aria-label="Remover ${escapeHtml(item)}"
                title="Remover"
              >
                ${actionIconSvg('close')}
              </button>
            </span>
          `;
        })
        .join('');
    }

    // Presets agrupados por camada (camada ativa primeiro)
    const peoplePresets = PRESETS.filter((p) => p.layer === 'people');
    const prizePresets = PRESETS.filter((p) => p.layer === 'prizes');
    const orderedGroups = isPrizes
      ? [
          { layer: 'prizes', title: 'Prêmios Corporativos', list: prizePresets },
          { layer: 'people', title: 'Pessoas & Dinâmicas', list: peoplePresets },
        ]
      : [
          { layer: 'people', title: 'Pessoas & Dinâmicas', list: peoplePresets },
          { layer: 'prizes', title: 'Prêmios Corporativos', list: prizePresets },
        ];

    presetsList.innerHTML = orderedGroups
      .map(
        (group) => `
          <div class="preset-group">
            <div class="preset-group-header preset-group-header--${group.layer}">
              ${layerIconSvg(group.layer, 14)}
              <span>${group.title}</span>
            </div>
            ${group.list
              .map((preset) => {
                const layerState = state.layers[preset.layer];
                const selected =
                  state.activeLayer === preset.layer &&
                  layerState?.activePresetId === preset.id;
                const layerTag = preset.layer === 'prizes' ? 'Prêmios' : 'Pessoas';
                return `
                  <button
                    type="button"
                    class="preset-card preset-card--${preset.layer}${selected ? ' is-selected' : ''}"
                    data-preset-id="${preset.id}"
                    ${isBusy ? 'disabled' : ''}
                  >
                    <span class="preset-card-head">
                      <span class="preset-title-wrap">
                        ${presetIconSvg(preset.id)}
                        <span class="preset-title">${escapeHtml(preset.name)}</span>
                      </span>
                      <span class="preset-badges">
                        <span class="preset-layer-tag preset-layer-tag--${preset.layer}">${layerTag}</span>
                        <span class="preset-pill">${preset.items.length} itens</span>
                      </span>
                    </span>
                    <p class="preset-desc">${escapeHtml(preset.description)}</p>
                  </button>
                `;
              })
              .join('')}
          </div>
        `
      )
      .join('');

    // Histórico com camada + vínculo Pessoa -> Prêmio
    const hasHistory = state.history.length > 0;
    copyHistoryBtn.disabled = !hasHistory;
    exportCsvBtn.disabled = !hasHistory;
    clearHistoryBtn.disabled = !hasHistory;

    if (!hasHistory) {
      historyContainer.innerHTML = `
        <div class="empty-panel-box">
          <strong>Nenhum sorteio registrado</strong>
          Pressione Espaço ou acione o palco para registrar o primeiro vencedor.
        </div>
      `;
    } else {
      historyContainer.innerHTML = `
        <ol class="history-list">
          ${state.history
            .map((entry) => {
              const isPrizeEntry = entry.layer === 'prizes';
              const badgeColor = entry.color || (isPrizeEntry ? '#FFC629' : '#03AB80');
              const badgeText = getContrastText(badgeColor);
              const layerLabel = isPrizeEntry ? 'Prêmio' : 'Pessoa';
              const displayTitle =
                isPrizeEntry && entry.recipient
                  ? `${entry.recipient} → ${entry.item}`
                  : entry.item;
              const nameHtml =
                isPrizeEntry && entry.recipient
                  ? `<span class="history-recipient">${escapeHtml(entry.recipient)}</span><span class="history-arrow" aria-hidden="true">→</span><span>${escapeHtml(entry.item)}</span>`
                  : escapeHtml(entry.item);

              return `
                <li class="history-item">
                  <span
                    class="history-order"
                    style="background:${badgeColor};color:${badgeText};"
                  >#${entry.order}</span>
                  <div class="history-main">
                    <span class="history-name" title="${escapeHtml(displayTitle)}">${nameHtml}</span>
                    <span class="history-meta">
                      <span class="history-layer-badge history-layer-badge--${isPrizeEntry ? 'prizes' : 'people'}">${layerLabel}</span>
                      <span class="history-game-badge">${escapeHtml(entry.gameName)}</span>
                      <span>${escapeHtml(entry.time || entry.timeLabel || '')}</span>
                    </span>
                  </div>
                </li>
              `;
            })
            .join('')}
        </ol>
      `;
    }
  }

  // Modal de Vencedor Gigante (Pessoas & Prêmios + Fluxo Encadeado)
  function openWinnerModal({ item, gameId, gameName }, entry) {
    isWinnerOpen = true;
    lastWinnerItem = item;

    const layer = entry?.layer || store.getActiveLayer();
    const isPrizes = layer === 'prizes';
    const recipient = isPrizes ? entry?.recipient || null : null;
    const layerTag = isPrizes ? 'Prêmio' : 'Pessoa';
    const effectiveGameName = gameName || 'Sorteio';

    winnerCard.dataset.layer = layer;
    winnerModalIcon.innerHTML = isPrizes ? actionIconSvg('gift-hero') : actionIconSvg('trophy');
    winnerModalBadge.innerHTML = `${gameIconSvg(gameId || store.getState().activeGame)}<span>${escapeHtml(effectiveGameName)} · ${layerTag}</span>`;
    winnerTenseBadge.hidden = !store.getTenseMode();

    if (isPrizes && recipient) {
      winnerRecipientKicker.hidden = false;
      winnerRecipientKicker.innerHTML = `<span class="winner-kicker-emoji" aria-hidden="true">🎉</span> <strong>${escapeHtml(recipient)}</strong> ganhou:`;
    } else {
      winnerRecipientKicker.hidden = true;
      winnerRecipientKicker.textContent = '';
    }

    winnerModalName.textContent = item;

    const parts = [];
    if (entry?.order) parts.push(`Sorteio #${entry.order}`);
    if (entry?.time || entry?.timeLabel) parts.push(entry.time || entry.timeLabel);
    if (entry?.wasRemoved) {
      parts.push(isPrizes ? 'Removido dos prêmios ativos' : 'Removido da lista ativa');
    }
    winnerModalSubinfo.textContent = parts.join(' · ');

    if (isPrizes) {
      winnerChainPrizeBtn.hidden = true;
      winnerBackPeopleBtn.hidden = false;
      winnerNextLabel.textContent = 'Próximo Prêmio';
    } else {
      const shortName = truncateText(item, 22);
      winnerChainPrizeBtn.hidden = false;
      winnerChainPrizeBtn.title = `Sortear Prêmio para ${item}`;
      winnerChainPrizeLabel.textContent = `Sortear Prêmio para ${shortName}`;
      winnerBackPeopleBtn.hidden = true;
      winnerNextLabel.textContent = 'Próximo Sorteio';
    }

    winnerModal.classList.add('is-open');
    winnerModal.setAttribute('aria-hidden', 'false');

    confetti.burst(155);
    requestAnimationFrame(() => {
      if (!isPrizes) {
        winnerChainPrizeBtn.focus();
      } else if (recipient) {
        winnerBackPeopleBtn.focus();
      } else {
        winnerNextBtn.focus();
      }
    });
  }

  function closeWinnerModal() {
    if (!isWinnerOpen) return;
    isWinnerOpen = false;
    winnerModal.classList.remove('is-open');
    winnerModal.setAttribute('aria-hidden', 'true');
    confetti.stop();

    if (pendingItemsSync && activeGameInstance && !isBusy) {
      pendingItemsSync = false;
      activeGameInstance.onItemsChange?.(store.getItems());
    }
  }

  // Alternar Modo Sorteio Tenso (Suspense dramático)
  function handleToggleTenseMode() {
    if (isBusy || isWinnerOpen) return;
    ensureAudioUnlocked();
    const isNowTense = store.toggleTenseMode();
    if (isNowTense) {
      if (typeof soundEngine?.playTenseHeartbeat === 'function') {
        soundEngine.playTenseHeartbeat(0.45);
      } else {
        playUiClick();
      }
      showToast('Sorteio Tenso ativado — suspense extra!');
    } else {
      playUiClick();
      showToast('Sorteio Tenso desativado');
    }
  }

  // Troca de Camada (Pessoas <-> Prêmios)
  function switchLayer(targetLayer, { silent = false } = {}) {
    if (isBusy || isWinnerOpen) return false;
    if (targetLayer === store.getActiveLayer()) return false;
    if (!silent) playUiClick();

    // Fecha drawer de lote se estiver aberto para não sobrescrever a outra camada por acidente
    if (!bulkDrawer.hidden) {
      bulkDrawer.hidden = true;
      bulkToggleBtn.classList.remove('is-active');
    }

    const changed = store.setActiveLayer(targetLayer);
    if (changed && !silent) {
      showToast(
        targetLayer === 'prizes'
          ? 'Camada Prêmios Corporativos ativada'
          : 'Camada Pessoas ativada'
      );
    }
    return changed;
  }

  // Montagem / Troca de Jogos
  function mountGame(gameId) {
    const def = GAMES.find((g) => g.id === gameId) || GAMES[0];
    if (activeGameInstance) {
      try {
        activeGameInstance.unmount?.();
      } catch (err) {
        console.error('[main] unmount error:', err);
      }
      activeGameInstance = null;
    }

    gameStage.innerHTML = '';
    activeGameId = def.id;
    lastItemsSignature = JSON.stringify(store.getItems());
    lastLayerRendered = store.getActiveLayer();

    activeGameInstance = def.factory({
      container: gameStage,
      store,
      soundEngine,
      onBusyChange(busy) {
        isBusy = Boolean(busy);
        renderHeaderState(store.getState());
        updateTelaoIdleTimer();
        if (!isBusy && pendingItemsSync && !isWinnerOpen) {
          pendingItemsSync = false;
          activeGameInstance?.onItemsChange?.(store.getItems());
        }
      },
      onWinner(payload) {
        ensureAudioUnlocked();
        if (typeof soundEngine?.playVictory === 'function') {
          soundEngine.playVictory();
        }
        const entry = store.markWinner(
          payload.item,
          payload.gameId || def.id,
          payload.gameName || def.fullName
        );
        openWinnerModal(
          {
            item: payload.item,
            color: payload.color,
            gameId: payload.gameId || def.id,
            gameName: payload.gameName || def.fullName,
          },
          entry
        );
      },
    });

    activeGameInstance.mount?.();
    scheduleGameResize();
  }

  function scheduleGameResize() {
    requestAnimationFrame(() => {
      activeGameInstance?.resize?.();
    });
    setTimeout(() => {
      activeGameInstance?.resize?.();
    }, 260);
  }

  function switchGame(gameId) {
    if (isBusy || isWinnerOpen) return;
    if (gameId === activeGameId) return;
    playUiClick();
    store.setActiveGame(gameId);
  }

  // Modo Telão (Fullscreen API com fallback CSS seguro)
  function updateTelaoIdleTimer() {
    clearTimeout(telaoIdleTimer);
    appHeader.classList.remove('telao-idle');
    if (!isTelao) return;
    const delay = isBusy ? 1100 : 2800;
    telaoIdleTimer = setTimeout(() => {
      if (isTelao) {
        appHeader.classList.add('telao-idle');
      }
    }, delay);
  }

  async function enterTelao() {
    isTelao = true;
    document.body.classList.add('telao-mode');
    renderHeaderState(store.getState());
    updateTelaoIdleTimer();
    scheduleGameResize();

    if (
      document.fullscreenEnabled &&
      !document.fullscreenElement &&
      typeof document.documentElement.requestFullscreen === 'function'
    ) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // Fallback CSS já está ativo
      }
    }
  }

  async function exitTelao() {
    if (!isTelao) return;
    isTelao = false;
    clearTimeout(telaoIdleTimer);
    appHeader.classList.remove('telao-idle');
    document.body.classList.remove('telao-mode');
    renderHeaderState(store.getState());
    scheduleGameResize();

    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignora erro ao sair do fullscreen
      }
    }
  }

  function toggleTelao() {
    playUiClick();
    if (isTelao) {
      exitTelao();
    } else {
      enterTelao();
    }
  }

  // Ações de Histórico (Copiar e Exportar CSV UTF-8 com Camada e Ganhador)
  async function copyHistoryToClipboard() {
    const history = store.getHistory();
    if (history.length === 0) return;
    const lines = history
      .slice()
      .reverse()
      .map((e) => {
        const layerLabel = e.layer === 'prizes' ? 'Prêmio' : 'Pessoa';
        const label =
          e.layer === 'prizes' && e.recipient
            ? `${e.recipient} → ${e.item}`
            : e.item;
        const timeStr = e.time || e.timeLabel || '';
        return `#${e.order} [${layerLabel}] — ${label} (${e.gameName}, ${timeStr})`;
      });
    const text = `Imediato Sorteios — Histórico\n${lines.join('\n')}`;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('clipboard unavailable');
      }
      showToast('Histórico copiado para a área de transferência');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast('Histórico copiado para a área de transferência');
      } catch {
        showToast('Não foi possível copiar automaticamente');
      }
      document.body.removeChild(ta);
    }
  }

  function exportHistoryCsv() {
    const history = store.getHistory();
    if (history.length === 0) return;
    const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Ordem', 'Camada', 'Ganhador', 'Sorteado', 'Formato', 'Horario', 'DataISO'];
    const rows = history
      .slice()
      .reverse()
      .map((e) => {
        const isPrize = e.layer === 'prizes';
        const camada = isPrize ? 'Prêmio' : 'Pessoa';
        const ganhador = isPrize ? e.recipient || '' : e.item;
        const timeStr = e.time || e.timeLabel || '';
        return [e.order, camada, ganhador, e.item, e.gameName, timeStr, e.timestamp || '']
          .map(csvEscape)
          .join(',');
      });
    const csv = `${header.join(',')}\n${rows.join('\n')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `imediato-sorteios-historico-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Arquivo CSV exportado');
  }

  // Listeners de UI
  gameNav.addEventListener('click', (e) => {
    const btn = e.target.closest('.game-nav-btn');
    if (!btn || btn.disabled) return;
    switchGame(btn.dataset.gameId);
  });

  stageLayerSwitcher.addEventListener('click', (e) => {
    const btn = e.target.closest('.layer-pill-btn');
    if (!btn || btn.disabled) return;
    switchLayer(btn.dataset.layer);
  });

  tenseToggleBtn.addEventListener('click', () => {
    if (tenseToggleBtn.disabled) return;
    handleToggleTenseMode();
  });

  sidebarLayerSwitcher.addEventListener('click', (e) => {
    const btn = e.target.closest('.sidebar-layer-btn');
    if (!btn || btn.disabled) return;
    switchLayer(btn.dataset.layer);
  });

  clearRecipientBtn.addEventListener('click', () => {
    playUiClick();
    store.setPendingRecipient(null);
    showToast('Destinatário do prêmio removido');
  });

  trackSelect.addEventListener('change', () => {
    ensureAudioUnlocked();
    store.setAudioPrefs({ track: trackSelect.value });
  });

  volumeSlider.addEventListener('input', () => {
    ensureAudioUnlocked();
    const vol = Number(volumeSlider.value) / 100;
    store.setAudioPrefs({ volume: vol, muted: vol === 0 ? true : false });
  });

  muteBtn.addEventListener('click', () => {
    ensureAudioUnlocked();
    const { audio } = store.getState();
    store.setAudioPrefs({ muted: !audio.muted });
  });

  sidebarToggleBtn.addEventListener('click', () => {
    playUiClick();
    isSidebarCollapsed = !isSidebarCollapsed;
    appShell.classList.toggle('sidebar-collapsed', isSidebarCollapsed);
    renderHeaderState(store.getState());
    scheduleGameResize();
  });

  telaoBtn.addEventListener('click', toggleTelao);

  // Abas do painel lateral
  document.querySelectorAll('.sidebar-tab-btn').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      playUiClick();
      const target = tabBtn.dataset.tab;
      document.querySelectorAll('.sidebar-tab-btn').forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('is-active', panel.id === `tab-${target}`);
      });
    });
  });

  // Participantes / Prêmios
  quickAddForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = quickAddInput.value.trim();
    if (!raw) return;
    playUiClick();
    store.addItem(raw);
    quickAddInput.value = '';
    quickAddInput.focus();
  });

  autoRemoveToggle.addEventListener('change', () => {
    playUiClick();
    store.setAutoRemove(autoRemoveToggle.checked);
  });

  restoreRemovedBtn.addEventListener('click', () => {
    playUiClick();
    const count = store.restoreRemoved();
    if (count > 0) {
      const isPrizes = store.getActiveLayer() === 'prizes';
      showToast(
        isPrizes
          ? count === 1
            ? '1 prêmio restaurado para a lista'
            : `${count} prêmios restaurados para a lista`
          : count === 1
            ? '1 pessoa restaurada para a lista'
            : `${count} pessoas restauradas para a lista`
      );
    }
  });

  bulkToggleBtn.addEventListener('click', () => {
    playUiClick();
    const willOpen = bulkDrawer.hidden;
    bulkDrawer.hidden = !willOpen;
    bulkToggleBtn.classList.toggle('is-active', willOpen);
    if (willOpen) {
      bulkTextarea.value = store.getItems().join('\n');
      bulkTextarea.focus();
    }
  });

  bulkReplaceBtn.addEventListener('click', () => {
    playUiClick();
    const lines = bulkTextarea.value.split(/\r?\n/);
    store.setItems(lines);
    bulkDrawer.hidden = true;
    bulkToggleBtn.classList.remove('is-active');
    showToast(`Lista aplicada (${store.getItems().length} itens)`);
  });

  bulkAppendBtn.addEventListener('click', () => {
    playUiClick();
    const lines = bulkTextarea.value
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    store.setItems([...store.getItems(), ...lines]);
    bulkDrawer.hidden = true;
    bulkToggleBtn.classList.remove('is-active');
    showToast(`${lines.length} itens acrescentados`);
  });

  shuffleBtn.addEventListener('click', () => {
    playUiClick();
    store.shuffleItems();
    showToast('Lista embaralhada');
  });

  dedupeBtn.addEventListener('click', () => {
    playUiClick();
    const removed = store.dedupeItems();
    showToast(
      removed === 0
        ? 'Nenhum item duplicado encontrado'
        : removed === 1
          ? '1 duplicado removido'
          : `${removed} duplicados removidos`
    );
  });

  chipsList.addEventListener('click', (e) => {
    const btn = e.target.closest('.item-chip-remove');
    if (!btn) return;
    const idx = Number(btn.dataset.removeIndex);
    if (Number.isInteger(idx)) {
      playUiClick();
      store.removeItemAt(idx);
    }
  });

  // Presets
  presetsList.addEventListener('click', (e) => {
    const card = e.target.closest('.preset-card');
    if (!card || card.disabled || isBusy) return;
    const presetId = card.dataset.presetId;
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    playUiClick();
    store.applyPreset(presetId);
    showToast(`Preset "${preset.name}" carregado`);
  });

  // Histórico
  copyHistoryBtn.addEventListener('click', () => {
    playUiClick();
    copyHistoryToClipboard();
  });

  exportCsvBtn.addEventListener('click', () => {
    playUiClick();
    exportHistoryCsv();
  });

  clearHistoryBtn.addEventListener('click', () => {
    playUiClick();
    store.clearHistory();
    showToast('Histórico limpo');
  });

  // Modal de Vencedor — CTAs + Fluxo Encadeado Pessoa -> Prêmio
  winnerChainPrizeBtn.addEventListener('click', () => {
    playUiClick();
    const recipientName = lastWinnerItem;
    closeWinnerModal();
    if (recipientName) {
      store.setPendingRecipient(recipientName);
      if (store.getActiveLayer() !== 'prizes') {
        store.setActiveLayer('prizes');
      }
      showToast(`Sorteando prêmio para ${recipientName}`);
    }
  });

  winnerBackPeopleBtn.addEventListener('click', () => {
    playUiClick();
    closeWinnerModal();
    store.setPendingRecipient(null);
    if (store.getActiveLayer() !== 'people') {
      store.setActiveLayer('people');
    }
    showToast('De volta para a camada Pessoas');
  });

  winnerNextBtn.addEventListener('click', () => {
    playUiClick();
    closeWinnerModal();
  });

  winnerCloseBtn.addEventListener('click', () => {
    playUiClick();
    closeWinnerModal();
  });

  winnerModal.addEventListener('click', (e) => {
    if (e.target === winnerModal) {
      playUiClick();
      closeWinnerModal();
    }
  });

  // Monitoramento de inatividade do mouse no Modo Telão + Fullscreen nativo
  window.addEventListener('mousemove', () => {
    if (isTelao) updateTelaoIdleTimer();
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && isTelao) {
      isTelao = false;
      clearTimeout(telaoIdleTimer);
      appHeader.classList.remove('telao-idle');
      document.body.classList.remove('telao-mode');
      renderHeaderState(store.getState());
      scheduleGameResize();
    }
  });

  window.addEventListener('resize', () => {
    activeGameInstance?.resize?.();
  });

  // Desbloqueio passivo do áudio no primeiro clique
  document.addEventListener(
    'pointerdown',
    () => {
      ensureAudioUnlocked();
    },
    { once: true }
  );

  // Atalhos globais do apresentador
  document.addEventListener('keydown', (e) => {
    if (isEditableTarget(document.activeElement)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const key = e.key;

    if (e.code === 'Space' || key === ' ') {
      e.preventDefault();
      ensureAudioUnlocked();
      if (isWinnerOpen) {
        closeWinnerModal();
      } else if (!isBusy) {
        activeGameInstance?.triggerAction?.();
      }
      return;
    }

    if (key === 'Escape') {
      if (isWinnerOpen) {
        e.preventDefault();
        closeWinnerModal();
      } else if (isTelao) {
        e.preventDefault();
        exitTelao();
      }
      return;
    }

    if (key === 'l' || key === 'L') {
      if (!isBusy && !isWinnerOpen) {
        e.preventDefault();
        const nextLayer = store.getActiveLayer() === 'people' ? 'prizes' : 'people';
        switchLayer(nextLayer);
      }
      return;
    }

    if (key === 't' || key === 'T') {
      if (!isBusy && !isWinnerOpen) {
        e.preventDefault();
        handleToggleTenseMode();
      }
      return;
    }

    if (key === 'f' || key === 'F') {
      e.preventDefault();
      toggleTelao();
      return;
    }

    if (key === 'm' || key === 'M') {
      e.preventDefault();
      ensureAudioUnlocked();
      const { audio } = store.getState();
      store.setAudioPrefs({ muted: !audio.muted });
      showToast(store.getState().audio.muted ? 'Áudio silenciado' : 'Áudio ativado');
      return;
    }

    if (key === '1' || key === '2' || key === '3' || key === '4') {
      const targetGame = GAMES[Number(key) - 1];
      if (targetGame && !isBusy && !isWinnerOpen) {
        e.preventDefault();
        switchGame(targetGame.id);
      }
    }
  });

  // Inscrição no store
  store.subscribe((state, changeType) => {
    renderHeaderState(state);
    renderSidebar(state);

    if (changeType === 'audio') {
      syncAudioEngine(state.audio);
    }

    if (state.activeGame !== activeGameId) {
      mountGame(state.activeGame);
      return;
    }

    const nextSig = JSON.stringify(state.items);
    const layerChanged = state.activeLayer !== lastLayerRendered;
    if (nextSig !== lastItemsSignature || layerChanged || changeType === 'layer') {
      lastItemsSignature = nextSig;
      lastLayerRendered = state.activeLayer;
      if (isWinnerOpen || isBusy) {
        pendingItemsSync = true;
      } else {
        activeGameInstance?.onItemsChange?.(state.items);
        scheduleGameResize();
      }
    }
  });

  // Inicialização
  const initialState = store.getState();
  syncAudioEngine(initialState.audio);
  renderHeaderState(initialState);
  renderSidebar(initialState);
  mountGame(initialState.activeGame);
}

bootstrapApp();
