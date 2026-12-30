/**
 * Ícones SVG geométricos flat oficiais para o shell do Imediato Sorteios.
 * Traços arredondados (stroke-linecap="round", stroke-linejoin="round"),
 * zero emojis/glyphs genéricos.
 */

export function brandMarkSvg() {
  return `
    <svg class="brand-emblem" viewBox="0 0 40 40" width="38" height="38" aria-hidden="true" focusable="false">
      <rect x="2" y="2" width="36" height="36" rx="10" fill="#04303B" stroke="#59CCA7" stroke-width="2" />
      <path d="M11 21c0-5.523 4.477-10 10-10s10 4.477 10 10-4.477 10-10 10H11V21z" fill="#03AB80" />
      <circle cx="21" cy="21" r="4.5" fill="#59CCA7" />
      <circle cx="30" cy="11" r="3.5" fill="#FFC629" />
    </svg>
  `;
}

export function tenseIconSvg(size = 15) {
  return `
    <svg class="ui-icon ui-icon--tense" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polygon points="13 2 4.5 13.5 11.5 13.5 10.5 22 19.5 10.5 12.5 10.5 13 2" fill="currentColor" fill-opacity="0.18" />
    </svg>
  `;
}

export function layerIconSvg(layer, size = 16) {
  if (layer === 'prizes') {
    return `
      <svg class="ui-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="8" width="18" height="4" rx="1" />
        <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" />
        <line x1="12" y1="8" x2="12" y2="21" />
        <path d="M12 8H8.6a2.4 2.4 0 0 1 0-4.8C11 3.2 12 8 12 8z" />
        <path d="M12 8h3.4a2.4 2.4 0 0 0 0-4.8C13 3.2 12 8 12 8z" />
      </svg>
    `;
  }
  return `
    <svg class="ui-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.4" />
      <path d="M2.5 19c0-3.1 2.9-5.4 6.5-5.4s6.5 2.3 6.5 5.4" />
      <circle cx="17" cy="9.5" r="2.5" />
      <path d="M17.5 14.3c2.1.4 3.9 1.9 3.9 4.7" />
    </svg>
  `;
}

export function gameIconSvg(gameId) {
  switch (gameId) {
    case 'roulette':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="13" r="8" />
          <circle cx="12" cy="13" r="2.2" fill="currentColor" stroke="none" />
          <line x1="12" y1="5" x2="12" y2="10.8" />
          <line x1="18.9" y1="17" x2="13.9" y2="14.1" />
          <line x1="5.1" y1="17" x2="10.1" y2="14.1" />
          <polygon points="12,1.5 14.3,5.2 9.7,5.2" fill="#FFC629" stroke="none" />
        </svg>
      `;
    case 'slot':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="15" height="14" rx="2.5" />
          <line x1="8" y1="5" x2="8" y2="19" />
          <line x1="13" y1="5" x2="13" y2="19" />
          <path d="M18 10h2.5v4.5" />
          <circle cx="20.5" cy="8.5" r="1.8" fill="#FFC629" stroke="none" />
        </svg>
      `;
    case 'race':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 19V5" />
          <path d="M4 6h12l-2.2 4L16 14H4" />
          <path d="M19 6v13" stroke-dasharray="2.5 2.5" />
        </svg>
      `;
    case 'cards':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="4" y="5" width="11" height="15" rx="2" />
          <path d="M15 7h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7" />
          <polygon points="9.5,9.5 11.2,12.5 9.5,15.5 7.8,12.5" fill="#FFC629" stroke="none" />
        </svg>
      `;
    default:
      return '';
  }
}

export function volumeIconSvg(muted, volume) {
  if (muted || volume <= 0.001) {
    return `
      <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <line x1="22" y1="9" x2="16" y2="15" />
        <line x1="16" y1="9" x2="22" y2="15" />
      </svg>
    `;
  }
  return `
    <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      ${volume > 0.45 ? '<path d="M18.8 5.8a9 9 0 0 1 0 12.4" />' : ''}
    </svg>
  `;
}

export function musicNoteIconSvg() {
  return `
    <svg class="ui-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  `;
}

export function fullscreenIconSvg(isActive) {
  if (isActive) {
    return `
      <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="4 14 10 14 10 20" />
        <polyline points="20 10 14 10 14 4" />
        <line x1="14" y1="10" x2="21" y2="3" />
        <line x1="3" y1="21" x2="10" y2="14" />
      </svg>
    `;
  }
  return `
    <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="15 3 21 3 21 9" />
      <polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  `;
}

export function sidebarToggleIconSvg(isOpen) {
  return `
    <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1="15" y1="4" x2="15" y2="20" />
      ${isOpen ? '<polyline points="10 9 12.5 12 10 15" />' : '<polyline points="11.5 9 9 12 11.5 15" />'}
    </svg>
  `;
}

export function presetIconSvg(presetId) {
  switch (presetId) {
    case 'time':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#03AB80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 19c0-3.2 2.9-5.5 6.5-5.5s6.5 2.3 6.5 5.5" />
          <circle cx="17" cy="9.5" r="2.5" />
          <path d="M17.5 14.2c2.2.4 4 2 4 4.8" />
        </svg>
      `;
    case 'quebra-gelo':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#03AB80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 12a8.5 8.5 0 0 1-8.5 8.5 8.7 8.7 0 0 1-4.1-1L3 21l1.5-5.2A8.5 8.5 0 1 1 21 12z" />
          <circle cx="9" cy="12" r="1" fill="#001F40" stroke="none" />
          <circle cx="12.5" cy="12" r="1" fill="#001F40" stroke="none" />
          <circle cx="16" cy="12" r="1" fill="#001F40" stroke="none" />
        </svg>
      `;
    case 'retrospectiva':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#03AB80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <polyline points="3 3 3 8 8 8" />
          <polyline points="12 7 12 12 15.5 14" />
        </svg>
      `;
    case 'brindes-corporativos':
    case 'premios':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#001F40" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="8" width="18" height="4" rx="1" fill="#FFC629" />
          <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" />
          <line x1="12" y1="8" x2="12" y2="21" />
          <path d="M12 8H8.5a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8z" />
          <path d="M12 8h3.5a2.5 2.5 0 0 0 0-5C13 3 12 8 12 8z" />
        </svg>
      `;
    case 'kit-eventos':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#001F40" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 8h12l1 12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1L6 8z" fill="#FFC629" />
          <path d="M9 8V6a3 3 0 0 1 6 0v2" />
          <circle cx="12" cy="14" r="2" fill="#03AB80" stroke="none" />
        </svg>
      `;
    case 'premios-especiais':
      return `
        <svg class="ui-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#001F40" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polygon points="12 2.5 14.9 8.4 21.4 9.3 16.7 13.9 17.8 20.4 12 17.3 6.2 20.4 7.3 13.9 2.6 9.3 9.1 8.4 12 2.5" fill="#FFC629" />
        </svg>
      `;
    default:
      return '';
  }
}

export function actionIconSvg(name) {
  switch (name) {
    case 'plus':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>`;
    case 'shuffle':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 3 21 3 21 8" /><line x1="4" y1="20" x2="21" y2="3" /><polyline points="21 16 21 21 16 21" /><line x1="15" y1="15" x2="21" y2="21" /><line x1="4" y1="4" x2="9" y2="9" /></svg>`;
    case 'dedupe':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /><line x1="14" y1="17" x2="20" y2="17" /></svg>`;
    case 'paste':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><rect x="8" y="2" width="8" height="4" rx="1" /></svg>`;
    case 'restore':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><polyline points="3 3 3 8 8 8" /></svg>`;
    case 'copy':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>`;
    case 'download':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>`;
    case 'trash':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>`;
    case 'close':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>`;
    case 'gift':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" /><line x1="12" y1="8" x2="12" y2="21" /><path d="M12 8H8.5a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8z" /><path d="M12 8h3.5a2.5 2.5 0 0 0 0-5C13 3 12 8 12 8z" /></svg>`;
    case 'people':
      return `<svg class="ui-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.4" /><path d="M2.5 19c0-3.1 2.9-5.4 6.5-5.4s6.5 2.3 6.5 5.4" /><circle cx="17" cy="9.5" r="2.5" /><path d="M17.5 14.3c2.1.4 3.9 1.9 3.9 4.7" /></svg>`;
    case 'trophy':
      return `<svg class="ui-icon" viewBox="0 0 36 36" width="36" height="36" fill="none" aria-hidden="true"><path d="M10 6h16v9a8 8 0 0 1-16 0V6z" fill="#FFC629" stroke="#001F40" stroke-width="2.4" stroke-linejoin="round" /><path d="M10 9H6a3 3 0 0 0 0 6h4" stroke="#001F40" stroke-width="2.4" stroke-linecap="round" /><path d="M26 9h4a3 3 0 0 1 0 6h-4" stroke="#001F40" stroke-width="2.4" stroke-linecap="round" /><line x1="18" y1="23" x2="18" y2="29" stroke="#001F40" stroke-width="2.6" stroke-linecap="round" /><rect x="11" y="28" width="14" height="4" rx="2" fill="#03AB80" stroke="#001F40" stroke-width="2" /></svg>`;
    case 'gift-hero':
      return `<svg class="ui-icon" viewBox="0 0 36 36" width="36" height="36" fill="none" aria-hidden="true"><rect x="5" y="13" width="26" height="6" rx="2" fill="#FFC629" stroke="#001F40" stroke-width="2.4" stroke-linejoin="round" /><path d="M8 19v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V19" fill="#03AB80" stroke="#001F40" stroke-width="2.4" stroke-linejoin="round" /><line x1="18" y1="13" x2="18" y2="32" stroke="#FFC629" stroke-width="3.2" /><path d="M18 13h-5.2a3.6 3.6 0 0 1 0-7.2C16.5 5.8 18 13 18 13z" fill="#59CCA7" stroke="#001F40" stroke-width="2.2" stroke-linejoin="round" /><path d="M18 13h5.2a3.6 3.6 0 0 0 0-7.2C19.5 5.8 18 13 18 13z" fill="#59CCA7" stroke="#001F40" stroke-width="2.2" stroke-linejoin="round" /></svg>`;
    default:
      return '';
  }
}
