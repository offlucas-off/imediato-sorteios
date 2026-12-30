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
  let winningHighlightIndex = -1;
  let isWinnerFlash = false;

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
      return;
    }
    const sliceArc = TWO_PI / items.length;
    // Center slice 0 cleanly under 12 o'clock at rest
    wheelAngle = normalizeAngle(POINTER_ANGLE - sliceArc * 0.5);
    lastSliceIndex = getSliceIndexAtPointer(wheelAngle, items.length);
  }

  function isPrizesLayer() {
    return typeof store?.getActiveLayer === 'function' && store.getActiveLayer() === 'prizes';
  }

  function updateTicker(sliceIdx, mode = 'idle') {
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

    if (mode === 'winner') {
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

    // 1. Outer Dark-Navy Bezel Ring (#001F40) bordered in #59CCA7
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, TWO_PI);
    ctx.fillStyle = '#001F40';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = isWinnerFlash ? '#FFC629' : '#59CCA7';
    ctx.stroke();

    // Subtle inner rim ring separating bezel and wheel face
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius + 3.5, 0, TWO_PI);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#07505A';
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
      } else if (isSpinning) {
        const chasePos = bulbPhase % BULB_COUNT;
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
      ctx.fillStyle = isGold
        ? `rgba(255, 198, 41, ${0.32 + lit * 0.68})`
        : `rgba(89, 204, 167, ${0.3 + lit * 0.7})`;
      ctx.fill();

      // Crisp inner filament highlight when bright
      if (lit > 0.68) {
        ctx.beginPath();
        ctx.arc(bx, by, bulbR * 0.46, 0, TWO_PI);
        ctx.fillStyle = isGold ? '#FFF8D6' : '#D8F1EA';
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

      // Physical stops so flapper never flips upside down
      if (flapperAngle < -0.82) {
        flapperAngle = -0.82;
        if (flapperVel < 0) flapperVel *= -0.25;
      } else if (flapperAngle > 0.34) {
        flapperAngle = 0.34;
        if (flapperVel > 0) flapperVel *= -0.25;
      }
    }
  }

  function tickLoop(timestamp) {
    if (!mounted) return;
    if (!lastFrameTime) lastFrameTime = timestamp;
    const rawDt = (timestamp - lastFrameTime) / 1000;
    lastFrameTime = timestamp;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.04);

    if (isSpinning) {
      spinElapsed += dt;
      const u = Math.min(1, spinElapsed / spinDuration);
      wheelAngle = spinStartAngle + spinTotalDelta * easeOutWheel(u);

      const angularVelocity = (spinTotalDelta / spinDuration) * easeOutWheelDeriv(u);
      const speedRatio = Math.min(1, Math.max(0, angularVelocity / Math.max(1, spinMaxVelocity)));

      bulbPhase += dt * (4 + speedRatio * 26);

      // Compute exact slice currently under 12-o'clock pointer
      const n = items.length;
      const pegCount = n === 1 ? 8 : n;
      const currentPegBucket = getSliceIndexAtPointer(wheelAngle, pegCount);
      const currentSlice = getSliceIndexAtPointer(wheelAngle, n);

      if (currentPegBucket !== lastSliceIndex) {
        lastSliceIndex = currentPegBucket;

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

    stepFlapperPhysics(dt);
    drawWheel(timestamp / 1000);

    rafId = requestAnimationFrame(tickLoop);
  }

  function finishSpin() {
    isSpinning = false;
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

    soundEngine?.unlock?.();
    soundEngine?.playSpinStart?.();

    const n = items.length;
    isSpinning = true;
    isWinnerFlash = false;
    winningHighlightIndex = -1;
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
      updateTicker(0, 'spinning');
      return;
    }

    // Fair uniform winner selection via crypto.getRandomValues
    const targetIndex = pickFairIndex(n);
    const sliceArc = TWO_PI / n;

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
    lastSliceIndex = getSliceIndexAtPointer(wheelAngle, n);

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
