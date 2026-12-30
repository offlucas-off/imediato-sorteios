/**
 * Store central de estado do Imediato Sorteios
 * Duas camadas independentes (Pessoas e Prêmios Corporativos),
 * persistência automática em localStorage (`imediato_sorteios_v2` com migração de `v1`),
 * sorteio estatisticamente justo via Web Crypto API e paleta oficial Imediato.
 */

const STORAGE_KEY = 'imediato_sorteios_v2';
const LEGACY_STORAGE_KEY = 'imediato_sorteios_v1';

export const ITEM_COLORS = [
  '#03AB80',
  '#FFC629',
  '#1B8C8B',
  '#FF7A45',
  '#59CCA7',
  '#38BDF8',
  '#2F9A78',
  '#F59E0B',
];

export const VALID_LAYERS = ['people', 'prizes'];
export const VALID_GAMES = ['roulette', 'slot', 'race', 'cards'];
export const VALID_TRACKS = ['off', 'lounge', 'gameshow', 'lofi'];

export const PRESETS = [
  {
    id: 'time',
    layer: 'people',
    name: 'Time / Participantes',
    description: 'Lista pronta de 10 colaboradores para sorteios ao vivo e dinâmicas.',
    items: [
      'Ana Paula',
      'Bruno Silva',
      'Camila Rocha',
      'Diego Mendes',
      'Fernanda Lima',
      'Gabriel Costa',
      'Juliana Alves',
      'Lucas Ferreira',
      'Mariana Souza',
      'Rafael Oliveira',
    ],
  },
  {
    id: 'quebra-gelo',
    layer: 'people',
    name: 'Quebra-Gelo & Desafios',
    description: '8 perguntas rápidas para aquecer reuniões all-hands e integrações.',
    items: [
      'Qual foi seu melhor café da semana?',
      'Mostre a aba mais aleatória aberta',
      'Conte um fato curioso sobre você',
      'Indique uma série ou filme',
      'Qual música define sua semana?',
      'Um talento escondido seu',
      'Se tivesse um superpoder hoje...',
      'Elogie alguém do time agora!',
    ],
  },
  {
    id: 'retrospectiva',
    layer: 'people',
    name: 'Temas de Retrospectiva',
    description: '8 gatilhos de conversa para cerimônias de melhoria contínua.',
    items: [
      'Vitória que mereceu aplauso',
      'Gargalo que precisamos destravar',
      'Aprendizado da semana',
      'Ideia fora da caixa',
      'O que podemos simplificar?',
      'Parceria que fez diferença',
      'Risco no radar',
      'Próximo experimento do time',
    ],
  },
  {
    id: 'brindes-corporativos',
    layer: 'prizes',
    name: 'Brindes Corporativos Clássicos',
    description: '12 brindes físicos prontos da firma: caneta, caderno, bottom, caneca e squeeze.',
    items: [
      'Caneta Executiva Imediato',
      'Caderno Capa Dura Personalizado',
      'Bottom Exclusivo da Equipe',
      'Caneca Térmica Imediato',
      'Garrafa Squeeze Inox',
      'Cordão + Porta-Crachá Premium',
      'Kit Adesivos & Bottons',
      'Bloco de Notas + Marca-Textos',
      'Ecobag Corporativa',
      'Mousepad Ergonômico',
      'Copo Térmico com Tampa',
      'Chaveiro Metálico Personalizado',
    ],
  },
  {
    id: 'kit-eventos',
    layer: 'prizes',
    name: 'Kit Evento & All-Hands',
    description: '8 brindes rápidos para distribuir ao vivo em encontros gerais e dinâmicas.',
    items: [
      'Caneta Personalizada',
      'Bottom Colecionável',
      'Chaveiro Metálico',
      'Kit Adesivos',
      'Bloquinho de Bolso',
      'Copo Reutilizável',
      'Café Especial',
      'Caixa de Bombons',
    ],
  },
  {
    id: 'premios-especiais',
    layer: 'prizes',
    name: 'Prêmios Especiais & Experiências',
    description: '8 premiações especiais para campanhas de reconhecimento e marcos do time.',
    items: [
      'Day Off Premiado',
      'Vale-Presente R$ 200',
      'Almoço por Conta da Casa',
      'Fone Bluetooth',
      'Mochila Corporativa',
      'Livro à Escolha',
      'Voucher Cinema + Pipoca',
      'Kit Café Especial',
    ],
  },
];

const DEFAULT_PEOPLE_PRESET = PRESETS.find((p) => p.id === 'time') || PRESETS[0];
const DEFAULT_PRIZES_PRESET =
  PRESETS.find((p) => p.id === 'brindes-corporativos') ||
  PRESETS.find((p) => p.layer === 'prizes') ||
  PRESETS[0];

export function getItemColor(index) {
  const len = ITEM_COLORS.length;
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ITEM_COLORS[((safeIndex % len) + len) % len];
}

function hexToRgb(hex) {
  if (typeof hex !== 'string') return { r: 3, g: 171, b: 128 };
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 3, g: 171, b: 128 };
  }
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function relativeLuminance({ r, g, b }) {
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(lumA, lumB) {
  const light = Math.max(lumA, lumB);
  const dark = Math.min(lumA, lumB);
  return (light + 0.05) / (dark + 0.05);
}

const NAVY_LUM = relativeLuminance({ r: 0, g: 31, b: 64 });
const WHITE_LUM = 1.0;

/**
 * Retorna '#001F40' ou '#FFFFFF' conforme maior contraste WCAG sobre a cor de fundo.
 */
export function getContrastText(hex) {
  const lum = relativeLuminance(hexToRgb(hex));
  const navyContrast = contrastRatio(lum, NAVY_LUM);
  const whiteContrast = contrastRatio(lum, WHITE_LUM);
  return navyContrast >= whiteContrast ? '#001F40' : '#FFFFFF';
}

/**
 * Sorteio uniforme sem viés usando crypto.getRandomValues com rejection sampling.
 */
export function pickFairIndex(length) {
  const n = Math.trunc(Number(length));
  if (!Number.isFinite(n) || n <= 0) return -1;
  if (n === 1) return 0;

  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const maxUint32PlusOne = 0x100000000;
    const limit = Math.floor(maxUint32PlusOne / n) * n;
    const buf = new Uint32Array(1);
    let value = 0;
    do {
      cryptoObj.getRandomValues(buf);
      value = buf[0];
    } while (value >= limit);
    return value % n;
  }

  return Math.floor(Math.random() * n);
}

function sanitizeItems(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
    .filter((item) => item.length > 0);
}

function sanitizeLayerState(rawLayer, fallbackLayer) {
  if (!rawLayer || typeof rawLayer !== 'object') {
    return {
      items: [...fallbackLayer.items],
      removedItems: [...fallbackLayer.removedItems],
      autoRemove: fallbackLayer.autoRemove,
      activePresetId: fallbackLayer.activePresetId,
    };
  }
  const items = Array.isArray(rawLayer.items)
    ? sanitizeItems(rawLayer.items)
    : [...fallbackLayer.items];
  const removedItems = Array.isArray(rawLayer.removedItems)
    ? sanitizeItems(rawLayer.removedItems)
    : [];
  const autoRemove =
    typeof rawLayer.autoRemove === 'boolean' ? rawLayer.autoRemove : fallbackLayer.autoRemove;
  const activePresetId =
    typeof rawLayer.activePresetId === 'string' ? rawLayer.activePresetId : null;

  return {
    items,
    removedItems,
    autoRemove,
    activePresetId,
  };
}

function sanitizeHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  return rawHistory
    .filter((entry) => entry && typeof entry.item === 'string' && entry.item.trim().length > 0)
    .slice(0, 200)
    .map((entry, idx, arr) => {
      const layer = VALID_LAYERS.includes(entry.layer) ? entry.layer : 'people';
      const recipient =
        layer === 'prizes' && typeof entry.recipient === 'string' && entry.recipient.trim()
          ? entry.recipient.trim()
          : null;
      const timeVal =
        typeof entry.time === 'string'
          ? entry.time
          : typeof entry.timeLabel === 'string'
            ? entry.timeLabel
            : '';
      return {
        id:
          typeof entry.id === 'string' && entry.id
            ? entry.id
            : `hist-${idx}-${Date.now()}`,
        order: Number.isFinite(Number(entry.order)) ? Number(entry.order) : arr.length - idx,
        item: entry.item.trim(),
        gameId: VALID_GAMES.includes(entry.gameId) ? entry.gameId : 'roulette',
        gameName: typeof entry.gameName === 'string' && entry.gameName ? entry.gameName : 'Sorteio',
        layer,
        recipient,
        color: typeof entry.color === 'string' ? entry.color : getItemColor(idx),
        timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '',
        time: timeVal,
        timeLabel: timeVal,
        wasRemoved: Boolean(entry.wasRemoved),
      };
    });
}

function sanitizeAudio(rawAudio, fallbackAudio) {
  const audioIn = rawAudio && typeof rawAudio === 'object' ? rawAudio : {};
  const rawVol = Number(audioIn.volume);
  const volume = Number.isFinite(rawVol)
    ? Math.max(0, Math.min(1, rawVol))
    : fallbackAudio.volume;
  const muted = Boolean(audioIn.muted);
  const track = VALID_TRACKS.includes(audioIn.track) ? audioIn.track : fallbackAudio.track;
  return { volume, muted, track };
}

function createDefaultState() {
  return {
    activeLayer: 'people',
    pendingRecipient: null,
    layers: {
      people: {
        items: [...DEFAULT_PEOPLE_PRESET.items],
        removedItems: [],
        autoRemove: false,
        activePresetId: DEFAULT_PEOPLE_PRESET.id,
      },
      prizes: {
        items: [...DEFAULT_PRIZES_PRESET.items],
        removedItems: [],
        autoRemove: true,
        activePresetId: DEFAULT_PRIZES_PRESET.id,
      },
    },
    history: [],
    activeGame: 'roulette',
    tenseMode: false,
    audio: {
      volume: 0.75,
      muted: false,
      track: 'off',
    },
  };
}

function loadPersistedState() {
  const defaults = createDefaultState();
  try {
    if (typeof localStorage === 'undefined') return defaults;

    // 1. Tenta carregar v2 diretamente
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (!parsed || typeof parsed !== 'object') return defaults;

      const activeLayer = VALID_LAYERS.includes(parsed.activeLayer)
        ? parsed.activeLayer
        : defaults.activeLayer;
      const pendingRecipient =
        typeof parsed.pendingRecipient === 'string' && parsed.pendingRecipient.trim()
          ? parsed.pendingRecipient.trim()
          : null;
      const rawLayers = parsed.layers && typeof parsed.layers === 'object' ? parsed.layers : {};
      const people = sanitizeLayerState(rawLayers.people, defaults.layers.people);
      const prizes = sanitizeLayerState(rawLayers.prizes, defaults.layers.prizes);
      const history = sanitizeHistory(parsed.history);
      const activeGame = VALID_GAMES.includes(parsed.activeGame)
        ? parsed.activeGame
        : defaults.activeGame;
      const tenseMode = Boolean(parsed.tenseMode);
      const audio = sanitizeAudio(parsed.audio, defaults.audio);

      return {
        activeLayer,
        pendingRecipient,
        layers: { people, prizes },
        history,
        activeGame,
        tenseMode,
        audio,
      };
    }

    // 2. Migração transparente a partir de v1 se presente
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1);
      if (!parsed || typeof parsed !== 'object') return defaults;

      const wasLegacyPrizes = parsed.activePresetId === 'premios';
      const migratedLayer = sanitizeLayerState(
        {
          items: parsed.items,
          removedItems: parsed.removedItems,
          autoRemove: parsed.autoRemove,
          activePresetId: wasLegacyPrizes ? 'premios-especiais' : parsed.activePresetId,
        },
        wasLegacyPrizes ? defaults.layers.prizes : defaults.layers.people
      );

      const migratedState = {
        activeLayer: wasLegacyPrizes ? 'prizes' : 'people',
        pendingRecipient: null,
        layers: {
          people: wasLegacyPrizes ? defaults.layers.people : migratedLayer,
          prizes: wasLegacyPrizes ? migratedLayer : defaults.layers.prizes,
        },
        history: sanitizeHistory(parsed.history),
        activeGame: VALID_GAMES.includes(parsed.activeGame)
          ? parsed.activeGame
          : defaults.activeGame,
        tenseMode: defaults.tenseMode,
        audio: sanitizeAudio(parsed.audio, defaults.audio),
      };

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migratedState));
      } catch {
        // Ignora falha de gravação na migração
      }

      return migratedState;
    }

    return defaults;
  } catch {
    return defaults;
  }
}

function createStore() {
  let state = loadPersistedState();
  const listeners = new Set();

  function getActiveLayerData() {
    return state.layers[state.activeLayer];
  }

  function updateActiveLayer(updater) {
    const layerKey = state.activeLayer;
    const currentLayer = state.layers[layerKey];
    const nextLayer = updater(currentLayer);
    state = {
      ...state,
      layers: {
        ...state.layers,
        [layerKey]: nextLayer,
      },
    };
  }

  function persist() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // Ignora quota/modo privado sem interromper a operação ao vivo
    }
  }

  function emit(changeType = 'state') {
    persist();
    const snapshot = getState();
    for (const listener of listeners) {
      try {
        listener(snapshot, changeType);
      } catch (err) {
        console.error('[store] listener error:', err);
      }
    }
  }

  function getState() {
    const active = getActiveLayerData();
    return {
      activeLayer: state.activeLayer,
      pendingRecipient: state.pendingRecipient,
      layers: {
        people: {
          items: [...state.layers.people.items],
          removedItems: [...state.layers.people.removedItems],
          autoRemove: state.layers.people.autoRemove,
          activePresetId: state.layers.people.activePresetId,
        },
        prizes: {
          items: [...state.layers.prizes.items],
          removedItems: [...state.layers.prizes.removedItems],
          autoRemove: state.layers.prizes.autoRemove,
          activePresetId: state.layers.prizes.activePresetId,
        },
      },
      // Espelhos retrocompatíveis da camada ativa
      items: [...active.items],
      removedItems: [...active.removedItems],
      autoRemove: active.autoRemove,
      activePresetId: active.activePresetId,
      history: state.history.map((entry) => ({ ...entry })),
      activeGame: state.activeGame,
      tenseMode: Boolean(state.tenseMode),
      audio: { ...state.audio },
    };
  }

  function getActiveLayer() {
    return state.activeLayer;
  }

  function setActiveLayer(layer) {
    if (!VALID_LAYERS.includes(layer) || state.activeLayer === layer) return false;
    state = {
      ...state,
      activeLayer: layer,
    };
    emit('layer');
    return true;
  }

  function toggleLayer() {
    const nextLayer = state.activeLayer === 'people' ? 'prizes' : 'people';
    setActiveLayer(nextLayer);
    return nextLayer;
  }

  function getLayerCounts() {
    return {
      people: state.layers.people.items.length,
      prizes: state.layers.prizes.items.length,
      peopleRemoved: state.layers.people.removedItems.length,
      prizesRemoved: state.layers.prizes.removedItems.length,
    };
  }

  function getPendingRecipient() {
    return state.pendingRecipient;
  }

  function setPendingRecipient(name) {
    const clean =
      typeof name === 'string' && name.trim().length > 0 ? name.trim() : null;
    if (state.pendingRecipient === clean) return;
    state = {
      ...state,
      pendingRecipient: clean,
    };
    emit('recipient');
  }

  function getItems() {
    return [...getActiveLayerData().items];
  }

  function getRemovedItems() {
    return [...getActiveLayerData().removedItems];
  }

  function getAutoRemove() {
    return getActiveLayerData().autoRemove;
  }

  function getHistory() {
    return state.history.map((entry) => ({ ...entry }));
  }

  function setItems(list) {
    updateActiveLayer((layer) => ({
      ...layer,
      items: sanitizeItems(list),
      activePresetId: null,
    }));
    emit('items');
  }

  function addItem(text) {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) return false;
    updateActiveLayer((layer) => ({
      ...layer,
      items: [...layer.items, clean],
      activePresetId: null,
    }));
    emit('items');
    return true;
  }

  function removeItemAt(index) {
    const active = getActiveLayerData();
    if (index < 0 || index >= active.items.length) return false;
    updateActiveLayer((layer) => ({
      ...layer,
      items: layer.items.filter((_, idx) => idx !== index),
      activePresetId: null,
    }));
    emit('items');
    return true;
  }

  function dedupeItems() {
    const active = getActiveLayerData();
    const seen = new Set();
    const unique = [];
    for (const item of active.items) {
      const key = item.toLocaleLowerCase('pt-BR');
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }
    const removedCount = active.items.length - unique.length;
    if (removedCount > 0) {
      updateActiveLayer((layer) => ({
        ...layer,
        items: unique,
        activePresetId: null,
      }));
      emit('items');
    }
    return removedCount;
  }

  function shuffleItems() {
    const active = getActiveLayerData();
    if (active.items.length < 2) return;
    const next = [...active.items];
    for (let i = next.length - 1; i > 0; i--) {
      const j = pickFairIndex(i + 1);
      [next[i], next[j]] = [next[j], next[i]];
    }
    updateActiveLayer((layer) => ({
      ...layer,
      items: next,
    }));
    emit('items');
  }

  function applyPreset(presetId) {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return false;
    const targetLayer = VALID_LAYERS.includes(preset.layer) ? preset.layer : 'people';
    const layerSwitched = state.activeLayer !== targetLayer;

    state = {
      ...state,
      activeLayer: targetLayer,
      layers: {
        ...state.layers,
        [targetLayer]: {
          ...state.layers[targetLayer],
          items: [...preset.items],
          removedItems: [],
          activePresetId: preset.id,
        },
      },
    };
    emit(layerSwitched ? 'layer' : 'items');
    return true;
  }

  function markWinner(item, gameId, gameName) {
    const cleanItem = typeof item === 'string' ? item.trim() : String(item ?? '').trim();
    if (!cleanItem) return null;

    const layerKey = state.activeLayer;
    const layerData = state.layers[layerKey];
    const itemIdx = layerData.items.indexOf(cleanItem);
    const color = getItemColor(itemIdx >= 0 ? itemIdx : state.history.length);
    const now = new Date();
    const timeLabel = now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const recipient = layerKey === 'prizes' ? state.pendingRecipient : null;

    const entry = {
      id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
      order: state.history.length + 1,
      item: cleanItem,
      gameId: gameId || state.activeGame,
      gameName: gameName || 'Sorteio',
      layer: layerKey,
      recipient,
      color,
      timestamp: now.toISOString(),
      time: timeLabel,
      timeLabel,
      wasRemoved: false,
    };

    let nextItems = layerData.items;
    let nextRemoved = layerData.removedItems;

    if (layerData.autoRemove && itemIdx >= 0) {
      nextItems = layerData.items.filter((_, idx) => idx !== itemIdx);
      nextRemoved = [...layerData.removedItems, cleanItem];
      entry.wasRemoved = true;
    }

    state = {
      ...state,
      pendingRecipient: null,
      layers: {
        ...state.layers,
        [layerKey]: {
          ...layerData,
          items: nextItems,
          removedItems: nextRemoved,
        },
      },
      history: [entry, ...state.history].slice(0, 200),
    };

    emit(entry.wasRemoved ? 'winner-removed' : 'winner');
    return entry;
  }

  function restoreRemoved() {
    const active = getActiveLayerData();
    const count = active.removedItems.length;
    if (count === 0) return 0;
    updateActiveLayer((layer) => ({
      ...layer,
      items: [...layer.items, ...layer.removedItems],
      removedItems: [],
    }));
    emit('items');
    return count;
  }

  function clearHistory() {
    if (state.history.length === 0) return;
    state = {
      ...state,
      history: [],
    };
    emit('history');
  }

  function setAutoRemove(bool) {
    const next = Boolean(bool);
    if (getActiveLayerData().autoRemove === next) return;
    updateActiveLayer((layer) => ({
      ...layer,
      autoRemove: next,
    }));
    emit('settings');
  }

  function setActiveGame(gameId) {
    if (!VALID_GAMES.includes(gameId) || state.activeGame === gameId) return false;
    state = {
      ...state,
      activeGame: gameId,
    };
    emit('game');
    return true;
  }

  function getTenseMode() {
    return Boolean(state.tenseMode);
  }

  function setTenseMode(bool) {
    const next = Boolean(bool);
    if (Boolean(state.tenseMode) === next) return;
    state = {
      ...state,
      tenseMode: next,
    };
    emit('tense');
  }

  function toggleTenseMode() {
    const next = !state.tenseMode;
    state = {
      ...state,
      tenseMode: next,
    };
    emit('tense');
    return next;
  }

  function setAudioPrefs(prefs = {}) {
    const nextAudio = { ...state.audio };
    let changed = false;

    if (prefs.volume !== undefined) {
      const v = Math.max(0, Math.min(1, Number(prefs.volume)));
      if (Number.isFinite(v) && v !== nextAudio.volume) {
        nextAudio.volume = v;
        changed = true;
      }
    }
    if (prefs.muted !== undefined) {
      const m = Boolean(prefs.muted);
      if (m !== nextAudio.muted) {
        nextAudio.muted = m;
        changed = true;
      }
    }
    if (prefs.track !== undefined && VALID_TRACKS.includes(prefs.track)) {
      if (prefs.track !== nextAudio.track) {
        nextAudio.track = prefs.track;
        changed = true;
      }
    }

    if (changed) {
      state = {
        ...state,
        audio: nextAudio,
      };
      emit('audio');
    }
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    getState,
    getActiveLayer,
    setActiveLayer,
    toggleLayer,
    getLayerCounts,
    getPendingRecipient,
    setPendingRecipient,
    getItems,
    getRemovedItems,
    getAutoRemove,
    getHistory,
    setItems,
    addItem,
    removeItemAt,
    dedupeItems,
    shuffleItems,
    applyPreset,
    markWinner,
    restoreRemoved,
    clearHistory,
    setAutoRemove,
    setActiveGame,
    getTenseMode,
    setTenseMode,
    toggleTenseMode,
    setAudioPrefs,
    getItemColor,
    subscribe,
  };
}

export const store = createStore();
