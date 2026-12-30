import './slot.css';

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

const BULBS_PER_STRIP = 14;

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

function secureRandomFloat() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

function easeOutCubic(t) {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function easeOutQuart(t) {
  const inv = 1 - t;
  return 1 - inv * inv * inv * inv;
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function sizeClassForText(text) {
  const len = String(text ?? '').trim().length;
  if (len > 28) return 'slot-cell-text slot-cell-text--sm';
  if (len > 16) return 'slot-cell-text slot-cell-text--md';
  return 'slot-cell-text';
}

export function createSlotGame({ container, store, soundEngine, onWinner, onBusyChange }) {
  let mounted = false;
  let items = [];
  let pendingItems = null;
  let isSpinning = false;
  let isJackpotFlash = false;

  // DOM refs
  let rootEl = null;
  let machineRowEl = null;
  let cabinetEl = null;
  let marqueeTitleEl = null;
  let leverBtnEl = null;
  let ctaBtnEl = null;
  let ctaTextEl = null;
  let countPillEl = null;
  let emptyEl = null;
  let bulbEls = [];

  // 3 reels
  const reels = [0, 1, 2].map((index) => ({
    index,
    windowEl: null,
    stripEl: null,
    lampEl: null,
    lampTextEl: null,
    cellHeight: 100,
    stripEntries: [], // { text, color }
    currentCellPos: 1, // cell index currently centered in viewport
    targetCellPos: 1,
    locked: false,
    stopTriggered: false,
    slowRollNotified: false,
    lastTickCell: 1,
  }));

  // Spin choreography state
  let spinStartTs = 0;
  let spinWinner = null; // { item, color }
  let isSingleMode = false;
  let activeTensePlan = null;
  let lastSpinTickMs = 0;
  let bulbAcc = 0;
  let bulbStep = 0;
  let lastFrameTs = 0;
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

  function randomEntryExcluding(excludedText) {
    if (items.length === 0) return { text: '—', color: FALLBACK_COLORS[0] };
    if (items.length === 1) return { text: items[0], color: getColor(0) };
    let idx = pickFairIndex(items.length);
    if (excludedText !== undefined && items[idx] === excludedText) {
      idx = (idx + 1 + pickFairIndex(items.length - 1)) % items.length;
    }
    return { text: items[idx], color: getColor(idx) };
  }

  function randomEntryExcludingSet(excludedList) {
    if (items.length === 0) return { text: '—', color: FALLBACK_COLORS[0] };
    const blocked = new Set(excludedList.filter((v) => v !== undefined && v !== null));
    const candidates = [];
    for (let i = 0; i < items.length; i++) {
      if (!blocked.has(items[i])) candidates.push(i);
    }
    if (candidates.length === 0) {
      return randomEntryExcluding(excludedList[0]);
    }
    const chosen = candidates[pickFairIndex(candidates.length)];
    return { text: items[chosen], color: getColor(chosen) };
  }

  function createCellNode(entry, heightPx) {
    const cell = document.createElement('div');
    cell.className = 'slot-cell';
    cell.style.height = `${heightPx}px`;

    const accent = document.createElement('span');
    accent.className = 'slot-cell-accent';
    accent.style.backgroundColor = entry.color;

    const text = document.createElement('span');
    text.className = sizeClassForText(entry.text);
    text.textContent = entry.text;

    cell.append(accent, text);
    return cell;
  }

  function renderReelStrip(reel) {
    if (!reel.stripEl) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < reel.stripEntries.length; i++) {
      frag.appendChild(createCellNode(reel.stripEntries[i], reel.cellHeight));
    }
    reel.stripEl.innerHTML = '';
    reel.stripEl.appendChild(frag);
    applyReelTransform(reel);
  }

  function applyReelTransform(reel) {
    if (!reel.stripEl) return;
    // Cell k is centered in the 3-row viewport when offset = -(k - 1) * cellHeight
    const translateY = -(reel.currentCellPos - 1) * reel.cellHeight;
    reel.stripEl.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0)`;
  }

  function measureReels() {
    for (const reel of reels) {
      if (!reel.windowEl || machineRowEl?.hidden) continue;
      const h = reel.windowEl.clientHeight;
      if (h < 60) continue;
      const nextCellH = h / 3;
      if (Math.abs(nextCellH - reel.cellHeight) > 0.4) {
        reel.cellHeight = nextCellH;
        const cells = reel.stripEl ? reel.stripEl.children : [];
        for (let i = 0; i < cells.length; i++) {
          cells[i].style.height = `${nextCellH}px`;
        }
      }
      applyReelTransform(reel);
    }
  }

  function setCabinetState(state, marqueeText) {
    if (cabinetEl) cabinetEl.dataset.state = state;
    if (marqueeTitleEl && marqueeText) marqueeTitleEl.textContent = marqueeText;
  }

  function setReelLamp(reel, mode, label) {
    if (!reel.lampEl) return;
    reel.lampEl.dataset.lamp = mode;
    if (reel.lampTextEl) reel.lampTextEl.textContent = label;
    if (reel.windowEl) reel.windowEl.dataset.locked = mode === 'locked' ? 'true' : 'false';
  }

  function isPrizesLayer() {
    return typeof store?.getActiveLayer === 'function' && store.getActiveLayer() === 'prizes';
  }

  function updateControlsUI() {
    const count = items.length;
    const isEmpty = count === 0;
    const prizesMode = isPrizesLayer();

    if (emptyEl) {
      emptyEl.hidden = !isEmpty;
      const titleEl = emptyEl.querySelector('.slot-empty-title');
      const descEl = emptyEl.querySelector('.slot-empty-desc');
      if (titleEl) {
        titleEl.textContent = prizesMode ? 'Nenhum prêmio ativo' : 'Nenhum participante ativo';
      }
      if (descEl) {
        descEl.textContent = prizesMode
          ? 'Adicione brindes ou prêmios no painel lateral, ou carregue um preset pronto para puxar a alavanca do Caça-Níquel.'
          : 'Adicione nomes ou itens no painel lateral, ou carregue um preset pronto para puxar a alavanca do Caça-Níquel.';
      }
    }
    if (machineRowEl) machineRowEl.hidden = isEmpty;

    if (countPillEl) {
      countPillEl.innerHTML = `<span class="slot-count-dot"></span><span>${
        prizesMode
          ? count === 1
            ? '1 prêmio restante'
            : `${count} prêmios no sorteio`
          : count === 1
            ? '1 item restante'
            : `${count} itens no sorteio`
      }</span>`;
    }

    if (ctaBtnEl) {
      ctaBtnEl.disabled = isEmpty || isSpinning || isJackpotFlash;
      if (isSpinning || isJackpotFlash) {
        ctaTextEl.textContent = isJackpotFlash ? 'Jackpot!' : 'Rolando…';
      } else if (count === 1) {
        ctaTextEl.textContent = 'Revelar Último Item';
      } else {
        ctaTextEl.textContent = 'Puxar Alavanca';
      }
      ctaBtnEl.setAttribute(
        'aria-label',
        count === 1 ? 'Revelar Último Item (Espaço)' : 'Puxar Alavanca (Espaço)'
      );
    }

    if (leverBtnEl) {
      leverBtnEl.disabled = isEmpty || isSpinning || isJackpotFlash;
    }
  }

  function populateIdleReels() {
    if (items.length === 0) return;

    for (let r = 0; r < 3; r++) {
      const reel = reels[r];
      const baseIdx = (r * 2) % items.length;
      const prevIdx = (baseIdx - 1 + items.length) % items.length;
      const nextIdx = (baseIdx + 1) % items.length;

      reel.stripEntries = [
        { text: items[prevIdx], color: getColor(prevIdx) },
        { text: items[baseIdx], color: getColor(baseIdx) },
        { text: items[nextIdx], color: getColor(nextIdx) },
      ];
      reel.currentCellPos = 1;
      reel.targetCellPos = 1;
      reel.locked = false;
      reel.stopTriggered = false;
      reel.slowRollNotified = false;
      reel.lastTickCell = 1;

      renderReelStrip(reel);
      setReelLamp(reel, 'idle', `ROLO ${r + 1}`);
    }

    setCabinetState('idle', 'CAÇA-NÍQUEL IMEDIATO');
  }

  function buildSpinStripForReel(reel, totalSteps, winnerEntry, pinnedCells = null) {
    // Preserve the 3 currently visible cells at indices 0, 1, 2 for zero visual jump
    const curIdx = Math.round(reel.currentCellPos);
    const prevTop = reel.stripEntries[curIdx - 1] || randomEntryExcluding();
    const prevCenter = reel.stripEntries[curIdx] || randomEntryExcluding();
    const prevBottom = reel.stripEntries[curIdx + 1] || randomEntryExcluding();

    const targetCell = 1 + totalSteps;
    const entries = new Array(targetCell + 4);
    entries[0] = prevTop;
    entries[1] = prevCenter;
    entries[2] = prevBottom;

    for (let i = 3; i < targetCell; i++) {
      if (pinnedCells && pinnedCells.has(i)) {
        entries[i] = pinnedCells.get(i);
        continue;
      }
      // Avoid immediate duplicate neighbors so motion stays lively and slow-roll is dramatic
      const avoid = i === targetCell - 1 ? winnerEntry.text : entries[i - 1]?.text;
      entries[i] = randomEntryExcluding(avoid);
    }

    entries[targetCell] = winnerEntry;
    entries[targetCell + 1] =
      pinnedCells && pinnedCells.has(targetCell + 1)
        ? pinnedCells.get(targetCell + 1)
        : randomEntryExcluding(winnerEntry.text);
    entries[targetCell + 2] = randomEntryExcluding(entries[targetCell + 1].text);
    entries[targetCell + 3] = randomEntryExcluding(entries[targetCell + 2].text);

    reel.stripEntries = entries;
    reel.currentCellPos = 1;
    reel.targetCellPos = targetCell;
    reel.locked = false;
    reel.stopTriggered = false;
    reel.slowRollNotified = false;
    reel.lastTickCell = 1;

    renderReelStrip(reel);
  }

  function clearCabinetTwistClasses() {
    if (!cabinetEl) return;
    cabinetEl.classList.remove('is-nudge-charge', 'is-nudge-hit');
  }

  function setupTenseSpin(winnerEntry) {
    const pattern = pickFairIndex(3);
    const jitter = secureRandomFloat() * 0.36;

    if (pattern === 0) {
      // 1. Falso Quase-Jackpot + Tranco Final (Nudge) (~7.4s – 8.2s)
      const steps = [22, 36, 58];
      const targetCell2 = 1 + steps[2];
      const nudgeFromBelow = secureRandomFloat() < 0.58;
      const falseStopCell = nudgeFromBelow ? targetCell2 - 1 : targetCell2 + 1;
      const decoyEntry = randomEntryExcluding(winnerEntry.text);
      const pinned2 = new Map([[falseStopCell, decoyEntry]]);

      buildSpinStripForReel(reels[0], steps[0], winnerEntry);
      buildSpinStripForReel(reels[1], steps[1], winnerEntry);
      buildSpinStripForReel(reels[2], steps[2], winnerEntry, pinned2);

      const r0HitT = 1.46;
      const r0StopT = 1.64;
      const r1HitT = 2.82;
      const r1StopT = 3.0;
      const r2FastEndT = 3.16;
      const r2FalseHitT = 5.75 + jitter;
      const r2FalseSettleT = r2FalseHitT + 0.16;
      const pauseDur = 0.62 + secureRandomFloat() * 0.14;
      const nudgeStartT = r2FalseSettleT + pauseDur;
      const nudgeHitT = nudgeStartT + 0.28;
      const nudgeEndT = nudgeHitT + 0.2;

      return {
        pattern,
        nudgeFromBelow,
        falseStopCell,
        r0HitT,
        r0StopT,
        r1HitT,
        r1StopT,
        r2FastEndT,
        r2FalseHitT,
        r2FalseSettleT,
        nudgeMidPauseT: r2FalseSettleT + pauseDur * 0.46,
        nudgeStartT,
        nudgeHitT,
        nudgeEndT,
        flags: {
          falseStopFired: false,
          midPauseFired: false,
          nudgeStarted: false,
          nudgeHitFired: false,
        },
        lastHeartbeatSec: -10,
      };
    }

    if (pattern === 1) {
      // 2. Re-giro Surpresa da Máquina ("Travou... Re-giro!") (~8.2s – 9.0s)
      const decoy1 = randomEntryExcluding(winnerEntry.text);
      const decoy2 =
        items.length >= 3
          ? randomEntryExcludingSet([winnerEntry.text, decoy1.text])
          : winnerEntry;

      const fakeCell0 = 1 + 18;
      const finalSteps0 = 18 + 26;
      const fakeCell1 = 1 + 30;
      const finalSteps1 = 30 + 28;
      const finalSteps2 = 94;

      buildSpinStripForReel(reels[0], finalSteps0, winnerEntry, new Map([[fakeCell0, decoy1]]));
      buildSpinStripForReel(reels[1], finalSteps1, winnerEntry, new Map([[fakeCell1, decoy2]]));
      buildSpinStripForReel(reels[2], finalSteps2, winnerEntry);

      const r0FakeHitT = 1.3;
      const r0FakeStopT = 1.46;
      const r1FakeHitT = 2.34;
      const r1FakeStopT = 2.5;
      const pauseDur = 0.54 + secureRandomFloat() * 0.14;
      const respinStartT = r1FakeStopT + pauseDur;
      const r0FinalHitT = respinStartT + 1.36;
      const r0FinalStopT = r0FinalHitT + 0.18;
      const r1FinalHitT = respinStartT + 2.54;
      const r1FinalStopT = r1FinalHitT + 0.18;
      const r2SlowStartT = r1FinalStopT + 0.12;
      const r2FinalHitT = r2SlowStartT + 2.25 + jitter;
      const r2FinalStopT = r2FinalHitT + 0.18;

      return {
        pattern,
        fakeCell0,
        fakeCell1,
        r0FakeHitT,
        r0FakeStopT,
        r1FakeHitT,
        r1FakeStopT,
        respinStartT,
        r0FinalHitT,
        r0FinalStopT,
        r1FinalHitT,
        r1FinalStopT,
        r2SlowStartT,
        r2FinalHitT,
        r2FinalStopT,
        flags: {
          r0FakeLocked: false,
          r1FakeLocked: false,
          respinTriggered: false,
          r0FinalLocked: false,
          r1FinalLocked: false,
          r2SlowStarted: false,
          r2FinalLocked: false,
        },
        lastHeartbeatSec: -10,
      };
    }

    // 3. Acelera & Freia no Rolo 3 (Yo-Yo Suspense) (~8.0s – 8.9s)
    const steps = [22, 36, 84];
    const targetCell2 = 1 + steps[2];
    const teaseCell2 = targetCell2 - 32;
    const teaseDecoy = randomEntryExcluding(winnerEntry.text);

    buildSpinStripForReel(reels[0], steps[0], winnerEntry);
    buildSpinStripForReel(reels[1], steps[1], winnerEntry);
    buildSpinStripForReel(reels[2], steps[2], winnerEntry, new Map([[teaseCell2, teaseDecoy]]));

    const r0HitT = 1.4;
    const r0StopT = 1.58;
    const r1HitT = 2.68;
    const r1StopT = 2.86;
    const r2Fast1EndT = 3.0;
    const r2BrakeEndT = 4.72 + jitter * 0.45;
    const hoverDur = 0.34 + secureRandomFloat() * 0.14;
    const r2HoverEndT = r2BrakeEndT + hoverDur;
    const r2TurboEndT = r2HoverEndT + 0.96;
    const r2FinalHitT = r2TurboEndT + 2.2 + jitter * 0.6;
    const r2FinalStopT = r2FinalHitT + 0.18;

    return {
      pattern,
      teaseCell2,
      r0HitT,
      r0StopT,
      r1HitT,
      r1StopT,
      r2Fast1EndT,
      r2BrakeEndT,
      r2HoverEndT,
      r2TurboEndT,
      r2FinalHitT,
      r2FinalStopT,
      flags: {
        brakeStarted: false,
        hoverStarted: false,
        turboStarted: false,
        crawlStarted: false,
      },
      lastHeartbeatSec: -10,
    };
  }

  function evalSimpleLockCurve(elapsedSec, startT, hitT, stopT, startPos, targetPos, overshoot = 0.24) {
    if (elapsedSec <= startT) return { pos: startPos, hit: false, done: false };
    const travel = targetPos - startPos;
    if (elapsedSec <= hitT) {
      const u = Math.max(0, Math.min(1, (elapsedSec - startT) / Math.max(0.01, hitT - startT)));
      return { pos: startPos + (travel + overshoot) * easeOutCubic(u), hit: false, done: false };
    }
    if (elapsedSec < stopT) {
      const r = (elapsedSec - hitT) / Math.max(0.01, stopT - hitT);
      return { pos: targetPos + overshoot * (1 - easeInOutQuad(r)), hit: true, done: false };
    }
    return { pos: targetPos, hit: true, done: true };
  }

  function stepTenseSlotSpin(elapsedSec, ts) {
    const plan = activeTensePlan;
    let allDone = false;

    const triggerHeartbeat = (intervalSec, intensity) => {
      if (elapsedSec - plan.lastHeartbeatSec >= intervalSec) {
        plan.lastHeartbeatSec = elapsedSec;
        soundEngine?.playTenseHeartbeat?.(Math.min(1, Math.max(0.2, intensity)));
      }
    };

    if (plan.pattern === 0) {
      // --- Choreography 0: Falso Quase-Jackpot + Tranco Final (Nudge) ---
      const r0 = evalSimpleLockCurve(elapsedSec, 0, plan.r0HitT, plan.r0StopT, 1, reels[0].targetCellPos);
      const r1 = evalSimpleLockCurve(elapsedSec, 0, plan.r1HitT, plan.r1StopT, 1, reels[1].targetCellPos);

      reels[0].currentCellPos = r0.pos;
      reels[1].currentCellPos = r1.pos;
      applyReelTransform(reels[0]);
      applyReelTransform(reels[1]);

      if (r0.hit && !reels[0].stopTriggered) {
        reels[0].stopTriggered = true;
        reels[0].locked = true;
        soundEngine?.playSlotStop?.(0);
        setReelLamp(reels[0], 'locked', 'TRAVADO ✓');
        setCabinetState('spinning', 'ROLO 1 TRAVADO!');
      }
      if (r1.hit && !reels[1].stopTriggered) {
        reels[1].stopTriggered = true;
        reels[1].locked = true;
        soundEngine?.playSlotStop?.(1);
        setReelLamp(reels[1], 'locked', 'TRAVADO ✓');
        setCabinetState('tension', 'SÓ FALTA O ÚLTIMO ROLO!');
      }

      // Reel 3 trajectory: fast cruise -> dramatic slow-roll -> false stop 1 slot off -> pause -> NUDGE!
      const r2 = reels[2];
      const falseCell = plan.falseStopCell;
      const slowCells = 12;
      const fastCells = Math.max(10, falseCell - 1 - slowCells);
      const overshoot = 0.2;
      let pos2 = 1;
      let slowMode = false;

      if (elapsedSec <= plan.r2FastEndT) {
        const u = elapsedSec / plan.r2FastEndT;
        const curve = u < 0.14 ? (u * u) / 0.14 : u;
        pos2 = 1 + fastCells * Math.min(1, curve);
      } else if (elapsedSec <= plan.r2FalseHitT) {
        slowMode = true;
        if (!r2.slowRollNotified) {
          r2.slowRollNotified = true;
          setReelLamp(r2, 'slow', 'SLOW-ROLL…');
        }
        const u = (elapsedSec - plan.r2FastEndT) / (plan.r2FalseHitT - plan.r2FastEndT);
        pos2 = 1 + fastCells + (slowCells + overshoot) * easeOutQuart(u);
        triggerHeartbeat(0.46 - u * 0.14, 0.55 + u * 0.35);
      } else if (elapsedSec <= plan.r2FalseSettleT) {
        const r = (elapsedSec - plan.r2FalseHitT) / (plan.r2FalseSettleT - plan.r2FalseHitT);
        pos2 = falseCell + overshoot * (1 - easeInOutQuad(r));
        if (!plan.flags.falseStopFired) {
          plan.flags.falseStopFired = true;
          soundEngine?.playTenseFakeout?.();
          setCabinetState('fakeout', 'QUASE?! 😱');
          setReelLamp(r2, 'alert', '1 SLOT FORA!');
        }
      } else if (elapsedSec < plan.nudgeStartT) {
        pos2 = falseCell;
        if (elapsedSec >= plan.nudgeMidPauseT && !plan.flags.midPauseFired) {
          plan.flags.midPauseFired = true;
          setCabinetState('fakeout', 'ESPERA AÍ…');
          cabinetEl?.classList.add('is-nudge-charge');
          soundEngine?.playTenseHeartbeat?.(0.98);
        }
      } else if (elapsedSec <= plan.nudgeHitT) {
        if (!plan.flags.nudgeStarted) {
          plan.flags.nudgeStarted = true;
          cabinetEl?.classList.remove('is-nudge-charge');
          soundEngine?.playTenseRewind?.();
          setCabinetState('respin', 'TRANCO FINAL! ⚡');
          setReelLamp(r2, 'slow', 'EMPURRÃO!');
        }
        const u = (elapsedSec - plan.nudgeStartT) / (plan.nudgeHitT - plan.nudgeStartT);
        const dir = r2.targetCellPos > falseCell ? 1 : -1;
        const nudgeOvershoot = 0.22 * dir;
        pos2 = falseCell + (r2.targetCellPos - falseCell + nudgeOvershoot) * easeOutCubic(u);
      } else if (elapsedSec < plan.nudgeEndT) {
        if (!plan.flags.nudgeHitFired) {
          plan.flags.nudgeHitFired = true;
          r2.stopTriggered = true;
          r2.locked = true;
          soundEngine?.playSlotStop?.(2);
          cabinetEl?.classList.add('is-nudge-hit');
          setReelLamp(r2, 'locked', 'TRAVADO ✓');
        }
        const r = (elapsedSec - plan.nudgeHitT) / (plan.nudgeEndT - plan.nudgeHitT);
        const dir = r2.targetCellPos > falseCell ? 1 : -1;
        pos2 = r2.targetCellPos + 0.22 * dir * (1 - easeInOutQuad(r));
      } else {
        pos2 = r2.targetCellPos;
        allDone = true;
      }

      r2.currentCellPos = pos2;
      applyReelTransform(r2);

      // Tick audio synced to cell movement
      for (let r = 0; r < 3; r++) {
        const reel = reels[r];
        const intCell = Math.floor(reel.currentCellPos + 0.05);
        if (intCell !== reel.lastTickCell) {
          reel.lastTickCell = intCell;
          if (r === 2 && slowMode) {
            soundEngine?.playSlotTick?.();
          } else if (!reel.stopTriggered && ts - lastSpinTickMs >= 72) {
            lastSpinTickMs = ts;
            soundEngine?.playSlotTick?.();
          }
        }
      }
    } else if (plan.pattern === 1) {
      // --- Choreography 1: Re-giro Surpresa da Máquina ("Travou... Re-giro!") ---
      let pos0 = 1;
      let pos1 = 1;
      let pos2 = 1;
      let r2Slow = false;

      if (elapsedSec < plan.respinStartT) {
        const r0 = evalSimpleLockCurve(elapsedSec, 0, plan.r0FakeHitT, plan.r0FakeStopT, 1, plan.fakeCell0, 0.22);
        const r1 = evalSimpleLockCurve(elapsedSec, 0, plan.r1FakeHitT, plan.r1FakeStopT, 1, plan.fakeCell1, 0.22);
        pos0 = r0.pos;
        pos1 = r1.pos;

        if (r0.hit && !plan.flags.r0FakeLocked) {
          plan.flags.r0FakeLocked = true;
          soundEngine?.playSlotStop?.(0);
          setReelLamp(reels[0], 'locked', 'TRAVADO ✓');
          setCabinetState('spinning', 'ROLO 1 TRAVADO!');
        }
        if (r1.hit && !plan.flags.r1FakeLocked) {
          plan.flags.r1FakeLocked = true;
          soundEngine?.playSlotStop?.(1);
          soundEngine?.playTenseFakeout?.();
          setReelLamp(reels[0], 'alert', 'DESALINHADO!');
          setReelLamp(reels[1], 'alert', 'DESALINHADO!');
          setCabinetState('fakeout', 'OOPS! DESALINHOU…');
        }
      } else {
        if (!plan.flags.respinTriggered) {
          plan.flags.respinTriggered = true;
          soundEngine?.playTenseRewind?.();
          soundEngine?.playTenseRiser?.(2.4);
          animateLeverPull();
          setCabinetState('respin', 'RE-GIRO TENSO! ⚡');
          setReelLamp(reels[0], 'spinning', 'RE-GIRO…');
          setReelLamp(reels[1], 'spinning', 'RE-GIRO…');
        }

        const r0 = evalSimpleLockCurve(
          elapsedSec,
          plan.respinStartT,
          plan.r0FinalHitT,
          plan.r0FinalStopT,
          plan.fakeCell0,
          reels[0].targetCellPos,
          0.24
        );
        const r1 = evalSimpleLockCurve(
          elapsedSec,
          plan.respinStartT,
          plan.r1FinalHitT,
          plan.r1FinalStopT,
          plan.fakeCell1,
          reels[1].targetCellPos,
          0.24
        );
        pos0 = r0.pos;
        pos1 = r1.pos;

        if (r0.hit && !plan.flags.r0FinalLocked) {
          plan.flags.r0FinalLocked = true;
          reels[0].stopTriggered = true;
          reels[0].locked = true;
          soundEngine?.playSlotStop?.(0);
          setReelLamp(reels[0], 'locked', 'TRAVADO ✓');
          setCabinetState('respin', 'AGORA SIM! ROLO 1!');
        }
        if (r1.hit && !plan.flags.r1FinalLocked) {
          plan.flags.r1FinalLocked = true;
          reels[1].stopTriggered = true;
          reels[1].locked = true;
          soundEngine?.playSlotStop?.(1);
          setReelLamp(reels[1], 'locked', 'TRAVADO ✓');
          setCabinetState('tension', 'SÓ FALTA O ÚLTIMO ROLO!');
        }
      }

      // Reel 3 spins throughout, then dramatic slow-roll onto winner
      const r2 = reels[2];
      const slowCells = 12;
      const fastCells = Math.max(20, r2.targetCellPos - 1 - slowCells);
      const overshoot = 0.22;

      if (elapsedSec <= plan.r2SlowStartT) {
        const u = elapsedSec / plan.r2SlowStartT;
        const curve = u < 0.08 ? (u * u) / 0.08 : u;
        pos2 = 1 + fastCells * Math.min(1, curve);
      } else if (elapsedSec <= plan.r2FinalHitT) {
        r2Slow = true;
        if (!plan.flags.r2SlowStarted) {
          plan.flags.r2SlowStarted = true;
          setReelLamp(r2, 'slow', 'SLOW-ROLL…');
        }
        const u = (elapsedSec - plan.r2SlowStartT) / (plan.r2FinalHitT - plan.r2SlowStartT);
        pos2 = 1 + fastCells + (slowCells + overshoot) * easeOutQuart(u);
        triggerHeartbeat(0.46 - u * 0.16, 0.55 + u * 0.45);
      } else if (elapsedSec < plan.r2FinalStopT) {
        if (!plan.flags.r2FinalLocked) {
          plan.flags.r2FinalLocked = true;
          r2.stopTriggered = true;
          r2.locked = true;
          soundEngine?.playSlotStop?.(2);
          setReelLamp(r2, 'locked', 'TRAVADO ✓');
        }
        const r = (elapsedSec - plan.r2FinalHitT) / (plan.r2FinalStopT - plan.r2FinalHitT);
        pos2 = r2.targetCellPos + overshoot * (1 - easeInOutQuad(r));
      } else {
        pos2 = r2.targetCellPos;
        allDone = true;
      }

      reels[0].currentCellPos = pos0;
      reels[1].currentCellPos = pos1;
      reels[2].currentCellPos = pos2;
      applyReelTransform(reels[0]);
      applyReelTransform(reels[1]);
      applyReelTransform(reels[2]);

      for (let r = 0; r < 3; r++) {
        const reel = reels[r];
        const intCell = Math.floor(reel.currentCellPos + 0.05);
        if (intCell !== reel.lastTickCell) {
          reel.lastTickCell = intCell;
          if (r === 2 && r2Slow) {
            soundEngine?.playSlotTick?.();
          } else if (ts - lastSpinTickMs >= 72) {
            lastSpinTickMs = ts;
            soundEngine?.playSlotTick?.();
          }
        }
      }
    } else {
      // --- Choreography 2: Acelera & Freia no Rolo 3 (Yo-Yo Suspense) ---
      const r0 = evalSimpleLockCurve(elapsedSec, 0, plan.r0HitT, plan.r0StopT, 1, reels[0].targetCellPos);
      const r1 = evalSimpleLockCurve(elapsedSec, 0, plan.r1HitT, plan.r1StopT, 1, reels[1].targetCellPos);

      reels[0].currentCellPos = r0.pos;
      reels[1].currentCellPos = r1.pos;
      applyReelTransform(reels[0]);
      applyReelTransform(reels[1]);

      if (r0.hit && !reels[0].stopTriggered) {
        reels[0].stopTriggered = true;
        reels[0].locked = true;
        soundEngine?.playSlotStop?.(0);
        setReelLamp(reels[0], 'locked', 'TRAVADO ✓');
        setCabinetState('spinning', 'ROLO 1 TRAVADO!');
      }
      if (r1.hit && !reels[1].stopTriggered) {
        reels[1].stopTriggered = true;
        reels[1].locked = true;
        soundEngine?.playSlotStop?.(1);
        setReelLamp(reels[1], 'locked', 'TRAVADO ✓');
        setCabinetState('tension', 'SÓ FALTA O ÚLTIMO ROLO!');
      }

      const r2 = reels[2];
      const teaseCell = plan.teaseCell2;
      const brakeCells = 9;
      const fast1EndCell = teaseCell - brakeCells;
      const hoverCreep = 0.07;
      const crawlCells = 10;
      const turboEndCell = r2.targetCellPos - crawlCells;
      const overshoot = 0.22;

      let pos2 = 1;
      let cellByCellAudio = false;

      if (elapsedSec <= plan.r2Fast1EndT) {
        const u = elapsedSec / plan.r2Fast1EndT;
        const curve = u < 0.14 ? (u * u) / 0.14 : u;
        pos2 = 1 + (fast1EndCell - 1) * Math.min(1, curve);
      } else if (elapsedSec <= plan.r2BrakeEndT) {
        cellByCellAudio = true;
        if (!plan.flags.brakeStarted) {
          plan.flags.brakeStarted = true;
          setReelLamp(r2, 'slow', 'FREANDO…');
          setCabinetState('tension', 'QUASE PAROU…');
        }
        const u = (elapsedSec - plan.r2Fast1EndT) / (plan.r2BrakeEndT - plan.r2Fast1EndT);
        pos2 = fast1EndCell + brakeCells * easeOutQuart(u);
        triggerHeartbeat(0.45, 0.55 + u * 0.25);
      } else if (elapsedSec <= plan.r2HoverEndT) {
        if (!plan.flags.hoverStarted) {
          plan.flags.hoverStarted = true;
          setCabinetState('fakeout', 'ESPERA…');
          setReelLamp(r2, 'alert', 'QUASE LÁ!');
          soundEngine?.playTenseHeartbeat?.(0.85);
        }
        const u = (elapsedSec - plan.r2BrakeEndT) / (plan.r2HoverEndT - plan.r2BrakeEndT);
        pos2 = teaseCell + hoverCreep * easeInOutQuad(u);
      } else if (elapsedSec <= plan.r2TurboEndT) {
        if (!plan.flags.turboStarted) {
          plan.flags.turboStarted = true;
          soundEngine?.playTenseFakeout?.();
          soundEngine?.playTenseRiser?.(2.6);
          setCabinetState('respin', 'ACELEROU DE NOVO! ⚡');
          setReelLamp(r2, 'alert', 'TURBO!');
        }
        const u = (elapsedSec - plan.r2HoverEndT) / (plan.r2TurboEndT - plan.r2HoverEndT);
        const startPos = teaseCell + hoverCreep;
        pos2 = startPos + (turboEndCell - startPos) * easeInOutQuad(u);
      } else if (elapsedSec <= plan.r2FinalHitT) {
        cellByCellAudio = true;
        if (!plan.flags.crawlStarted) {
          plan.flags.crawlStarted = true;
          setCabinetState('tension', 'AGORA VAI! SEGURA…');
          setReelLamp(r2, 'slow', 'CÂMERA LENTA');
        }
        const u = (elapsedSec - plan.r2TurboEndT) / (plan.r2FinalHitT - plan.r2TurboEndT);
        pos2 = turboEndCell + (crawlCells + overshoot) * easeOutQuart(u);
        triggerHeartbeat(0.44 - u * 0.16, 0.65 + u * 0.35);
      } else if (elapsedSec < plan.r2FinalStopT) {
        if (!r2.stopTriggered) {
          r2.stopTriggered = true;
          r2.locked = true;
          soundEngine?.playSlotStop?.(2);
          setReelLamp(r2, 'locked', 'TRAVADO ✓');
        }
        const r = (elapsedSec - plan.r2FinalHitT) / (plan.r2FinalStopT - plan.r2FinalHitT);
        pos2 = r2.targetCellPos + overshoot * (1 - easeInOutQuad(r));
      } else {
        pos2 = r2.targetCellPos;
        allDone = true;
      }

      r2.currentCellPos = pos2;
      applyReelTransform(r2);

      for (let r = 0; r < 3; r++) {
        const reel = reels[r];
        const intCell = Math.floor(reel.currentCellPos + 0.05);
        if (intCell !== reel.lastTickCell) {
          reel.lastTickCell = intCell;
          if (r === 2 && cellByCellAudio) {
            soundEngine?.playSlotTick?.();
          } else if (!reel.stopTriggered && ts - lastSpinTickMs >= 72) {
            lastSpinTickMs = ts;
            soundEngine?.playSlotTick?.();
          }
        }
      }
    }

    if (allDone) {
      finishSpin();
    }
  }

  function animateLeverPull() {
    if (!leverBtnEl) return;
    leverBtnEl.classList.add('is-pulled');
    addTimer(() => {
      if (leverBtnEl) leverBtnEl.classList.remove('is-pulled');
    }, 340);
  }

  function computeReelPosition(reelIndex, elapsedSec, targetCell) {
    const travel = targetCell - 1;

    if (isSingleMode) {
      // Snappy 1.6s celebratory reveal for last remaining item
      const stopTimes = [0.75, 1.15, 1.55];
      const stopT = stopTimes[reelIndex];
      const hitT = stopT - 0.14;
      const overshoot = 0.2;

      if (elapsedSec <= hitT) {
        const u = Math.max(0, Math.min(1, elapsedSec / hitT));
        return { pos: 1 + (travel + overshoot) * easeOutCubic(u), hit: false, done: false };
      }
      if (elapsedSec < stopT) {
        const r = (elapsedSec - hitT) / (stopT - hitT);
        return {
          pos: targetCell + overshoot * (1 - easeInOutQuad(r)),
          hit: true,
          done: false,
        };
      }
      return { pos: targetCell, hit: true, done: true };
    }

    if (reelIndex === 0) {
      // Act 1: Reel 1 locks at ~1.60s with crisp elastic overshoot
      const hitT = 1.44;
      const stopT = 1.62;
      const overshoot = 0.24;
      if (elapsedSec <= hitT) {
        const u = elapsedSec / hitT;
        return { pos: 1 + (travel + overshoot) * easeOutCubic(u), hit: false, done: false };
      }
      if (elapsedSec < stopT) {
        const r = (elapsedSec - hitT) / (stopT - hitT);
        return {
          pos: targetCell + overshoot * (1 - easeInOutQuad(r)),
          hit: true,
          done: false,
        };
      }
      return { pos: targetCell, hit: true, done: true };
    }

    if (reelIndex === 1) {
      // Act 2: Reel 2 locks at ~2.80s with elastic overshoot + raises tension
      const hitT = 2.62;
      const stopT = 2.8;
      const overshoot = 0.24;
      if (elapsedSec <= hitT) {
        const u = elapsedSec / hitT;
        return { pos: 1 + (travel + overshoot) * easeOutCubic(u), hit: false, done: false };
      }
      if (elapsedSec < stopT) {
        const r = (elapsedSec - hitT) / (stopT - hitT);
        return {
          pos: targetCell + overshoot * (1 - easeInOutQuad(r)),
          hit: true,
          done: false,
        };
      }
      return { pos: targetCell, hit: true, done: true };
    }

    // Act 3: Reel 3 spins fast until ~2.92s, then dramatic ~1.8s slow-roll to ~4.80s!
    const fastEndT = 2.92;
    const hitT = 4.64;
    const stopT = 4.82;
    const slowCells = 11;
    const fastCells = Math.max(10, travel - slowCells);
    const overshoot = 0.22;

    if (elapsedSec <= fastEndT) {
      const u = elapsedSec / fastEndT;
      // Smooth slight ease-in at launch then sustained fast cruise
      const curve = u < 0.14 ? (u * u) / 0.14 : u;
      return { pos: 1 + fastCells * Math.min(1, curve), hit: false, done: false, slow: false };
    }

    if (elapsedSec <= hitT) {
      const u = (elapsedSec - fastEndT) / (hitT - fastEndT);
      const slowPos = (slowCells + overshoot) * easeOutQuart(u);
      return { pos: 1 + fastCells + slowPos, hit: false, done: false, slow: true };
    }

    if (elapsedSec < stopT) {
      const r = (elapsedSec - hitT) / (stopT - hitT);
      return {
        pos: targetCell + overshoot * (1 - easeInOutQuad(r)),
        hit: true,
        done: false,
        slow: false,
      };
    }

    return { pos: targetCell, hit: true, done: true, slow: false };
  }

  function updateBulbs(dt) {
    const state = cabinetEl?.dataset.state || 'idle';
    const speed =
      state === 'jackpot'
        ? 18
        : state === 'fakeout'
          ? 20
          : state === 'respin'
            ? 22
            : state === 'tension'
              ? 16
              : state === 'spinning'
                ? 9
                : 2.6;
    bulbAcc += dt * speed;
    const nextStep = Math.floor(bulbAcc);
    if (nextStep === bulbStep) return;
    bulbStep = nextStep;

    for (let i = 0; i < bulbEls.length; i++) {
      let lit = false;
      if (state === 'jackpot' || state === 'fakeout') {
        lit = (i + bulbStep) % 2 === 0;
      } else if (state === 'tension' || state === 'respin') {
        lit = (i + bulbStep) % 3 !== 0;
      } else if (state === 'spinning') {
        lit = (i + bulbStep) % 3 === 0;
      } else {
        lit = (i + bulbStep) % 2 === 0;
      }
      bulbEls[i].classList.toggle('is-lit', lit);
    }
  }

  function tickLoop(ts) {
    if (!mounted) return;
    if (!lastFrameTs) lastFrameTs = ts;
    const dt = Math.min(Math.max((ts - lastFrameTs) / 1000, 0.001), 0.04);
    lastFrameTs = ts;

    updateBulbs(dt);

    if (isSpinning) {
      const elapsedSec = (ts - spinStartTs) / 1000;

      if (activeTensePlan) {
        stepTenseSlotSpin(elapsedSec, ts);
      } else {
        let allDone = true;

        for (let r = 0; r < 3; r++) {
          const reel = reels[r];
          const { pos, hit, done, slow } = computeReelPosition(r, elapsedSec, reel.targetCellPos);
          reel.currentCellPos = pos;
          applyReelTransform(reel);

          // Slow-roll visual cue + per-cell mechanical tick on Reel 3
          if (r === 2 && slow && !reel.slowRollNotified) {
            reel.slowRollNotified = true;
            setReelLamp(reel, 'slow', 'SLOW-ROLL…');
          }

          const intCell = Math.floor(pos + 0.05);
          if (intCell !== reel.lastTickCell) {
            reel.lastTickCell = intCell;
            if (r === 2 && slow) {
              // Crisp 1-to-1 name tick during dramatic slow-roll
              soundEngine?.playSlotTick?.();
            } else if (!hit && ts - lastSpinTickMs >= 72) {
              lastSpinTickMs = ts;
              soundEngine?.playSlotTick?.();
            }
          }

          if (hit && !reel.stopTriggered) {
            reel.stopTriggered = true;
            reel.locked = true;
            soundEngine?.playSlotStop?.(r);
            setReelLamp(reel, 'locked', `TRAVADO ✓`);

            if (!isSingleMode) {
              if (r === 0) {
                setCabinetState('spinning', 'ROLO 1 TRAVADO!');
              } else if (r === 1) {
                setCabinetState('tension', 'SÓ FALTA O ÚLTIMO ROLO!');
              }
            }
          }

          if (!done) allDone = false;
        }

        if (allDone) {
          finishSpin();
        }
      }
    }

    rafId = requestAnimationFrame(tickLoop);
  }

  function finishSpin() {
    isSpinning = false;
    activeTensePlan = null;
    clearCabinetTwistClasses();
    isJackpotFlash = true;
    setCabinetState('jackpot', 'JACKPOT!');
    updateControlsUI();

    const winnerPayload = spinWinner;

    // Brief 450ms golden "JACKPOT!" flash across all 3 matching reels before modal
    addTimer(() => {
      if (!mounted) return;
      isJackpotFlash = false;
      onBusyChange?.(false);
      updateControlsUI();

      if (winnerPayload) {
        onWinner?.({
          item: winnerPayload.item,
          color: winnerPayload.color,
          gameId: 'slot',
          gameName: 'Caça-Níquel',
        });
      }

      addTimer(() => {
        if (!mounted || isSpinning || isJackpotFlash) return;
        if (pendingItems !== null) {
          const next = pendingItems;
          pendingItems = null;
          applyItems(next);
        } else {
          setCabinetState('idle', 'CAÇA-NÍQUEL IMEDIATO');
        }
      }, 280);
    }, 450);
  }

  function startSpin() {
    if (!mounted || isSpinning || isJackpotFlash) return;
    if (items.length === 0) return;

    const isTense = Boolean(store?.getTenseMode?.());

    soundEngine?.unlock?.();
    soundEngine?.playSpinStart?.();

    // Fair winner picked up front via crypto.getRandomValues (1/N exact in normal & tense modes)
    const winnerIndex = pickFairIndex(items.length);
    const winnerItem = items[winnerIndex];
    const winnerColor = getColor(winnerIndex);
    spinWinner = { item: winnerItem, color: winnerColor };

    isSingleMode = items.length === 1;
    isSpinning = true;
    activeTensePlan = null;
    clearCabinetTwistClasses();
    onBusyChange?.(true);
    animateLeverPull();
    updateControlsUI();

    measureReels();

    const winnerEntry = { text: winnerItem, color: winnerColor };

    if (isTense && !isSingleMode) {
      activeTensePlan = setupTenseSpin(winnerEntry);
      for (let r = 0; r < 3; r++) {
        setReelLamp(reels[r], 'spinning', 'GIRANDO…');
      }
      setCabinetState('spinning', 'SORTEIO TENSO EM AÇÃO…');
      spinStartTs = performance.now();
      lastSpinTickMs = 0;
      return;
    }

    const stepCounts = isSingleMode ? [8, 12, 16] : [22, 36, 52];

    for (let r = 0; r < 3; r++) {
      buildSpinStripForReel(reels[r], stepCounts[r], winnerEntry);
      setReelLamp(reels[r], 'spinning', 'GIRANDO…');
    }

    setCabinetState('spinning', isSingleMode ? 'REVELANDO ÚLTIMO ITEM…' : 'GIRANDO OS ROLOS…');
    spinStartTs = performance.now();
    lastSpinTickMs = 0;
  }

  function applyItems(nextList) {
    const cleaned = Array.isArray(nextList)
      ? nextList.filter((s) => String(s ?? '').trim().length > 0)
      : [];
    items = cleaned;
    updateControlsUI();
    measureReels();
    populateIdleReels();
  }

  function handleWindowResize() {
    measureReels();
  }

  function createBulbStrip() {
    const strip = document.createElement('div');
    strip.className = 'slot-bulb-strip';
    strip.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < BULBS_PER_STRIP; i++) {
      const bulb = document.createElement('span');
      bulb.className = 'slot-bulb';
      strip.appendChild(bulb);
      bulbEls.push(bulb);
    }
    return strip;
  }

  function buildDOM() {
    container.innerHTML = '';
    bulbEls = [];

    rootEl = document.createElement('div');
    rootEl.className = 'slot-stage';

    machineRowEl = document.createElement('div');
    machineRowEl.className = 'slot-machine-row';

    // Cabinet
    cabinetEl = document.createElement('div');
    cabinetEl.className = 'slot-cabinet';
    cabinetEl.dataset.state = 'idle';

    // Top Marquee
    const marqueeEl = document.createElement('div');
    marqueeEl.className = 'slot-marquee';

    const dLeft = document.createElement('span');
    dLeft.className = 'slot-marquee-diamond';
    dLeft.setAttribute('aria-hidden', 'true');

    marqueeTitleEl = document.createElement('h2');
    marqueeTitleEl.className = 'slot-marquee-title';
    marqueeTitleEl.textContent = 'CAÇA-NÍQUEL IMEDIATO';

    const dRight = document.createElement('span');
    dRight.className = 'slot-marquee-diamond';
    dRight.setAttribute('aria-hidden', 'true');

    marqueeEl.append(dLeft, marqueeTitleEl, dRight);

    // Top chasing bulbs
    const topBulbs = createBulbStrip();

    // Recessed Navy Housing with 3 Reels + Gold Payline
    const housingEl = document.createElement('div');
    housingEl.className = 'slot-housing';

    const jackpotBannerEl = document.createElement('div');
    jackpotBannerEl.className = 'slot-jackpot-banner';
    jackpotBannerEl.textContent = 'JACKPOT!';
    jackpotBannerEl.setAttribute('aria-hidden', 'true');

    const reelsGridEl = document.createElement('div');
    reelsGridEl.className = 'slot-reels-grid';

    for (let r = 0; r < 3; r++) {
      const winEl = document.createElement('div');
      winEl.className = 'slot-reel-window';
      winEl.dataset.locked = 'false';

      const stripEl = document.createElement('div');
      stripEl.className = 'slot-reel-strip';

      winEl.appendChild(stripEl);
      reelsGridEl.appendChild(winEl);

      reels[r].windowEl = winEl;
      reels[r].stripEl = stripEl;
    }

    // Center Gold Payline Bracket + Side Triangles
    const paylineEl = document.createElement('div');
    paylineEl.className = 'slot-payline-bracket';
    paylineEl.setAttribute('aria-hidden', 'true');

    const triLeft = document.createElement('span');
    triLeft.className = 'slot-payline-tri slot-payline-tri--left';

    const triRight = document.createElement('span');
    triRight.className = 'slot-payline-tri slot-payline-tri--right';

    paylineEl.append(triLeft, triRight);
    reelsGridEl.appendChild(paylineEl);

    housingEl.append(jackpotBannerEl, reelsGridEl);

    // Reel Lock Status Row
    const statusRowEl = document.createElement('div');
    statusRowEl.className = 'slot-reel-status-row';

    for (let r = 0; r < 3; r++) {
      const lampEl = document.createElement('div');
      lampEl.className = 'slot-reel-lamp';
      lampEl.dataset.lamp = 'idle';

      const dotEl = document.createElement('span');
      dotEl.className = 'slot-reel-lamp-dot';

      const textEl = document.createElement('span');
      textEl.textContent = `ROLO ${r + 1}`;

      lampEl.append(dotEl, textEl);
      statusRowEl.appendChild(lampEl);

      reels[r].lampEl = lampEl;
      reels[r].lampTextEl = textEl;
    }

    // Bottom chasing bulbs
    const bottomBulbs = createBulbStrip();

    cabinetEl.append(marqueeEl, topBulbs, housingEl, statusRowEl, bottomBulbs);

    // Interactive Right-Side Mechanical Lever
    leverBtnEl = document.createElement('button');
    leverBtnEl.type = 'button';
    leverBtnEl.className = 'slot-lever-btn';
    leverBtnEl.setAttribute('aria-label', 'Puxar alavanca do caça-níquel');

    const leverMount = document.createElement('span');
    leverMount.className = 'slot-lever-mount';

    const leverArm = document.createElement('span');
    leverArm.className = 'slot-lever-arm';

    const leverKnob = document.createElement('span');
    leverKnob.className = 'slot-lever-knob';

    leverArm.appendChild(leverKnob);
    leverBtnEl.append(leverMount, leverArm);
    leverBtnEl.addEventListener('click', startSpin);

    machineRowEl.append(cabinetEl, leverBtnEl);

    // Empty State
    emptyEl = document.createElement('div');
    emptyEl.className = 'slot-empty';
    emptyEl.hidden = true;
    emptyEl.innerHTML = `
      <div class="slot-empty-icon" aria-hidden="true">777</div>
      <h2 class="slot-empty-title">Nenhum participante ativo</h2>
      <p class="slot-empty-desc">
        Adicione nomes ou itens no painel lateral, ou carregue um preset pronto para puxar a alavanca do Caça-Níquel.
      </p>
    `;

    // Bottom CTA Controls
    const controlsEl = document.createElement('div');
    controlsEl.className = 'slot-controls';

    ctaBtnEl = document.createElement('button');
    ctaBtnEl.type = 'button';
    ctaBtnEl.className = 'slot-cta-btn';

    ctaTextEl = document.createElement('span');
    ctaTextEl.textContent = 'Puxar Alavanca';

    const kbdEl = document.createElement('kbd');
    kbdEl.className = 'slot-cta-kbd';
    kbdEl.textContent = 'Espaço';

    ctaBtnEl.append(ctaTextEl, kbdEl);
    ctaBtnEl.addEventListener('click', startSpin);

    countPillEl = document.createElement('div');
    countPillEl.className = 'slot-count-pill';

    controlsEl.append(ctaBtnEl, countPillEl);

    rootEl.append(machineRowEl, emptyEl, controlsEl);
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
          measureReels();
        });
        resizeObserver.observe(cabinetEl);
      }
      window.addEventListener('resize', handleWindowResize);

      addTimer(() => measureReels(), 40);
      lastFrameTs = 0;
      rafId = requestAnimationFrame(tickLoop);
    },

    unmount() {
      if (!mounted) return;
      mounted = false;

      if (isSpinning || isJackpotFlash) {
        isSpinning = false;
        isJackpotFlash = false;
        activeTensePlan = null;
        clearCabinetTwistClasses();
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

      if (leverBtnEl) leverBtnEl.removeEventListener('click', startSpin);
      if (ctaBtnEl) ctaBtnEl.removeEventListener('click', startSpin);

      if (container) container.innerHTML = '';
      rootEl = null;
      machineRowEl = null;
      cabinetEl = null;
      marqueeTitleEl = null;
      leverBtnEl = null;
      ctaBtnEl = null;
      bulbEls = [];
    },

    triggerAction() {
      startSpin();
    },

    onItemsChange(nextItems) {
      if (!mounted) return;
      if (isSpinning || isJackpotFlash) {
        pendingItems = Array.isArray(nextItems) ? [...nextItems] : readStoreItems();
        return;
      }
      applyItems(Array.isArray(nextItems) ? nextItems : readStoreItems());
    },

    resize() {
      if (!mounted) return;
      measureReels();
    },
  };
}
