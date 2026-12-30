import './roulette.css';

const FALLBACK_COLORS = [
  '#03AB80',
  '#FFC629',
  '#1B8C8B',
  '#FF7A45',
  '#59CCA7',
  '#38BDF8',
  '#2F9A78',
  '#F59E0B',
];

const TWO_PI = Math.PI * 2;
const POINTER_ANGLE = -Math.PI / 2; // 12 o'clock in Canvas 2D
const BULB_COUNT = 24;

function normalizeAngle(rad) {
  return ((rad % TWO_PI) + TWO_PI) % TWO_PI;
}

function secureRandomFloat() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

function pickFairIndex(length) {
  if (!Number.isFinite(length) || length <= 0) return -1;
  if (length === 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const maxUint = 0x100000000;
    const limit = Math.floor(maxUint / length) * length;
    const buf = new Uint32Array(1);
    let val = 0;
    do {
      crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return val % length;
  }
  return Math.floor(Math.random() * length);
}

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return { r: 3, g: 171, b: 128 };
}

function relativeLuminance({ r, g, b }) {
  const chan = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function contrastRatio(l1, l2) {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

const NAVY_LUM = relativeLuminance({ r: 0, g: 31, b: 64 });
const WHITE_LUM = 1.0;

function getContrastText(hex) {
  const lum = relativeLuminance(hexToRgb(hex));
  const cNavy = contrastRatio(lum, NAVY_LUM);
  const cWhite = contrastRatio(lum, WHITE_LUM);
  return cNavy >= cWhite ? '#001F40' : '#FFFFFF';
}

function easeOutWheel(u) {
  const inv = 1 - u;
  return 1 - inv * inv * inv * inv * Math.pow(inv, 0.25);
}

function easeOutWheelDeriv(u) {
  const inv = Math.max(0, 1 - u);
  return 4.25 * Math.pow(inv, 3.25);
}

function easeOutPow(u, power) {
  const inv = Math.max(0, 1 - u);
  return 1 - Math.pow(inv, power);
}

function easeInOutSine(u) {
  return 0.5 * (1 - Math.cos(Math.PI * u));
}

// Smooth C1 monotonic surge-and-crawl curve: zero vel at u=0 and u=1, punchy peak near u=1/(p+1)
function easeKickCrawl(u, p = 3.8) {
  const w = Math.max(0, 1 - u);
  const raw = (1 - Math.pow(w, p + 1)) / (p + 1) - (1 - Math.pow(w, p + 2)) / (p + 2);
  return raw * (p + 1) * (p + 2);
}

// Builds a strictly monotonic [0..1] -> [0..1] slow-crawl easing table with random speed ripples
function createRippleCrawlEase(rippleFreq, ripplePhase, rippleAmp) {
  const steps = 128;
  const cdf = new Float64Array(steps + 1);
  cdf[0] = 0;
  let sum = 0;
  for (let i = 1; i <= steps; i++) {
    const u = (i - 0.5) / steps;
    const baseVel = 0.16 + 0.84 * Math.pow(1 - u, 1.45);
    const wave = 1 + rippleAmp * Math.sin(u * rippleFreq * TWO_PI + ripplePhase);
    sum += Math.max(0.06, baseVel * wave);
    cdf[i] = sum;
  }
  const invTotal = 1 / sum;
  for (let i = 1; i <= steps; i++) {
    cdf[i] *= invTotal;
  }
  cdf[steps] = 1;

  return (u) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    const scaled = u * steps;
    const idx = Math.min(steps - 1, Math.floor(scaled));
    const frac = scaled - idx;
    return cdf[idx] + (cdf[idx + 1] - cdf[idx]) * frac;
  };
}

function nudgeAngleIntoSliceInterior(angle, sliceArc) {
  const rel = normalizeAngle(POINTER_ANGLE - angle);
  const idx = Math.floor(rel / sliceArc);
  const frac = (rel - idx * sliceArc) / sliceArc;
  const safe = 0.22;
  if (frac >= safe && frac <= 1 - safe) return angle;
  const targetFrac = frac < safe ? safe + 0.06 : 1 - safe - 0.06;
  const diffRel = (targetFrac - frac) * sliceArc;
  return angle - diffRel;
}

function getSliceIndexAtPointer(wheelAngle, count) {
  if (count <= 0) return -1;
  if (count === 1) return 0;
  const sliceArc = TWO_PI / count;
  const rel = normalizeAngle(POINTER_ANGLE - wheelAngle);
  const idx = Math.floor(rel / sliceArc);
  return idx >= count ? count - 1 : idx;
}

function truncateLabel(ctx, text, maxWidth) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  if (ctx.measureText(raw).width <= maxWidth) return raw;
  const ellipsis = '…';
  const ellW = ctx.measureText(ellipsis).width;
  let lo = 1;
  let hi = raw.length;
  let best = ellipsis;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const candidate = raw.slice(0, mid).trimEnd();
    if (ctx.measureText(candidate).width + ellW <= maxWidth) {
      best = candidate + ellipsis;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export function createRouletteGame({ container, store, soundEngine, onWinner, onBusyChange }) {
  let mounted = false;
  let items = [];
  let pendingItems = null;

  // DOM refs
  let rootEl = null;
  let tickerEl = null;
  let tickerTagEl = null;
  let tickerSwatchEl = null;
  let tickerTextEl = null;
  let canvasWrapEl = null;
  let canvasEl = null;
  let ctx = null;
  let hubBtnEl = null;
  let hubLabelEl = null;
  let ctaBtnEl = null;
  let ctaTextEl = null;
  let countPillEl = null;
  let emptyEl = null;

  // Layout geometry in CSS pixels
  let cssWidth = 600;
  let cssHeight = 520;
  let cx = 300;
  let cy = 260;
  let outerRadius = 210;
  let wheelRadius = 186;
  let hubRadius = 42;

  // Physics & animation state
  let isSpinning = false;
  let wheelAngle = 0;
  let spinStartAngle = 0;
  let spinTotalDelta = 0;
  let spinDuration = 6.0;
  let spinElapsed = 0;
  let spinMaxVelocity = 30;
  let lastSliceIndex = -1;
  let lastUnwrappedPegBucket = 0;
  let winningHighlightIndex = -1;
  let isWinnerFlash = false;
  let activeTenseSpin = null;

  // Hooke spring-damper state for 12-o'clock flapper
  let flapperAngle = 0;
  let flapperVel = 0;
  let bulbPhase = 0;
  let lastFrameTime = 0;
  let rafId = null;
  let resizeObserver = null;
  const timers = new Set();

  function addTimer(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function clearAllTimers() {
    for (const id of timers) {
      clearTimeout(id);
    }
    timers.clear();
  }

  function getColor(index) {
    if (store && typeof store.getItemColor === 'function') {
      const c = store.getItemColor(index);
      if (c) return c;
    }
    return FALLBACK_COLORS[index % FALLBACK_COLORS.length];
  }

  function readStoreItems() {
    const list = store && typeof store.getItems === 'function' ? store.getItems() : [];
    return Array.isArray(list) ? list.filter((s) => String(s ?? '').trim().length > 0) : [];
  }

  function resetWheelAngleForItems() {
    if (items.length <= 0) {
      wheelAngle = 0;
      lastSliceIndex = -1;
      lastUnwrappedPegBucket = 0;
      return;
    }
    const sliceArc = TWO_PI / items.length;
    // Center slice 0 cleanly under 12 o'clock at rest
    wheelAngle = normalizeAngle(POINTER_ANGLE - sliceArc * 0.5);
    lastSliceIndex = getSliceIndexAtPointer(wheelAngle, items.length);
    const pegCount = items.length === 1 ? 8 : items.length;
    lastUnwrappedPegBucket = Math.floor((POINTER_ANGLE - wheelAngle) / (TWO_PI / pegCount));
  }

  function isPrizesLayer() {
    return typeof store?.getActiveLayer === 'function' && store.getActiveLayer() === 'prizes';
  }

  function updateTicker(sliceIdx, mode = 'idle', customTag = null) {
    if (!tickerEl) return;
    tickerEl.dataset.state = mode;

    if (items.length === 0 || sliceIdx < 0 || sliceIdx >= items.length) {
      tickerTagEl.textContent = 'AGUARDANDO';
      tickerSwatchEl.style.background = isPrizesLayer() ? '#FFC629' : '#59CCA7';
      tickerTextEl.textContent = isPrizesLayer()
        ? 'Adicione prêmios para girar'
        : 'Adicione participantes para girar';
      return;
    }

    const label = items[sliceIdx];
    const color = getColor(sliceIdx);
    tickerSwatchEl.style.background = color;
    tickerTextEl.textContent = label;

    if (customTag) {
      tickerTagEl.textContent = customTag;
    } else if (mode === 'winner') {
      tickerTagEl.textContent = 'SORTEADO';
    } else if (mode === 'spinning') {
      tickerTagEl.textContent = 'PASSANDO';
    } else {
      tickerTagEl.textContent = 'NO PONTEIRO';
    }
  }

  function pulseTickerPop() {
    if (!tickerEl) return;
    tickerEl.classList.remove('is-tick-pop');
    // Trigger subtle visual pulse without forcing heavy layout thrash
    tickerEl.classList.add('is-tick-pop');
    addTimer(() => {
      if (tickerEl) tickerEl.classList.remove('is-tick-pop');
    }, 65);
  }

  function updateControlsUI() {
    const count = items.length;
    const isEmpty = count === 0;
    const prizesMode = isPrizesLayer();

    if (emptyEl) {
      emptyEl.hidden = !isEmpty;
      const titleEl = emptyEl.querySelector('.roleta-empty-title');
      const descEl = emptyEl.querySelector('.roleta-empty-desc');
      if (titleEl) {
        titleEl.textContent = prizesMode ? 'Nenhum prêmio ativo' : 'Nenhum participante ativo';
      }
      if (descEl) {
        descEl.textContent = prizesMode
          ? 'Adicione prêmios corporativos no painel lateral, ou carregue um preset de brindes para girar a Roleta da Sorte.'
          : 'Adicione nomes ou itens no painel lateral, ou carregue um preset pronto para girar a Roleta da Sorte.';
      }
    }
    if (tickerEl) tickerEl.hidden = isEmpty;
    if (canvasWrapEl) canvasWrapEl.hidden = isEmpty;
    if (countPillEl) {
      countPillEl.innerHTML = `<span class="roleta-count-dot"></span><span>${
        prizesMode
          ? count === 1
            ? '1 prêmio restante'
            : `${count} prêmios na roleta`
          : count === 1
            ? '1 item restante'
            : `${count} itens na roleta`
      }</span>`;
    }

    if (ctaBtnEl) {
      ctaBtnEl.disabled = isEmpty || isSpinning || isWinnerFlash;
      if (isSpinning || isWinnerFlash) {
        ctaTextEl.textContent = isWinnerFlash ? 'Sorteado!' : 'Girando…';
      } else if (count === 1) {
        ctaTextEl.textContent = 'Revelar Último Item';
      } else {
        ctaTextEl.textContent = 'Girar Roleta';
      }
      ctaBtnEl.setAttribute(
        'aria-label',
        count === 1 ? 'Revelar Último Item (Espaço)' : 'Girar Roleta (Espaço)'
      );
    }

    if (hubBtnEl) {
      hubBtnEl.disabled = isEmpty || isSpinning || isWinnerFlash;
      hubBtnEl.dataset.spinning = isSpinning || isWinnerFlash ? 'true' : 'false';
      if (hubLabelEl) {
        hubLabelEl.textContent = isSpinning || isWinnerFlash ? '•••' : count === 1 ? 'VER' : 'GIRAR';
      }
    }
  }

  function syncCanvasSize() {
    if (!canvasWrapEl || !canvasEl || !ctx || canvasWrapEl.hidden) return;
    const rect = canvasWrapEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    cssWidth = Math.floor(rect.width);
    cssHeight = Math.floor(rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    canvasEl.width = Math.round(cssWidth * dpr);
    canvasEl.height = Math.round(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Reserve crisp top space for the 12-o'clock flapper bracket
    const topFlapperSpace = Math.max(20, Math.min(34, cssHeight * 0.065));
    const usableW = cssWidth - 20;
    const usableH = cssHeight - topFlapperSpace - 14;
    const maxDiam = Math.max(160, Math.min(usableW, usableH));

    outerRadius = maxDiam * 0.5;
    const bezelThickness = Math.max(18, Math.min(30, outerRadius * 0.11));
    wheelRadius = outerRadius - bezelThickness;
    hubRadius = Math.max(34, Math.min(58, wheelRadius * 0.21));

    cx = cssWidth * 0.5;
    cy = topFlapperSpace + outerRadius + Math.max(0, (usableH - maxDiam) * 0.5);

    if (hubBtnEl) {
      const hubDiam = Math.round(hubRadius * 2);
      hubBtnEl.style.width = `${hubDiam}px`;
      hubBtnEl.style.height = `${hubDiam}px`;
      hubBtnEl.style.left = `${cx}px`;
      hubBtnEl.style.top = `${cy}px`;
    }
  }

  function drawWheel(nowSec) {
    if (!ctx || !canvasEl || canvasWrapEl?.hidden) return;
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const n = items.length;
    if (n === 0) return;

    const bezelMidR = (outerRadius + wheelRadius) * 0.5;

    // 1. Outer Dark-Navy Bezel Ring (#001F40) bordered in #59CCA7 (pulses coral/gold in Tense cliffhangers)
    const tenseVisualState = activeTenseSpin ? activeTenseSpin.tickerState : '';
    const isTenseHot = tenseVisualState === 'tense-hold' || tenseVisualState === 'tense-twist';
    const isTenseCrawl = tenseVisualState === 'tense-crawl';

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, TWO_PI);
    ctx.fillStyle = '#001F40';
    ctx.fill();
    ctx.lineWidth = isTenseHot ? 4.5 : 3.5;
    if (isWinnerFlash) {
      ctx.strokeStyle = '#FFC629';
    } else if (isTenseHot) {
      ctx.strokeStyle = Math.floor(nowSec * 9) % 2 === 0 ? '#FF7A45' : '#FFC629';
    } else if (isTenseCrawl) {
      ctx.strokeStyle = '#FFC629';
    } else {
      ctx.strokeStyle = '#59CCA7';
    }
    ctx.stroke();

    // Subtle inner rim ring separating bezel and wheel face
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius + 3.5, 0, TWO_PI);
    ctx.lineWidth = 2;
    ctx.strokeStyle = isTenseHot ? '#FF7A45' : '#07505A';
    ctx.stroke();
    ctx.restore();

    // 2. 24 Warm-Gold (#FFC629) & Mint (#59CCA7) LED Bulbs around the bezel
    const bulbR = Math.max(3.6, Math.min(6.4, (outerRadius - wheelRadius) * 0.24));
    for (let b = 0; b < BULB_COUNT; b++) {
      const angle = (b / BULB_COUNT) * TWO_PI - Math.PI / 2;
      const bx = cx + Math.cos(angle) * bezelMidR;
      const by = cy + Math.sin(angle) * bezelMidR;

      const isGold = b % 2 === 0;
      let lit = 0.5;
      if (isWinnerFlash) {
        const flashPhase = Math.floor(nowSec * 12) % 2;
        lit = (b + flashPhase) % 2 === 0 ? 1 : 0.25;
      } else if (isTenseHot) {
        const tensePhase = Math.floor(nowSec * 10) % 2;
        lit = (b + tensePhase) % 2 === 0 ? 1 : 0.28;
      } else if (isSpinning) {
        const chasePos = ((bulbPhase % BULB_COUNT) + BULB_COUNT) % BULB_COUNT;
        const dist = Math.min(
          Math.abs(b - chasePos),
          BULB_COUNT - Math.abs(b - chasePos)
        );
        lit = Math.max(0.28, 1 - dist * 0.24);
      } else {
        lit = 0.55 + 0.45 * Math.sin(nowSec * 2.4 + b * 0.52);
      }

      // Socket ring
      ctx.beginPath();
      ctx.arc(bx, by, bulbR + 1.5, 0, TWO_PI);
      ctx.fillStyle = '#04303B';
      ctx.fill();

      // Bulb body
      ctx.beginPath();
      ctx.arc(bx, by, bulbR, 0, TWO_PI);
      if (isTenseHot) {
        ctx.fillStyle = isGold
          ? `rgba(255, 198, 41, ${0.35 + lit * 0.65})`
          : `rgba(255, 122, 69, ${0.35 + lit * 0.65})`;
      } else {
        ctx.fillStyle = isGold
          ? `rgba(255, 198, 41, ${0.32 + lit * 0.68})`
          : `rgba(89, 204, 167, ${0.3 + lit * 0.7})`;
      }
      ctx.fill();

      // Crisp inner filament highlight when bright
      if (lit > 0.68) {
        ctx.beginPath();
        ctx.arc(bx, by, bulbR * 0.46, 0, TWO_PI);
        ctx.fillStyle = isGold ? '#FFF8D6' : isTenseHot ? '#FFE4D6' : '#D8F1EA';
        ctx.fill();
      }
    }

    // 3. Pie Slices
    const sliceArc = TWO_PI / n;
    const pegR = n > 40 ? 2.6 : n > 24 ? 3.8 : n > 14 ? 4.8 : 5.6;
    const pegRingR = wheelRadius - pegR - 3;

    // Adaptive typography sizing for 2 to 60+ items
    const textOuterR = pegRingR - pegR - 8;
    const textInnerR = hubRadius + 14;
    const maxTextWidth = Math.max(40, textOuterR - textInnerR);
    const chordMidR = (textOuterR + textInnerR) * 0.58;
    const chordHeight = n === 1 ? wheelRadius * 0.4 : 2 * chordMidR * Math.sin(sliceArc * 0.5);
    const fontSize = Math.max(
      9,
      Math.min(
        n === 1 ? 30 : 28,
        Math.floor(Math.min(chordHeight * 0.56, wheelRadius * 0.095))
      )
    );

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius, 0, TWO_PI);
    ctx.clip();

    for (let i = 0; i < n; i++) {
      const startA = wheelAngle + i * sliceArc;
      const endA = startA + sliceArc;
      const color = getColor(i);

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      if (n === 1) {
        ctx.arc(cx, cy, wheelRadius, 0, TWO_PI);
      } else {
        ctx.arc(cx, cy, wheelRadius, startA, endA);
        ctx.closePath();
      }
      ctx.fillStyle = color;
      ctx.fill();

      // Winning slice celebration highlight
      if (isWinnerFlash && i === winningHighlightIndex) {
        const pulse = 0.25 + 0.25 * Math.sin(nowSec * 20);
        ctx.fillStyle = `rgba(255, 255, 255, ${pulse})`;
        ctx.fill();
      }

      // Crisp navy slice divider
      if (n > 1) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(startA) * wheelRadius, cy + Math.sin(startA) * wheelRadius);
        ctx.lineWidth = n > 34 ? 1.4 : 2.4;
        ctx.strokeStyle = '#001F40';
        ctx.stroke();
      }

      // Radial Label
      const midA = startA + sliceArc * 0.5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(midA);
      ctx.font = `700 ${fontSize}px 'Prompt', 'Segoe UI', sans-serif`;
      ctx.fillStyle = getContrastText(color);
      ctx.textBaseline = 'middle';

      if (n === 1) {
        ctx.textAlign = 'center';
        const singleLabel = truncateLabel(ctx, items[0], wheelRadius * 1.15);
        ctx.fillText(singleLabel, 0, -(hubRadius + wheelRadius) * 0.48);
      } else {
        ctx.textAlign = 'right';
        const label = truncateLabel(ctx, items[i], maxTextWidth);
        ctx.fillText(label, textOuterR, 0);
      }
      ctx.restore();
    }

    // Subtle geometric inner accent ring on slices
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius - 2, 0, TWO_PI);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#001F40';
    ctx.stroke();

    // Inner decorative track ring near hub
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius + 6, 0, TWO_PI);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0, 31, 64, 0.35)';
    ctx.stroke();

    // Winning slice crisp gold outline
    if (isWinnerFlash && winningHighlightIndex >= 0 && winningHighlightIndex < n) {
      const wStart = wheelAngle + winningHighlightIndex * sliceArc;
      const wEnd = wStart + sliceArc;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelRadius - 2, wStart, wEnd);
      ctx.closePath();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#FFC629';
      ctx.stroke();
    }

    ctx.restore();

    // 4. Metallic Gold Rim Pegs at every slice boundary (or 8 decorative pegs for 1 item)
    const pegCount = n === 1 ? 8 : n;
    const pegArc = TWO_PI / pegCount;
    for (let p = 0; p < pegCount; p++) {
      const angle = wheelAngle + p * pegArc;
      const px = cx + Math.cos(angle) * pegRingR;
      const py = cy + Math.sin(angle) * pegRingR;

      ctx.beginPath();
      ctx.arc(px, py, pegR, 0, TWO_PI);
      ctx.fillStyle = '#FFC629';
      ctx.fill();
      ctx.lineWidth = n > 34 ? 1.2 : 2;
      ctx.strokeStyle = '#001F40';
      ctx.stroke();

      // Tiny specular highlight dot
      if (pegR >= 3.8) {
        ctx.beginPath();
        ctx.arc(px - pegR * 0.28, py - pegR * 0.28, pegR * 0.3, 0, TWO_PI);
        ctx.fillStyle = '#FFF9DB';
        ctx.fill();
      }
    }

    // 5. Center Hub Backing Ring (under the interactive HTML medallion button)
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius + 4, 0, TWO_PI);
    ctx.fillStyle = '#001F40';
    ctx.fill();

    // 6. Top 12-o'clock Flapper / Pointer with Hooke Spring-Damper rotation
    drawFlapper();
  }

  function drawFlapper() {
    const pivotX = cx;
    const pivotY = cy - outerRadius + 3;
    const bezelThickness = outerRadius - wheelRadius;
    const pointerLen = Math.max(bezelThickness + 14, Math.min(48, outerRadius * 0.21));
    const pointerHalfW = Math.max(13, Math.min(20, pointerLen * 0.42));

    // Fixed mounting cap at 12 o'clock
    ctx.save();
    ctx.beginPath();
    ctx.arc(pivotX, pivotY - 4, pointerHalfW * 0.78, Math.PI, TWO_PI);
    ctx.lineTo(pivotX + pointerHalfW * 0.78, pivotY + 2);
    ctx.lineTo(pivotX - pointerHalfW * 0.78, pivotY + 2);
    ctx.closePath();
    ctx.fillStyle = '#001F40';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#59CCA7';
    ctx.stroke();
    ctx.restore();

    // Pivoting flapper body
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(flapperAngle);

    // Flapper silhouette: crisp geometric teardrop/chevron pointing down
    ctx.beginPath();
    ctx.moveTo(0, pointerLen);
    ctx.lineTo(pointerHalfW, 4);
    ctx.arc(0, 0, pointerHalfW, 0, Math.PI, true);
    ctx.closePath();

    ctx.fillStyle = '#FFC629';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#001F40';
    ctx.stroke();

    // Inner dark geometric stripe for high contrast against yellow slices
    ctx.beginPath();
    ctx.moveTo(0, pointerLen - 8);
    ctx.lineTo(pointerHalfW * 0.42, 6);
    ctx.lineTo(-pointerHalfW * 0.42, 6);
    ctx.closePath();
    ctx.fillStyle = '#001F40';
    ctx.fill();

    // Center emerald pivot rivet
    ctx.beginPath();
    ctx.arc(0, 0, pointerHalfW * 0.42, 0, TWO_PI);
    ctx.fillStyle = '#03AB80';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.restore();
  }

  function stepFlapperPhysics(dt) {
    // Sub-stepped Hooke spring-damper for unconditional numerical stability
    const subSteps = 2;
    const subDt = dt / subSteps;
    const stiffness = 360;
    const damping = 18.5;

    for (let s = 0; s < subSteps; s++) {
      const acc = -stiffness * flapperAngle - damping * flapperVel;
      flapperVel += acc * subDt;
      flapperAngle += flapperVel * subDt;

      // Physical stops so flapper never flips upside down (symmetric for reverse roll!)
      if (flapperAngle < -0.82) {
        flapperAngle = -0.82;
        if (flapperVel < 0) flapperVel *= -0.25;
      } else if (flapperAngle > 0.76) {
        flapperAngle = 0.76;
        if (flapperVel > 0) flapperVel *= -0.25;
      }
    }
  }

  function buildTenseSpinPlan(startAngle, targetIndex, n) {
    const sliceArc = TWO_PI / n;
    const marginFrac = Math.min(0.32, Math.max(0.16, 0.022 / Math.max(0.05, sliceArc)));
    const pattern = pickFairIndex(4);

    // Scenario 1 ("Na Trave") places the final settle slightly closer to the crossed peg
    // so the pendulum rollback feels razor-thin while staying strictly inside targetIndex.
    let innerFrac;
    if (pattern === 1) {
      const lo = Math.max(marginFrac, 0.22);
      const hi = Math.max(lo + 0.04, Math.min(0.45, 1 - marginFrac));
      innerFrac = lo + secureRandomFloat() * (hi - lo);
    } else {
      innerFrac = marginFrac + secureRandomFloat() * (1 - 2 * marginFrac);
    }

    const targetMod = normalizeAngle(POINTER_ANGLE - (targetIndex + innerFrac) * sliceArc);
    const currentMod = normalizeAngle(startAngle);
    const deltaToTarget = normalizeAngle(targetMod - currentMod);

    const segments = [];
    let finalAngle = startAngle;

    if (pattern === 0) {
      // 1. Falsa Parada + Arrancada Surpresa ("Quase parou... e puxou!")
      const fullTurns = 8 + Math.floor(secureRandomFloat() * 3); // 8..10 turns
      finalAngle = startAngle + fullTurns * TWO_PI + deltaToTarget;

      const surgeRad = (1.2 + secureRandomFloat() * 1.0) * TWO_PI; // 1.2..2.2 rotations
      const stallAngle = nudgeAngleIntoSliceInterior(finalAngle - surgeRad, sliceArc);
      const holdCreepAngle = stallAngle + Math.min(0.02 * sliceArc, 0.008);

      const dur0 = 3.45 + secureRandomFloat() * 0.55; // 3.45..4.00s
      const dur1 = 0.58 + secureRandomFloat() * 0.26; // 0.58..0.84s
      const dur2 = 3.85 + secureRandomFloat() * 0.8; // 3.85..4.65s

      let t = 0;
      segments.push({
        startT: t,
        endT: (t += dur0),
        startAngle,
        endAngle: stallAngle,
        ease: (u) => easeOutPow(u, 4.1),
        tag: 'PASSANDO',
        state: 'spinning',
        lateU: 0.72,
        lateTag: '⚡ QUASE...',
        lateState: 'tense-crawl',
        lateHeartbeat: { interval: 0.42, minInt: 0.45, maxInt: 0.7 },
      });

      segments.push({
        startT: t,
        endT: (t += dur1),
        startAngle: stallAngle,
        endAngle: holdCreepAngle,
        ease: easeInOutSine,
        tag: '⚡ QUASE...',
        state: 'tense-hold',
        tremble: 0.55,
        heartbeat: { interval: 0.34, minInt: 0.72, maxInt: 0.9 },
      });

      segments.push({
        startT: t,
        endT: (t += dur2),
        startAngle: holdCreepAngle,
        endAngle: finalAngle,
        ease: (u) => easeKickCrawl(u, 4.2),
        tag: '⚡ OPA! QUASE PAROU...',
        state: 'tense-twist',
        onEnter: () => {
          soundEngine?.playTenseFakeout?.();
          soundEngine?.playTenseRewind?.();
          soundEngine?.playTenseRiser?.(Math.min(2.4, dur2 * 0.55));
        },
        lateU: 0.48,
        lateTag: '⚡ AGORA VAI!',
        lateState: 'tense-crawl',
        lateHeartbeat: { interval: 0.36, minInt: 0.65, maxInt: 1.0 },
      });
    } else if (pattern === 1) {
      // 2. Efeito Pêndulo / Recuo na Trave ("Voltou um pouquinho!")
      const fullTurns = 7 + Math.floor(secureRandomFloat() * 3); // 7..9 turns
      finalAngle = startAngle + fullTurns * TWO_PI + deltaToTarget;

      // Cross just past the boundary peg into decoy slice (targetIndex - 1 + n) % n
      const overshootFrac = 0.13 + secureRandomFloat() * 0.14; // 13%..27% of slice past peg
      const peakAngle = finalAngle + (innerFrac + overshootFrac) * sliceArc;
      const wobbleAmp = Math.min(0.008 * sliceArc, overshootFrac * 0.08 * sliceArc);

      const dur0 = 5.55 + secureRandomFloat() * 0.9; // 5.55..6.45s
      const dur1 = 0.48 + secureRandomFloat() * 0.17; // 0.48..0.65s
      const dur2 = 1.55 + secureRandomFloat() * 0.5; // 1.55..2.05s

      let t = 0;
      segments.push({
        startT: t,
        endT: (t += dur0),
        startAngle,
        endAngle: peakAngle,
        ease: (u) => easeOutPow(u, 4.4),
        tag: 'PASSANDO',
        state: 'spinning',
        lateU: 0.72,
        lateTag: '⚡ QUASE...',
        lateState: 'tense-crawl',
        lateHeartbeat: { interval: 0.42, minInt: 0.5, maxInt: 0.85 },
      });

      segments.push({
        startT: t,
        endT: (t += dur1),
        startAngle: peakAngle,
        endAngle: peakAngle,
        ease: () => 0,
        customAngle: (u) => peakAngle + Math.sin(u * Math.PI * 3) * wobbleAmp,
        tag: '⚡ NA TRAVE!',
        state: 'tense-hold',
        tremble: 1.0,
        heartbeat: { interval: 0.28, minInt: 0.88, maxInt: 1.0 },
      });

      segments.push({
        startT: t,
        endT: (t += dur2),
        startAngle: peakAngle,
        endAngle: finalAngle,
        ease: easeInOutSine,
        tag: '⚡ VOLTOU!',
        state: 'tense-twist',
        reverseCrossTag: '⚡ VIROU!',
        onEnter: () => {
          soundEngine?.playTenseRewind?.();
          soundEngine?.playTenseFakeout?.();
        },
      });
    } else if (pattern === 2) {
      // 3. Duplo Drible ("Para... vai... para... vai!")
      const creepSlices = 1 + Math.floor(secureRandomFloat() * 3); // 1..3 slices
      const kickSlices = 3 + Math.floor(secureRandomFloat() * 4); // 3..6 slices
      const minTurnsForSlices = Math.ceil((creepSlices + kickSlices) / n) + 4;
      const fullTurns = Math.max(7, minTurnsForSlices) + Math.floor(secureRandomFloat() * 2);
      finalAngle = startAngle + fullTurns * TWO_PI + deltaToTarget;

      let decoy2Angle = nudgeAngleIntoSliceInterior(finalAngle - creepSlices * sliceArc, sliceArc);
      if (finalAngle - decoy2Angle < 0.6 * sliceArc) {
        decoy2Angle = finalAngle - (creepSlices + 0.25) * sliceArc;
        decoy2Angle = nudgeAngleIntoSliceInterior(decoy2Angle, sliceArc);
      }
      const decoy2HoldEnd = decoy2Angle + Math.min(0.015 * sliceArc, 0.006);

      let decoy1Angle = nudgeAngleIntoSliceInterior(decoy2Angle - kickSlices * sliceArc, sliceArc);
      if (decoy2Angle - decoy1Angle < 2.2 * sliceArc) {
        decoy1Angle = decoy2Angle - kickSlices * sliceArc;
      }
      const decoy1HoldEnd = decoy1Angle + Math.min(0.015 * sliceArc, 0.006);

      const dur0 = 3.25 + secureRandomFloat() * 0.5; // 3.25..3.75s
      const dur1 = 0.48 + secureRandomFloat() * 0.18; // 0.48..0.66s
      const dur2 = 1.75 + secureRandomFloat() * 0.45; // 1.75..2.20s
      const dur3 = 0.52 + secureRandomFloat() * 0.2; // 0.52..0.72s
      const dur4 = 2.05 + secureRandomFloat() * 0.55; // 2.05..2.60s

      let t = 0;
      segments.push({
        startT: t,
        endT: (t += dur0),
        startAngle,
        endAngle: decoy1Angle,
        ease: (u) => easeOutPow(u, 4.1),
        tag: 'PASSANDO',
        state: 'spinning',
      });

      segments.push({
        startT: t,
        endT: (t += dur1),
        startAngle: decoy1Angle,
        endAngle: decoy1HoldEnd,
        ease: easeInOutSine,
        tag: '⚡ SERÁ?!',
        state: 'tense-hold',
        tremble: 0.65,
        heartbeat: { interval: 0.34, minInt: 0.65, maxInt: 0.78 },
      });

      segments.push({
        startT: t,
        endT: (t += dur2),
        startAngle: decoy1HoldEnd,
        endAngle: decoy2Angle,
        ease: (u) => easeKickCrawl(u, 2.8),
        tag: '⚡ OPA! FOI MAIS!',
        state: 'tense-twist',
        onEnter: () => {
          soundEngine?.playTenseFakeout?.();
        },
      });

      segments.push({
        startT: t,
        endT: (t += dur3),
        startAngle: decoy2Angle,
        endAngle: decoy2HoldEnd,
        ease: easeInOutSine,
        tag: '⚡ ESPERA...',
        state: 'tense-hold',
        tremble: 0.85,
        heartbeat: { interval: 0.3, minInt: 0.82, maxInt: 0.95 },
      });

      segments.push({
        startT: t,
        endT: (t += dur4),
        startAngle: decoy2HoldEnd,
        endAngle: finalAngle,
        ease: (u) => easeKickCrawl(u, 2.3),
        tag: '⚡ SEGURA...',
        state: 'tense-crawl',
        onEnter: () => {
          soundEngine?.playTenseRiser?.(Math.min(2.2, dur4 * 0.85));
        },
        heartbeat: { interval: 0.36, minInt: 0.8, maxInt: 1.0 },
      });
    } else {
      // 4. Câmera Lenta Agonizante ("Suspense Infinito")
      const crawlSlices = 5 + Math.floor(secureRandomFloat() * 3); // 5..7 slices
      const minTurnsForSlices = Math.ceil(crawlSlices / n) + 4;
      const fullTurns = Math.max(6, minTurnsForSlices) + Math.floor(secureRandomFloat() * 2);
      finalAngle = startAngle + fullTurns * TWO_PI + deltaToTarget;

      const crawlStartAngle = finalAngle - crawlSlices * sliceArc;
      const rippleFreq = 3.2 + secureRandomFloat() * 2.4;
      const ripplePhase = secureRandomFloat() * TWO_PI;
      const rippleAmp = 0.34 + secureRandomFloat() * 0.14;
      const rippleEase = createRippleCrawlEase(rippleFreq, ripplePhase, rippleAmp);

      const dur0 = 2.85 + secureRandomFloat() * 0.45; // 2.85..3.30s
      const dur1 = 5.05 + secureRandomFloat() * 1.35; // 5.05..6.40s

      let t = 0;
      segments.push({
        startT: t,
        endT: (t += dur0),
        startAngle,
        endAngle: crawlStartAngle,
        ease: (u) => easeOutPow(u, 3.2),
        tag: 'PASSANDO',
        state: 'spinning',
      });

      segments.push({
        startT: t,
        endT: (t += dur1),
        startAngle: crawlStartAngle,
        endAngle: finalAngle,
        ease: rippleEase,
        tag: '⚡ CÂMERA LENTA...',
        state: 'tense-crawl',
        onEnter: () => {
          soundEngine?.playTenseRiser?.(dur1 * 0.82);
        },
        lateU: 0.62,
        lateTag: '⚡ QUASE LÁ...',
        lateState: 'tense-crawl',
        heartbeat: { interval: 0.52, endInterval: 0.28, minInt: 0.45, maxInt: 1.0 },
      });
    }

    const totalDuration = segments[segments.length - 1].endT;
    return {
      pattern,
      segments,
      totalDuration,
      finalAngle,
      currentSegIdx: -1,
      lastHeartbeatT: -10,
      tickerTag: 'PASSANDO',
      tickerState: 'spinning',
      reverseCrossed: false,
    };
  }

  function stepTenseSpin(dt, nowSec) {
    const plan = activeTenseSpin;
    const prevAngle = wheelAngle;
    spinElapsed += dt;
    const clampedT = Math.min(plan.totalDuration, spinElapsed);

    // Locate active segment
    let segIdx = plan.segments.length - 1;
    for (let i = 0; i < plan.segments.length; i++) {
      if (clampedT <= plan.segments[i].endT || i === plan.segments.length - 1) {
        segIdx = i;
        break;
      }
    }
    const seg = plan.segments[segIdx];
    const segDur = Math.max(0.001, seg.endT - seg.startT);
    const u = Math.max(0, Math.min(1, (clampedT - seg.startT) / segDur));

    // Fire segment entry hooks cleanly (handling skipped micro-segments if any)
    if (segIdx !== plan.currentSegIdx) {
      for (let k = plan.currentSegIdx + 1; k <= segIdx; k++) {
        plan.segments[k].onEnter?.();
      }
      plan.currentSegIdx = segIdx;
      plan.tickerTag = seg.tag || 'PASSANDO';
      plan.tickerState = seg.state || 'spinning';
      const curSlice = getSliceIndexAtPointer(wheelAngle, items.length);
      updateTicker(curSlice, plan.tickerState, plan.tickerTag);
    }

    // Late-segment tag/state escalation
    if (seg.lateU !== undefined && u >= seg.lateU) {
      const desiredTag = seg.lateTag || plan.tickerTag;
      const desiredState = seg.lateState || plan.tickerState;
      if (desiredTag !== plan.tickerTag || desiredState !== plan.tickerState) {
        plan.tickerTag = desiredTag;
        plan.tickerState = desiredState;
        const curSlice = getSliceIndexAtPointer(wheelAngle, items.length);
        updateTicker(curSlice, plan.tickerState, plan.tickerTag);
      }
    }

    // Evaluate exact wheel angle
    if (clampedT >= plan.totalDuration) {
      wheelAngle = plan.finalAngle;
    } else if (typeof seg.customAngle === 'function') {
      wheelAngle = seg.customAngle(u);
    } else {
      wheelAngle = seg.startAngle + (seg.endAngle - seg.startAngle) * seg.ease(u);
    }

    // Heartbeat pulses during suspenseful holds & crawls
    const hb =
      seg.heartbeat || (seg.lateU !== undefined && u >= seg.lateU ? seg.lateHeartbeat : null);
    if (hb) {
      const hbProgress =
        seg.lateU !== undefined && !seg.heartbeat
          ? Math.max(0, Math.min(1, (u - seg.lateU) / Math.max(0.01, 1 - seg.lateU)))
          : u;
      const interval =
        hb.endInterval !== undefined
          ? hb.interval + (hb.endInterval - hb.interval) * hbProgress
          : hb.interval;
      if (spinElapsed - plan.lastHeartbeatT >= interval) {
        plan.lastHeartbeatT = spinElapsed;
        const intensity = hb.minInt + (hb.maxInt - hb.minInt) * hbProgress;
        soundEngine?.playTenseHeartbeat?.(Math.min(1, Math.max(0.15, intensity)));
      }
    }

    // Subtle physical flapper tremble during cliffhanger hangs ("Na Trave!", "Será?!")
    if (seg.tremble) {
      flapperVel += Math.sin(nowSec * 52) * 14 * seg.tremble * dt;
    }

    const angularVelocity = (wheelAngle - prevAngle) / Math.max(0.001, dt);
    const speedRatio = Math.min(1, Math.abs(angularVelocity) / Math.max(1, spinMaxVelocity));

    // Bulb chase follows direction of rotation
    const dirSign = angularVelocity < -0.02 ? -1 : 1;
    bulbPhase += dirSign * dt * (4 + speedRatio * 26);

    // Exact bidirectional peg boundary detection
    const n = items.length;
    const pegArc = TWO_PI / n;
    const unwrappedBucket = Math.floor((POINTER_ANGLE - wheelAngle) / pegArc);
    const currentSlice = getSliceIndexAtPointer(wheelAngle, n);

    if (unwrappedBucket !== lastUnwrappedPegBucket) {
      const movedBackward = unwrappedBucket > lastUnwrappedPegBucket;
      lastUnwrappedPegBucket = unwrappedBucket;
      lastSliceIndex = currentSlice;

      // Audio tick synced on both forward AND reverse peg crossings!
      soundEngine?.playPegTick?.(Math.max(0.14, speedRatio));

      // Flapper kicks right (negative angle) on forward spin, left (positive angle) on reverse roll
      const kickVel = 10 + speedRatio * 22;
      if (movedBackward) {
        flapperVel = Math.min(26, flapperVel + kickVel * 0.9);
        flapperAngle = Math.max(flapperAngle, 0.1 + speedRatio * 0.22);
        if (seg.reverseCrossTag && !plan.reverseCrossed) {
          plan.reverseCrossed = true;
          plan.tickerTag = seg.reverseCrossTag;
        }
      } else {
        flapperVel = Math.max(-28, flapperVel - kickVel);
        flapperAngle = Math.min(flapperAngle, -0.1 - speedRatio * 0.24);
      }

      updateTicker(currentSlice, plan.tickerState, plan.tickerTag);
      pulseTickerPop();
    }

    if (spinElapsed >= plan.totalDuration) {
      wheelAngle = plan.finalAngle;
      finishSpin();
    }
  }

  function tickLoop(timestamp) {
    if (!mounted) return;
    if (!lastFrameTime) lastFrameTime = timestamp;
    const rawDt = (timestamp - lastFrameTime) / 1000;
    lastFrameTime = timestamp;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.04);

    if (isSpinning) {
      if (activeTenseSpin) {
        stepTenseSpin(dt, timestamp / 1000);
      } else {
        spinElapsed += dt;
        const u = Math.min(1, spinElapsed / spinDuration);
        wheelAngle = spinStartAngle + spinTotalDelta * easeOutWheel(u);

        const angularVelocity = (spinTotalDelta / spinDuration) * easeOutWheelDeriv(u);
        const speedRatio = Math.min(1, Math.max(0, angularVelocity / Math.max(1, spinMaxVelocity)));

        bulbPhase += dt * (4 + speedRatio * 26);

        // Compute exact slice currently under 12-o'clock pointer
        const n = items.length;
        const pegCount = n === 1 ? 8 : n;
        const pegArc = TWO_PI / pegCount;
        const unwrappedBucket = Math.floor((POINTER_ANGLE - wheelAngle) / pegArc);
        const currentSlice = getSliceIndexAtPointer(wheelAngle, n);

        if (unwrappedBucket !== lastUnwrappedPegBucket) {
          lastUnwrappedPegBucket = unwrappedBucket;
          lastSliceIndex = currentSlice;

          // Synced peg tick audio + realistic Hooke deflection kick
          soundEngine?.playPegTick?.(speedRatio);

          // Peg moving clockwise pushes downward flapper tip to the right => negative angle in Canvas 2D
          const kickVel = 10 + speedRatio * 22;
          flapperVel = Math.max(-28, flapperVel - kickVel);
          flapperAngle = Math.min(flapperAngle, -0.1 - speedRatio * 0.24);

          if (n > 1) {
            updateTicker(currentSlice, 'spinning');
            pulseTickerPop();
          }
        }

        if (u >= 1) {
          finishSpin();
        }
      }
    }

    stepFlapperPhysics(dt);
    drawWheel(timestamp / 1000);

    rafId = requestAnimationFrame(tickLoop);
  }

  function finishSpin() {
    isSpinning = false;
    activeTenseSpin = null;
    const n = items.length;
    // Winner derived directly from the exact slice under 12-o'clock pointer => ZERO mismatch
    const winnerIndex = getSliceIndexAtPointer(wheelAngle, n);
    const winnerItem = items[winnerIndex];
    const winnerColor = getColor(winnerIndex);

    winningHighlightIndex = winnerIndex;
    isWinnerFlash = true;
    updateTicker(winnerIndex, 'winner');
    updateControlsUI();

    addTimer(() => {
      if (!mounted) return;
      isWinnerFlash = false;
      winningHighlightIndex = -1;
      updateControlsUI();
      onBusyChange?.(false);

      if (winnerItem !== undefined) {
        onWinner?.({
          item: winnerItem,
          color: winnerColor,
          gameId: 'roulette',
          gameName: 'Roleta da Sorte',
        });
      }

      // Apply any list updates that arrived while spinning
      if (pendingItems !== null) {
        const next = pendingItems;
        pendingItems = null;
        applyItems(next);
      }
    }, 480);
  }

  function startSpin() {
    if (!mounted || isSpinning || isWinnerFlash) return;
    if (items.length === 0) return;

    const isTense = Boolean(store?.getTenseMode?.());

    soundEngine?.unlock?.();
    soundEngine?.playSpinStart?.();

    const n = items.length;
    isSpinning = true;
    isWinnerFlash = false;
    winningHighlightIndex = -1;
    activeTenseSpin = null;
    onBusyChange?.(true);
    updateControlsUI();

    if (n === 1) {
      // Single item: crisp celebratory spin & reveal
      spinStartAngle = wheelAngle;
      spinTotalDelta = TWO_PI * 2 + secureRandomFloat() * Math.PI * 0.5;
      spinDuration = 1.65;
      spinElapsed = 0;
      spinMaxVelocity = (spinTotalDelta / spinDuration) * 4.25;
      lastSliceIndex = getSliceIndexAtPointer(wheelAngle, 8);
      lastUnwrappedPegBucket = Math.floor((POINTER_ANGLE - wheelAngle) / (TWO_PI / 8));
      updateTicker(0, 'spinning');
      return;
    }

    // Fair uniform winner selection via crypto.getRandomValues (1/N exact in normal & tense modes)
    const targetIndex = pickFairIndex(n);
    const sliceArc = TWO_PI / n;
    lastSliceIndex = getSliceIndexAtPointer(wheelAngle, n);
    lastUnwrappedPegBucket = Math.floor((POINTER_ANGLE - wheelAngle) / sliceArc);

    if (isTense) {
      spinStartAngle = wheelAngle;
      spinElapsed = 0;
      spinMaxVelocity = 34;
      activeTenseSpin = buildTenseSpinPlan(wheelAngle, targetIndex, n);
      updateTicker(lastSliceIndex, 'spinning', 'PASSANDO');
      return;
    }

    // Normal mode: 100% original crisp spin physics
    // Anti-boundary-tie guard: stop strictly within safe interior [16%..84%] of the winning slice
    const marginFrac = Math.min(0.32, Math.max(0.16, 0.022 / Math.max(0.05, sliceArc)));
    const innerFrac = marginFrac + secureRandomFloat() * (1 - 2 * marginFrac);

    // Exact target angle mod 2*PI so getSliceIndexAtPointer(finalAngle, n) === targetIndex
    const targetMod = normalizeAngle(POINTER_ANGLE - (targetIndex + innerFrac) * sliceArc);
    const currentMod = normalizeAngle(wheelAngle);
    const deltaToTarget = normalizeAngle(targetMod - currentMod);

    const fullTurns = 7 + Math.floor(secureRandomFloat() * 4); // 7 to 10 full turns
    spinStartAngle = wheelAngle;
    spinTotalDelta = fullTurns * TWO_PI + deltaToTarget;
    spinDuration = 5.6 + secureRandomFloat() * 1.25; // 5.6s – 6.85s
    spinElapsed = 0;
    spinMaxVelocity = (spinTotalDelta / spinDuration) * 4.25;

    updateTicker(lastSliceIndex, 'spinning');
  }

  function applyItems(nextList) {
    const cleaned = Array.isArray(nextList)
      ? nextList.filter((s) => String(s ?? '').trim().length > 0)
      : [];
    items = cleaned;
    isWinnerFlash = false;
    winningHighlightIndex = -1;
    resetWheelAngleForItems();
    updateControlsUI();
    updateTicker(items.length > 0 ? getSliceIndexAtPointer(wheelAngle, items.length) : -1, 'idle');
    syncCanvasSize();
  }

  function handleWindowResize() {
    syncCanvasSize();
  }

  function buildDOM() {
    container.innerHTML = '';

    rootEl = document.createElement('div');
    rootEl.className = 'roleta-stage';

    // Top Live Ticker Pill
    tickerEl = document.createElement('div');
    tickerEl.className = 'roleta-ticker';
    tickerEl.dataset.state = 'idle';
    tickerEl.setAttribute('aria-live', 'polite');

    tickerTagEl = document.createElement('span');
    tickerTagEl.className = 'roleta-ticker-tag';
    tickerTagEl.textContent = 'NO PONTEIRO';

    tickerSwatchEl = document.createElement('span');
    tickerSwatchEl.className = 'roleta-ticker-swatch';

    tickerTextEl = document.createElement('span');
    tickerTextEl.className = 'roleta-ticker-text';

    tickerEl.append(tickerTagEl, tickerSwatchEl, tickerTextEl);

    // Canvas Stage + Center Hub Medallion Button
    canvasWrapEl = document.createElement('div');
    canvasWrapEl.className = 'roleta-canvas-wrap';

    canvasEl = document.createElement('canvas');
    canvasEl.className = 'roleta-canvas';
    ctx = canvasEl.getContext('2d');

    hubBtnEl = document.createElement('button');
    hubBtnEl.type = 'button';
    hubBtnEl.className = 'roleta-hub-btn';
    hubBtnEl.setAttribute('aria-label', 'Girar Roleta');

    const hubInner = document.createElement('span');
    hubInner.className = 'roleta-hub-inner';

    hubLabelEl = document.createElement('span');
    hubLabelEl.className = 'roleta-hub-label';
    hubLabelEl.textContent = 'GIRAR';

    hubInner.appendChild(hubLabelEl);
    hubBtnEl.appendChild(hubInner);
    hubBtnEl.addEventListener('click', startSpin);

    canvasWrapEl.append(canvasEl, hubBtnEl);

    // Empty State
    emptyEl = document.createElement('div');
    emptyEl.className = 'roleta-empty';
    emptyEl.hidden = true;
    emptyEl.innerHTML = `
      <div class="roleta-empty-icon" aria-hidden="true">!</div>
      <h2 class="roleta-empty-title">Nenhum participante ativo</h2>
      <p class="roleta-empty-desc">
        Adicione nomes ou itens no painel lateral, ou carregue um preset pronto para girar a Roleta da Sorte.
      </p>
    `;

    // Bottom Controls
    const controlsEl = document.createElement('div');
    controlsEl.className = 'roleta-controls';

    ctaBtnEl = document.createElement('button');
    ctaBtnEl.type = 'button';
    ctaBtnEl.className = 'roleta-cta-btn';

    ctaTextEl = document.createElement('span');
    ctaTextEl.textContent = 'Girar Roleta';

    const kbdEl = document.createElement('kbd');
    kbdEl.className = 'roleta-cta-kbd';
    kbdEl.textContent = 'Espaço';

    ctaBtnEl.append(ctaTextEl, kbdEl);
    ctaBtnEl.addEventListener('click', startSpin);

    countPillEl = document.createElement('div');
    countPillEl.className = 'roleta-count-pill';

    controlsEl.append(ctaBtnEl, countPillEl);

    rootEl.append(tickerEl, canvasWrapEl, emptyEl, controlsEl);
    container.appendChild(rootEl);
  }

  return {
    mount() {
      if (mounted) return;
      mounted = true;
      buildDOM();
      applyItems(readStoreItems());

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          syncCanvasSize();
        });
        resizeObserver.observe(canvasWrapEl);
      }
      window.addEventListener('resize', handleWindowResize);

      // Wait a frame so fonts/flex layout settle cleanly
      addTimer(() => syncCanvasSize(), 40);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          if (mounted) syncCanvasSize();
        });
      }

      lastFrameTime = 0;
      rafId = requestAnimationFrame(tickLoop);
    },

    unmount() {
      if (!mounted) return;
      mounted = false;

      if (isSpinning || isWinnerFlash) {
        isSpinning = false;
        isWinnerFlash = false;
        activeTenseSpin = null;
        onBusyChange?.(false);
      }

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      clearAllTimers();

      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      window.removeEventListener('resize', handleWindowResize);

      if (hubBtnEl) hubBtnEl.removeEventListener('click', startSpin);
      if (ctaBtnEl) ctaBtnEl.removeEventListener('click', startSpin);

      if (container) container.innerHTML = '';
      rootEl = null;
      tickerEl = null;
      canvasWrapEl = null;
      canvasEl = null;
      ctx = null;
      hubBtnEl = null;
      ctaBtnEl = null;
    },

    triggerAction() {
      startSpin();
    },

    onItemsChange(nextItems) {
      if (!mounted) return;
      if (isSpinning || isWinnerFlash) {
        pendingItems = Array.isArray(nextItems) ? [...nextItems] : readStoreItems();
        return;
      }
      applyItems(Array.isArray(nextItems) ? nextItems : readStoreItems());
    },

    resize() {
      if (!mounted) return;
      syncCanvasSize();
    },
  };
}
