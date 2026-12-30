import './race.css';

const FALLBACK_PALETTE = [
  '#03AB80',
  '#FFC629',
  '#1B8C8B',
  '#FF7A45',
  '#59CCA7',
  '#38BDF8',
  '#2F9A78',
  '#F59E0B',
];

const MAX_LANES = 10;
const COUNTDOWN_TOTAL_MS = 1200;
const RACE_DURATION_SEC = 5.3;
const SOLO_RACE_DURATION_SEC = 2.4;
const FINISH_HOLD_MS = 760;

function pickFairIndex(length) {
  if (!Number.isFinite(length) || length <= 0) return -1;
  if (length === 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const maxUint32 = 0x100000000;
    const limit = maxUint32 - (maxUint32 % length);
    const buf = new Uint32Array(1);
    let value;
    do {
      crypto.getRandomValues(buf);
      value = buf[0];
    } while (value >= limit);
    return value % length;
  }
  return Math.floor(Math.random() * length);
}

function fairFloat() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

function shuffleArrayInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = pickFairIndex(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function getContrastText(hex) {
  if (typeof hex !== 'string') return '#FFFFFF';
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return luminance > 0.34 ? '#001F40' : '#FFFFFF';
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateCanvasText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return text.slice(0, Math.max(1, lo)) + ellipsis;
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function bellCurve(u, center, width) {
  const z = (u - center) / width;
  return Math.exp(-0.5 * z * z);
}

function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const TENSE_RACE_SCRIPTS = ['comeback', 'photofinish', 'chaos'];

export function createRaceGame({ container, store, soundEngine, onWinner, onBusyChange }) {
  let mounted = false;
  let phase = 'idle'; // 'idle' | 'countdown' | 'racing' | 'finished'
  let isBusy = false;

  let activeItems = [];
  let racers = [];
  let particles = [];
  let smokeParticles = [];
  let finishSparks = [];

  let rafId = 0;
  let timers = new Set();
  let resizeObserver = null;

  let canvas = null;
  let ctx = null;
  let trackWrap = null;
  let stageEl = null;
  let statusLabelEl = null;
  let leaderPillEl = null;
  let leaderSwatchEl = null;
  let leaderTagEl = null;
  let leaderNameEl = null;
  let tenseCalloutEl = null;
  let heatBadgeEl = null;
  let countBadgeEl = null;
  let countdownOverlayEl = null;
  let countdownValueEl = null;
  let lightEls = [];
  let emptyEl = null;
  let startBtnEl = null;
  let rerollHeatBtnEl = null;

  let viewWidth = 960;
  let viewHeight = 460;
  let dpr = 1;

  let raceStartPerf = 0;
  let lastFramePerf = 0;
  let currentRaceDuration = RACE_DURATION_SEC;
  let lastBoostSoundPerf = 0;
  let boostSoundCount = 0;
  let winnerSprintBoostPlayed = false;
  let pendingItems = null;
  let lastFinishPerf = 0;
  let prevItemsLength = 0;
  let tenseState = null;

  function safeTimeout(fn, delayMs) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (mounted) fn();
    }, delayMs);
    timers.add(id);
    return id;
  }

  function clearAllTimers() {
    for (const id of timers) {
      window.clearTimeout(id);
    }
    timers.clear();
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function setBusy(next) {
    if (isBusy !== next) {
      isBusy = next;
      if (typeof onBusyChange === 'function') {
        onBusyChange(next);
      }
    }
    syncControlStates();
  }

  function readItems() {
    const list = store && typeof store.getItems === 'function' ? store.getItems() : [];
    return Array.isArray(list) ? list.filter((s) => typeof s === 'string' && s.trim().length > 0) : [];
  }

  function getItemColor(index) {
    if (store && typeof store.getItemColor === 'function') {
      const c = store.getItemColor(index);
      if (c) return c;
    }
    return FALLBACK_PALETTE[((index % FALLBACK_PALETTE.length) + FALLBACK_PALETTE.length) % FALLBACK_PALETTE.length];
  }

  function buildPreviewRacers(items) {
    if (items.length === 0) return [];
    let indices = [];
    if (items.length <= MAX_LANES) {
      indices = items.map((_, i) => i);
    } else {
      const all = items.map((_, i) => i);
      shuffleArrayInPlace(all);
      indices = all.slice(0, MAX_LANES);
    }
    return indices.map((sourceIndex, laneIdx) => ({
      lane: laneIdx,
      sourceIndex,
      name: items[sourceIndex],
      color: getItemColor(sourceIndex),
      progress: 0,
      prevProgress: 0,
      velocity: 0,
      isWinner: false,
      isBoosting: false,
      isSuperTurbo: false,
      isSputtering: false,
      boostIntensity: 0,
      rank: laneIdx + 1,
      profile: null,
    }));
  }

  function buildFairRaceLineup(items) {
    const total = items.length;
    const winnerSourceIndex = pickFairIndex(total);

    let chosenIndices = [];
    if (total <= MAX_LANES) {
      chosenIndices = items.map((_, i) => i);
    } else {
      const others = [];
      for (let i = 0; i < total; i += 1) {
        if (i !== winnerSourceIndex) others.push(i);
      }
      shuffleArrayInPlace(others);
      chosenIndices = [winnerSourceIndex, ...others.slice(0, MAX_LANES - 1)];
      shuffleArrayInPlace(chosenIndices);
    }

    const racerCount = chosenIndices.length;

    // Choose 2-3 dramatic mid-race pacers among non-winners for authentic lead changes
    const nonWinnerSlots = [];
    chosenIndices.forEach((srcIdx, laneIdx) => {
      if (srcIdx !== winnerSourceIndex) nonWinnerSlots.push(laneIdx);
    });
    shuffleArrayInPlace(nonWinnerSlots);

    const earlyLeaderLane = nonWinnerSlots[0] ?? -1;
    const midLeaderLane = nonWinnerSlots[1] ?? -1;
    const photoRivalLane = nonWinnerSlots[2] ?? nonWinnerSlots[0] ?? -1;

    return chosenIndices.map((sourceIndex, laneIdx) => {
      const isWinner = sourceIndex === winnerSourceIndex;
      let finishTarget = 1.0;

      if (!isWinner) {
        if (laneIdx === photoRivalLane) {
          finishTarget = 0.955 + fairFloat() * 0.025; // tight photo-finish rival!
        } else if (laneIdx === earlyLeaderLane || laneIdx === midLeaderLane) {
          finishTarget = 0.89 + fairFloat() * 0.06;
        } else {
          finishTarget = 0.77 + fairFloat() * 0.16;
        }
      }

      // Build smooth surge waves for first 75%
      const surges = [];
      if (isWinner) {
        // Competitive in the pack, maybe leads briefly around 35-50%, then trails slightly at 68% before explosive sprint!
        surges.push({
          center: 0.28 + fairFloat() * 0.16,
          width: 0.11 + fairFloat() * 0.04,
          amp: 0.03 + fairFloat() * 0.035,
        });
        surges.push({
          center: 0.64 + fairFloat() * 0.06,
          width: 0.09,
          amp: -0.025 - fairFloat() * 0.02,
        });
      } else if (laneIdx === earlyLeaderLane) {
        surges.push({ center: 0.24 + fairFloat() * 0.08, width: 0.12, amp: 0.085 + fairFloat() * 0.03 });
        surges.push({ center: 0.58 + fairFloat() * 0.08, width: 0.11, amp: -0.02 });
      } else if (laneIdx === midLeaderLane) {
        surges.push({ center: 0.52 + fairFloat() * 0.12, width: 0.12, amp: 0.085 + fairFloat() * 0.035 });
        surges.push({ center: 0.2 + fairFloat() * 0.08, width: 0.1, amp: 0.02 });
      } else {
        surges.push({
          center: 0.22 + fairFloat() * 0.25,
          width: 0.1 + fairFloat() * 0.05,
          amp: (fairFloat() - 0.35) * 0.07,
        });
        surges.push({
          center: 0.52 + fairFloat() * 0.22,
          width: 0.1 + fairFloat() * 0.05,
          amp: (fairFloat() - 0.35) * 0.075,
        });
      }

      // Add a crisp visual burst window for non-winners too
      const burstWindowStart = 0.18 + fairFloat() * 0.45;

      return {
        lane: laneIdx,
        sourceIndex,
        name: items[sourceIndex],
        color: getItemColor(sourceIndex),
        progress: 0,
        prevProgress: 0,
        velocity: 0,
        isWinner,
        isBoosting: false,
        isSuperTurbo: false,
        isSputtering: false,
        boostIntensity: 0,
        rank: laneIdx + 1,
        profile: {
          mode: 'normal',
          finishTarget,
          surges,
          wobblePhase: fairFloat() * Math.PI * 2,
          wobbleFreq: 7 + fairFloat() * 5,
          burstStart: burstWindowStart,
          burstEnd: burstWindowStart + 0.11,
          racerCount,
        },
      };
    });
  }

  function buildTenseRaceLineup(items, script) {
    const total = items.length;
    const winnerSourceIndex = pickFairIndex(total);

    let chosenIndices = [];
    if (total <= MAX_LANES) {
      chosenIndices = items.map((_, i) => i);
    } else {
      const others = [];
      for (let i = 0; i < total; i += 1) {
        if (i !== winnerSourceIndex) others.push(i);
      }
      shuffleArrayInPlace(others);
      chosenIndices = [winnerSourceIndex, ...others.slice(0, MAX_LANES - 1)];
      shuffleArrayInPlace(chosenIndices);
    }

    const racerCount = chosenIndices.length;
    const winnerLane = chosenIndices.indexOf(winnerSourceIndex);
    const nonWinnerSlots = [];
    chosenIndices.forEach((srcIdx, laneIdx) => {
      if (srcIdx !== winnerSourceIndex) nonWinnerSlots.push(laneIdx);
    });
    shuffleArrayInPlace(nonWinnerSlots);

    if (script === 'comeback') {
      const decoyLane = nonWinnerSlots[0];
      // Place 2-4 runners ahead of winner during mid-race so winner lurks in 3rd-6th when >= 4 racers
      const midPacerCount = Math.min(nonWinnerSlots.length - 1, Math.max(1, Math.min(4, racerCount - 2)));
      const midPacerSet = new Set(nonWinnerSlots.slice(1, 1 + midPacerCount));

      return chosenIndices.map((sourceIndex, laneIdx) => {
        const isWinner = sourceIndex === winnerSourceIndex;
        const isDecoy = laneIdx === decoyLane;
        const isMidPacer = midPacerSet.has(laneIdx);

        let finishTarget = 1.0;
        let midTarget65 = 0.56;
        if (isDecoy) {
          finishTarget = 0.952 + fairFloat() * 0.015;
          midTarget65 = 0.86 + fairFloat() * 0.012;
        } else if (isWinner) {
          finishTarget = 1.0;
          midTarget65 = 0.55 + fairFloat() * 0.03;
        } else if (isMidPacer) {
          finishTarget = 0.84 + fairFloat() * 0.075;
          midTarget65 = 0.63 + fairFloat() * 0.095;
        } else {
          finishTarget = 0.76 + fairFloat() * 0.11;
          midTarget65 = 0.45 + fairFloat() * 0.13;
        }

        return {
          lane: laneIdx,
          sourceIndex,
          name: items[sourceIndex],
          color: getItemColor(sourceIndex),
          progress: 0,
          prevProgress: 0,
          velocity: 0,
          isWinner,
          isBoosting: false,
          isSuperTurbo: false,
          isSputtering: false,
          boostIntensity: 0,
          rank: laneIdx + 1,
          profile: {
            mode: 'tense',
            script: 'comeback',
            role: isWinner ? 'winner' : isDecoy ? 'decoy' : isMidPacer ? 'pacer' : 'pack',
            finishTarget,
            midTarget65,
            wobblePhase: fairFloat() * Math.PI * 2,
            wobbleFreq: 6 + fairFloat() * 4,
            racerCount,
          },
        };
      });
    }

    if (script === 'photofinish') {
      const rival1 = nonWinnerSlots[0];
      const rival2 = nonWinnerSlots[1] ?? -1;
      const hasThirdFinalist = rival2 !== -1;

      return chosenIndices.map((sourceIndex, laneIdx) => {
        const isWinner = sourceIndex === winnerSourceIndex;
        const role = isWinner
          ? 'winner'
          : laneIdx === rival1
            ? 'rival1'
            : laneIdx === rival2
              ? 'rival2'
              : 'pack';

        const packMid56 = 0.64 + fairFloat() * 0.13;
        const packFinish = Math.min(0.92, packMid56 + 0.1 + fairFloat() * 0.06);

        return {
          lane: laneIdx,
          sourceIndex,
          name: items[sourceIndex],
          color: getItemColor(sourceIndex),
          progress: 0,
          prevProgress: 0,
          velocity: 0,
          isWinner,
          isBoosting: false,
          isSuperTurbo: false,
          isSputtering: false,
          boostIntensity: 0,
          rank: laneIdx + 1,
          profile: {
            mode: 'tense',
            script: 'photofinish',
            role,
            hasThirdFinalist,
            packMid56,
            packFinish,
            midSurgeCenter: 0.22 + fairFloat() * 0.24,
            midSurgeAmp: role === 'pack' ? (fairFloat() - 0.5) * 0.05 : 0.025 + fairFloat() * 0.02,
            wobblePhase: fairFloat() * Math.PI * 2,
            racerCount,
          },
        };
      });
    }

    // Script 2: 'chaos' — Montanha-Russa de Turbos e Freios (4-6 lead changes!)
    const tNodes = [0, 0.2, 0.36, 0.52, 0.68, 0.84, 1.0];
    const baseLeaderMarks = [0, 0.25, 0.42, 0.58, 0.74, 0.865, 1.0];

    // Pick 5 wave leaders with no consecutive duplicates; ensure node 5 leader is NOT winner so final sprint flips lead!
    const waveLeaders = [];
    for (let k = 1; k <= 5; k += 1) {
      if (racerCount === 2) {
        waveLeaders.push(k % 2 === 1 ? nonWinnerSlots[0] : winnerLane);
        continue;
      }
      const prev = waveLeaders[k - 2] ?? -1;
      const candidates = [];
      for (let lane = 0; lane < racerCount; lane += 1) {
        if (lane === prev) continue;
        if (k === 5 && lane === winnerLane) continue;
        candidates.push(lane);
      }
      const chosen = candidates.length > 0 ? candidates[pickFairIndex(candidates.length)] : (prev + 1) % racerCount;
      waveLeaders.push(chosen);
    }

    const keyTable = Array.from({ length: racerCount }, () => [0]);
    const stallIntervals = Array.from({ length: racerCount }, () => new Set());
    const surgeIntervals = Array.from({ length: racerCount }, () => new Set());

    for (let k = 1; k <= 5; k += 1) {
      const leaderLane = waveLeaders[k - 1];
      const prevLeaderLane = k >= 2 ? waveLeaders[k - 2] : -1;
      const leaderMark = baseLeaderMarks[k] + (fairFloat() - 0.5) * 0.014;

      for (let lane = 0; lane < racerCount; lane += 1) {
        const prevVal = keyTable[lane][k - 1];
        let nextVal;
        if (lane === leaderLane) {
          nextVal = Math.max(prevVal + 0.14, leaderMark);
          surgeIntervals[lane].add(k - 1);
        } else if (lane === prevLeaderLane) {
          // Dramatic brake/stall after leading!
          nextVal = Math.min(leaderMark - 0.032, prevVal + 0.022 + fairFloat() * 0.018);
          nextVal = Math.max(prevVal + 0.012, nextVal);
          stallIntervals[lane].add(k - 1);
        } else {
          const minAdvance = prevVal + 0.055;
          const maxAdvance = leaderMark - 0.025;
          if (maxAdvance <= minAdvance) {
            nextVal = prevVal + 0.03;
          } else {
            nextVal = minAdvance + fairFloat() * (maxAdvance - minAdvance);
          }
          if (nextVal - prevVal > 0.165) {
            surgeIntervals[lane].add(k - 1);
          }
        }
        keyTable[lane].push(Math.min(0.9, nextVal));
      }
    }

    // Final node (u = 1.0): winner crosses 1.000, runner-up tight behind
    const runnerUpLane = waveLeaders[4] !== winnerLane ? waveLeaders[4] : nonWinnerSlots[0];
    for (let lane = 0; lane < racerCount; lane += 1) {
      const prevVal = keyTable[lane][5];
      if (lane === winnerLane) {
        keyTable[lane].push(1.0);
        surgeIntervals[lane].add(5);
      } else if (lane === runnerUpLane) {
        keyTable[lane].push(Math.max(prevVal + 0.035, 0.955 + fairFloat() * 0.022));
      } else {
        const finish = Math.max(prevVal + 0.03, 0.85 + fairFloat() * 0.09);
        keyTable[lane].push(Math.min(0.945, finish));
      }
    }

    return chosenIndices.map((sourceIndex, laneIdx) => {
      const isWinner = sourceIndex === winnerSourceIndex;
      return {
        lane: laneIdx,
        sourceIndex,
        name: items[sourceIndex],
        color: getItemColor(sourceIndex),
        progress: 0,
        prevProgress: 0,
        velocity: 0,
        isWinner,
        isBoosting: false,
        isSuperTurbo: false,
        isSputtering: false,
        boostIntensity: 0,
        rank: laneIdx + 1,
        profile: {
          mode: 'tense',
          script: 'chaos',
          tNodes,
          keyValues: keyTable[laneIdx],
          stallIntervals: stallIntervals[laneIdx],
          surgeIntervals: surgeIntervals[laneIdx],
          racerCount,
        },
      };
    });
  }

  function evaluateTenseRacerProgress(racer, u) {
    if (u <= 0) return 0;
    const p = racer.profile;
    if (!p) return 0;

    if (p.script === 'comeback') {
      if (p.role === 'decoy') {
        if (u <= 0.65) {
          const s = smoothstep(0, 0.65, u);
          return p.midTarget65 * Math.pow(s, 0.78);
        }
        // Sputtering almost to a halt near 86% -> creeps slowly to finishTarget
        const rem = p.finishTarget - p.midTarget65;
        const sputterCrawl = 0.56 * smoothstep(0.65, 0.84, u) + 0.44 * smoothstep(0.86, 1.0, u);
        return Math.min(p.finishTarget, p.midTarget65 + rem * sputterCrawl);
      }

      if (p.role === 'winner') {
        if (u <= 0.68) {
          const base = u / 0.68;
          const ease = 0.72 * base + 0.28 * smoothstep(0, 0.68, u);
          return p.midTarget65 * ease;
        }
        // Blazing TURBO FINAL! Rockets past decoy right around 93-94%
        const turboT = smoothstep(0.68, 1.0, u);
        return Math.min(1.0, p.midTarget65 + (1.0 - p.midTarget65) * Math.pow(turboT, 0.92));
      }

      // Pack & mid-pacers
      if (u <= 0.66) {
        const base = u / 0.66;
        const ease = 0.68 * base + 0.32 * smoothstep(0, 0.66, u);
        return p.midTarget65 * ease;
      }
      const tailT = smoothstep(0.66, 1.0, u);
      return Math.min(p.finishTarget, p.midTarget65 + (p.finishTarget - p.midTarget65) * tailT);
    }

    if (p.script === 'photofinish') {
      const slowStart = 0.56;
      if (p.role === 'pack') {
        if (u <= slowStart) {
          const t = u / slowStart;
          const val = p.packMid56 * (0.75 * t + 0.25 * smoothstep(0, 1, t));
          return Math.min(p.packMid56, val);
        }
        const s = (u - slowStart) / (1 - slowStart);
        return Math.min(p.packFinish, p.packMid56 + (p.packFinish - p.packMid56) * smoothstep(0, 1, s));
      }

      const startAtSlow = p.role === 'rival1' ? 0.85 : p.role === 'winner' ? 0.849 : 0.848;
      if (u <= slowStart) {
        const t = u / slowStart;
        const base = startAtSlow * (0.74 * t + 0.26 * smoothstep(0, 1, t));
        const surge = p.midSurgeAmp * bellCurve(t, p.midSurgeCenter / slowStart, 0.22) * (1 - t);
        return Math.max(0, Math.min(startAtSlow, base + surge));
      }

      // Dramatic slow-motion dead heat over final 15% with 2-3 monotonic lead trades!
      const s = Math.max(0, Math.min(1, (u - slowStart) / (1 - slowStart)));
      if (p.hasThirdFinalist) {
        if (p.role === 'rival1') {
          return (
            0.85 +
            0.046 * smoothstep(0, 0.28, s) +
            0.03 * smoothstep(0.32, 0.64, s) +
            0.043 * smoothstep(0.62, 0.84, s) +
            0.017 * smoothstep(0.85, 1.0, s)
          );
        }
        if (p.role === 'rival2') {
          return (
            0.848 +
            0.024 * smoothstep(0, 0.24, s) +
            0.064 * smoothstep(0.25, 0.55, s) +
            0.028 * smoothstep(0.58, 0.84, s) +
            0.017 * smoothstep(0.85, 1.0, s)
          );
        }
        // winner
        return Math.min(
          1.0,
          0.849 +
            0.033 * smoothstep(0, 0.27, s) +
            0.048 * smoothstep(0.3, 0.6, s) +
            0.032 * smoothstep(0.64, 0.82, s) +
            0.038 * smoothstep(0.82, 1.0, s)
        );
      }

      // 2-runner photo-finish dead heat
      if (p.role === 'rival1') {
        return (
          0.85 +
          0.045 * smoothstep(0, 0.28, s) +
          0.028 * smoothstep(0.32, 0.58, s) +
          0.046 * smoothstep(0.58, 0.82, s) +
          0.018 * smoothstep(0.84, 1.0, s)
        );
      }
      return Math.min(
        1.0,
        0.849 +
          0.031 * smoothstep(0, 0.28, s) +
          0.056 * smoothstep(0.29, 0.56, s) +
          0.026 * smoothstep(0.6, 0.81, s) +
          0.038 * smoothstep(0.81, 1.0, s)
      );
    }

    // Script 'chaos': piecewise smoothstep across randomized wave nodes
    const { tNodes, keyValues } = p;
    for (let i = 0; i < tNodes.length - 1; i += 1) {
      if (u <= tNodes[i + 1] || i === tNodes.length - 2) {
        const segT = smoothstep(tNodes[i], tNodes[i + 1], u);
        return keyValues[i] + (keyValues[i + 1] - keyValues[i]) * segT;
      }
    }
    return keyValues[keyValues.length - 1];
  }

  function evaluateRacerTargetProgress(racer, u) {
    if (u <= 0) return 0;
    const p = racer.profile;
    if (!p) return 0;

    if (p.mode === 'tense') {
      return evaluateTenseRacerProgress(racer, u);
    }

    // Gentle launch curve in the first 7% of time
    const baseU = u < 0.07 ? 0.07 * easeInOutQuad(u / 0.07) : u;

    if (racer.isWinner) {
      if (p.racerCount === 1) {
        return Math.min(1, easeOutCubic(Math.min(1, u * 1.02)));
      }
      // First 72%: stay tight with the leaders (~0.70 at u=0.72)
      let val = baseU * 0.945;
      for (const s of p.surges) {
        val += s.amp * bellCurve(u, s.center, s.width);
      }
      val += Math.sin(u * p.wobbleFreq + p.wobblePhase) * 0.008 * (1 - u);

      // Last 28%: dramatic photo-finish turbo sprint to 1.000!
      if (u > 0.72) {
        const sprintT = Math.min(1, (u - 0.72) / 0.28);
        const sprintBoost = (sprintT * sprintT * (3 - 2 * sprintT)) * 0.068;
        val += sprintBoost;
        // Blend cleanly onto exact 1.0 at u = 1.0
        if (sprintT > 0.5) {
          const lockT = (sprintT - 0.5) / 0.5;
          val = val * (1 - lockT * 0.65) + 1.0 * (lockT * 0.65);
        }
      }
      return Math.max(0, Math.min(1.0, val));
    }

    // Non-winner trajectory
    let val = baseU * p.finishTarget;
    for (const s of p.surges) {
      // Dampen surges smoothly in the final 20% so finish targets stay clean
      const fade = u > 0.76 ? Math.max(0, 1 - (u - 0.76) / 0.22) : 1;
      val += s.amp * bellCurve(u, s.center, s.width) * fade;
    }
    val += Math.sin(u * p.wobbleFreq + p.wobblePhase) * 0.009 * (1 - u * 0.75);
    return Math.max(0, Math.min(p.finishTarget, val));
  }

  function isPrizesLayer() {
    return typeof store?.getActiveLayer === 'function' && store.getActiveLayer() === 'prizes';
  }

  function setTenseCallout(text, tone = 'gold') {
    if (!tenseCalloutEl) return;
    if (!text) {
      tenseCalloutEl.hidden = true;
      tenseCalloutEl.textContent = '';
      if (tenseState) {
        tenseState.calloutText = '';
      }
      return;
    }
    const changed = tenseCalloutEl.hidden || tenseCalloutEl.textContent !== text || tenseCalloutEl.dataset.tone !== tone;
    tenseCalloutEl.hidden = false;
    tenseCalloutEl.dataset.tone = tone;
    tenseCalloutEl.textContent = text;
    if (tenseState) {
      tenseState.calloutText = text;
      tenseState.calloutTone = tone;
    }
    if (changed) {
      tenseCalloutEl.style.animation = 'none';
      // eslint-disable-next-line no-unused-expressions
      tenseCalloutEl.offsetHeight;
      tenseCalloutEl.style.animation = '';
    }
  }

  function updateTelemetry() {
    if (!stageEl) return;
    stageEl.dataset.phase = phase;
    stageEl.dataset.tenseActive = tenseState && (phase === 'racing' || phase === 'countdown') ? 'true' : 'false';

    const total = activeItems.length;
    const prizesMode = isPrizesLayer();
    if (heatBadgeEl) {
      if (total > MAX_LANES) {
        heatBadgeEl.hidden = false;
        heatBadgeEl.textContent = `Bateria Final — ${MAX_LANES} de ${total} ${prizesMode ? 'prêmios' : 'participantes'}`;
      } else {
        heatBadgeEl.hidden = true;
      }
    }

    if (countBadgeEl) {
      if (total === 0) {
        countBadgeEl.textContent = prizesMode ? '0 prêmios' : '0 participantes';
      } else if (total === 1) {
        countBadgeEl.textContent = prizesMode ? '1 prêmio' : '1 participante';
      } else {
        const onTrack = Math.min(total, MAX_LANES);
        countBadgeEl.textContent =
          total > MAX_LANES
            ? `${onTrack} raias na pista`
            : prizesMode
              ? `${total} prêmios na pista`
              : `${total} corredores na pista`;
      }
    }

    if (phase === 'idle') {
      if (statusLabelEl) {
        statusLabelEl.hidden = false;
        statusLabelEl.textContent =
          total === 0
            ? prizesMode
              ? 'Aguardando prêmios'
              : 'Aguardando participantes'
            : total === 1
              ? prizesMode
                ? 'Último prêmio pronto na pista'
                : 'Último participante pronto na pista'
              : 'Pronto para largada';
      }
      if (leaderPillEl) leaderPillEl.hidden = true;
    } else if (phase === 'countdown') {
      if (statusLabelEl) {
        statusLabelEl.hidden = false;
        statusLabelEl.textContent = '3... 2... 1... JÁ!';
      }
      if (leaderPillEl) leaderPillEl.hidden = true;
    } else if (phase === 'racing' || phase === 'finished') {
      const leader = getCurrentLeader();
      if (leader && leaderPillEl) {
        if (statusLabelEl) statusLabelEl.hidden = true;
        leaderPillEl.hidden = false;
        if (leaderSwatchEl) leaderSwatchEl.style.backgroundColor = leader.color;
        if (leaderTagEl) leaderTagEl.textContent = phase === 'finished' ? 'Vencedor:' : 'Líder:';
        if (leaderNameEl) leaderNameEl.textContent = leader.name;
      }
    }
  }

  function getCurrentLeader() {
    if (racers.length === 0) return null;
    if (phase === 'finished') {
      const win = racers.find((r) => r.isWinner);
      if (win) return win;
    }
    let best = racers[0];
    for (let i = 1; i < racers.length; i += 1) {
      if (racers[i].progress > best.progress) {
        best = racers[i];
      }
    }
    return best;
  }

  function syncControlStates() {
    const total = activeItems.length;
    const prizesMode = isPrizesLayer();
    if (emptyEl) {
      emptyEl.hidden = total > 0 || phase === 'finished';
      const titleEl = emptyEl.querySelector('.race-empty-title');
      const descEl = emptyEl.querySelector('.race-empty-desc');
      if (titleEl) {
        titleEl.textContent = prizesMode
          ? 'Pista pronta — adicione prêmios!'
          : 'Pista pronta — adicione participantes!';
      }
      if (descEl) {
        descEl.textContent = prizesMode
          ? 'Inclua prêmios corporativos no painel lateral (ou escolha um preset de brindes) para dar a largada na Corrida Turbo.'
          : 'Inclua nomes ou itens no painel lateral (ou escolha um preset pronto) para dar a largada na Corrida Turbo.';
      }
    }
    if (startBtnEl) {
      startBtnEl.disabled = isBusy || total === 0;
      const labelSpan = startBtnEl.querySelector('.race-btn-text');
      if (labelSpan) {
        if (isBusy) {
          labelSpan.textContent = phase === 'countdown' ? 'Preparando largada...' : 'Corrida em andamento...';
        } else if (total === 0) {
          labelSpan.textContent = 'Lista Vazia';
        } else if (total === 1) {
          labelSpan.textContent = 'Revelar Último';
        } else {
          labelSpan.textContent = 'Iniciar Corrida';
        }
      }
    }
    if (rerollHeatBtnEl) {
      rerollHeatBtnEl.hidden = total <= MAX_LANES;
      rerollHeatBtnEl.disabled = isBusy;
    }
  }

  function setCountdownVisual(step) {
    if (!countdownOverlayEl || !countdownValueEl) return;
    if (!step) {
      countdownOverlayEl.classList.remove('is-visible');
      lightEls.forEach((el) => {
        el.classList.remove('is-lit-amber', 'is-lit-go');
      });
      return;
    }

    countdownOverlayEl.classList.add('is-visible');
    countdownValueEl.textContent = step.text;
    countdownValueEl.classList.toggle('is-go', Boolean(step.isGo));

    // Re-trigger pop animation cleanly
    countdownValueEl.style.animation = 'none';
    // eslint-disable-next-line no-unused-expressions
    countdownValueEl.offsetHeight;
    countdownValueEl.style.animation = '';

    lightEls.forEach((el, idx) => {
      el.classList.remove('is-lit-amber', 'is-lit-go');
      if (step.isGo) {
        el.classList.add('is-lit-go');
      } else if (idx < step.litCount) {
        el.classList.add('is-lit-amber');
      }
    });
  }

  function spawnTrailParticles(racer, x, y, laneHeight) {
    const isSuper = Boolean(racer.isSuperTurbo);
    const count = isSuper ? 5 : racer.boostIntensity > 0.7 ? 3 : 1;
    for (let i = 0; i < count; i += 1) {
      const spread = (Math.random() - 0.5) * Math.min(isSuper ? 18 : 14, laneHeight * 0.32);
      const roll = Math.random();
      const color = isSuper
        ? roll < 0.48
          ? '#FFC629'
          : roll < 0.84
            ? '#03AB80'
            : '#FFFFFF'
        : roll < 0.55
          ? '#FFC629'
          : racer.color;
      particles.push({
        x: x - 8 - Math.random() * 6,
        y: y + spread,
        vx: (isSuper ? -240 : -140) - Math.random() * (isSuper ? 240 : 190),
        vy: (Math.random() - 0.5) * 28,
        size: (isSuper ? 3.2 : 2.5) + Math.random() * 3.5,
        length: (isSuper ? 16 : 10) + Math.random() * 18,
        life: 1,
        decay: (isSuper ? 2.1 : 2.6) + Math.random() * 1.4,
        color,
      });
    }
  }

  function spawnSmokeParticles(x, y, laneHeight) {
    const count = 2;
    for (let i = 0; i < count; i += 1) {
      const spread = (Math.random() - 0.5) * Math.min(10, laneHeight * 0.22);
      smokeParticles.push({
        x: x - 6 - Math.random() * 6,
        y: y + spread,
        vx: -36 - Math.random() * 44,
        vy: -14 - Math.random() * 20,
        radius: 4 + Math.random() * 4.5,
        grow: 14 + Math.random() * 12,
        life: 0.85,
        decay: 1.05 + Math.random() * 0.55,
        isSpark: Math.random() < 0.24,
      });
    }
  }

  function spawnFinishSparks(x, y, winnerColor) {
    const colors = ['#FFC629', '#FFFFFF', '#59CCA7', winnerColor];
    for (let i = 0; i < 48; i += 1) {
      const angle = (Math.PI * 2 * i) / 48 + (Math.random() - 0.5) * 0.3;
      const speed = 90 + Math.random() * 280;
      finishSparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        size: 3 + Math.random() * 4.5,
        life: 1,
        decay: 1.15 + Math.random() * 0.9,
        color: colors[i % colors.length],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  function updateParticles(dt) {
    const pDt = tenseState?.slowMoActive ? dt * (tenseState.slowMoFactor || 0.35) : dt;

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.x += p.vx * pDt;
      p.y += p.vy * pDt;
      p.life -= p.decay * pDt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = smokeParticles.length - 1; i >= 0; i -= 1) {
      const sm = smokeParticles[i];
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.radius += sm.grow * dt;
      sm.life -= sm.decay * dt;
      if (sm.life <= 0) smokeParticles.splice(i, 1);
    }

    for (let i = finishSparks.length - 1; i >= 0; i -= 1) {
      const s = finishSparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      s.vx *= 0.97;
      s.rotation += s.vRot * dt;
      s.life -= s.decay * dt;
      if (s.life <= 0) finishSparks.splice(i, 1);
    }
  }

  function computeTrackGeometry() {
    const w = viewWidth;
    const h = viewHeight;
    const headerH = Math.max(28, Math.min(36, h * 0.08));
    const padRight = Math.max(28, Math.min(48, w * 0.04));
    const leftColW = Math.max(150, Math.min(240, w * 0.24));
    const startX = leftColW + 18;
    const finishW = 20;
    const finishX = Math.max(startX + 120, w - padRight - finishW);
    const trackSpan = finishX - startX;
    const trackTop = headerH;
    const trackH = Math.max(120, h - trackTop - 8);
    return { w, h, headerH, leftColW, startX, finishX, finishW, trackSpan, trackTop, trackH };
  }

  function drawRocketToken(
    c,
    x,
    y,
    scale,
    color,
    isBoosting,
    boostIntensity,
    laneNum,
    isLeader,
    isSputtering = false,
    isSuperTurbo = false
  ) {
    c.save();
    const now = performance.now();
    const sputterJitterY = isSputtering ? Math.sin(now * 0.085 + laneNum * 2) * 2.2 : 0;
    const sputterBlink = isSputtering && Math.floor(now / 95) % 2 === 0;
    c.translate(x, y + sputterJitterY);

    const bodyLen = 34 * scale;
    const bodyH = 17 * scale;

    // Super Turbo golden-emerald aura behind rocket
    if (isSuperTurbo) {
      c.save();
      c.globalAlpha = 0.28 + Math.sin(now * 0.03) * 0.1;
      c.fillStyle = '#FFC629';
      c.beginPath();
      c.ellipse(0, 0, bodyLen * 0.82, bodyH * 0.98, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Thruster flame when racing/boosting (or erratic cough when sputtering)
    if (isSputtering && phase === 'racing') {
      if (Math.sin(now * 0.07 + laneNum) > 0.35) {
        c.beginPath();
        c.moveTo(-bodyLen * 0.52, -bodyH * 0.22);
        c.lineTo(-bodyLen * 0.52 - 9 * scale, 0);
        c.lineTo(-bodyLen * 0.52, bodyH * 0.22);
        c.closePath();
        c.fillStyle = '#FF7A45';
        c.fill();
      }
    } else if (isSuperTurbo || isBoosting || phase === 'racing') {
      const slowFlickerSpeed = tenseState?.slowMoActive ? 0.014 : 0.045;
      const flamePower = isSuperTurbo ? 2.4 : isBoosting ? 1 + boostIntensity * 0.95 : 0.45;
      const flicker = 0.85 + Math.sin(now * slowFlickerSpeed + laneNum) * 0.22;
      const flameLen = (14 + 14 * flamePower) * scale * flicker;

      if (isSuperTurbo) {
        // Outer emerald turbo sheath
        c.beginPath();
        c.moveTo(-bodyLen * 0.5, -bodyH * 0.48);
        c.lineTo(-bodyLen * 0.5 - flameLen * 1.16, 0);
        c.lineTo(-bodyLen * 0.5, bodyH * 0.48);
        c.closePath();
        c.fillStyle = '#03AB80';
        c.fill();
      }

      c.beginPath();
      c.moveTo(-bodyLen * 0.52, -bodyH * 0.34);
      c.lineTo(-bodyLen * 0.52 - flameLen, 0);
      c.lineTo(-bodyLen * 0.52, bodyH * 0.34);
      c.closePath();
      c.fillStyle = isSuperTurbo || isBoosting ? '#FFC629' : '#FF7A45';
      c.fill();

      c.beginPath();
      c.moveTo(-bodyLen * 0.52, -bodyH * 0.18);
      c.lineTo(-bodyLen * 0.52 - flameLen * 0.62, 0);
      c.lineTo(-bodyLen * 0.52, bodyH * 0.18);
      c.closePath();
      c.fillStyle = '#FFFFFF';
      c.fill();
    }

    // Top & bottom aerodynamic fins
    c.fillStyle = '#001F40';
    c.beginPath();
    c.moveTo(-bodyLen * 0.48, -bodyH * 0.45);
    c.lineTo(-bodyLen * 0.16, -bodyH * 0.45);
    c.lineTo(-bodyLen * 0.42, -bodyH * 0.88);
    c.lineTo(-bodyLen * 0.58, -bodyH * 0.78);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(-bodyLen * 0.48, bodyH * 0.45);
    c.lineTo(-bodyLen * 0.16, bodyH * 0.45);
    c.lineTo(-bodyLen * 0.42, bodyH * 0.88);
    c.lineTo(-bodyLen * 0.58, bodyH * 0.78);
    c.closePath();
    c.fill();

    // Main flat-geometric capsule fuselage
    c.beginPath();
    c.moveTo(-bodyLen * 0.48, -bodyH * 0.5);
    c.lineTo(bodyLen * 0.18, -bodyH * 0.5);
    c.quadraticCurveTo(bodyLen * 0.56, -bodyH * 0.42, bodyLen * 0.62, 0);
    c.quadraticCurveTo(bodyLen * 0.56, bodyH * 0.42, bodyLen * 0.18, bodyH * 0.5);
    c.lineTo(-bodyLen * 0.48, bodyH * 0.5);
    c.quadraticCurveTo(-bodyLen * 0.58, 0, -bodyLen * 0.48, -bodyH * 0.5);
    c.closePath();

    c.fillStyle = color;
    c.fill();
    c.lineWidth = isSuperTurbo ? 3.2 : isLeader || isSputtering ? 2.8 : 2;
    c.strokeStyle = isSputtering
      ? sputterBlink
        ? '#FF7A45'
        : '#FFC629'
      : isSuperTurbo || isLeader
        ? '#FFC629'
        : '#001F40';
    c.stroke();

    // Crisp nose accent stripe
    c.beginPath();
    c.moveTo(bodyLen * 0.2, -bodyH * 0.44);
    c.lineTo(bodyLen * 0.28, -bodyH * 0.41);
    c.lineTo(bodyLen * 0.28, bodyH * 0.41);
    c.lineTo(bodyLen * 0.2, bodyH * 0.44);
    c.closePath();
    c.fillStyle = 'rgba(0, 31, 64, 0.28)';
    c.fill();

    // Cockpit porthole
    c.beginPath();
    c.arc(bodyLen * 0.04, 0, bodyH * 0.26, 0, Math.PI * 2);
    c.fillStyle = isSputtering && sputterBlink ? '#FF7A45' : '#FFFFFF';
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#001F40';
    c.stroke();

    // Mini lane number on rear hull if big enough
    if (scale >= 0.72) {
      c.font = `800 ${Math.round(9.5 * scale)}px "Prompt", "Segoe UI", sans-serif`;
      c.fillStyle = getContrastText(color);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(laneNum), -bodyLen * 0.28, 0.5);
    }

    c.restore();
  }

  function renderFrame() {
    if (!ctx || !canvas) return;

    const g = computeTrackGeometry();
    const { w, h, headerH, leftColW, startX, finishX, finishW, trackSpan, trackTop, trackH } = g;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Track Background
    ctx.fillStyle = '#04303B';
    ctx.fillRect(0, 0, w, h);

    // Subtle Imediato dot-matrix texture inside start paddock column
    ctx.fillStyle = '#0B6B51';
    for (let dx = 12; dx < leftColW - 6; dx += 18) {
      for (let dy = trackTop + 10; dy < h - 8; dy += 18) {
        ctx.beginPath();
        ctx.arc(dx, dy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Top Distance Rail Bar
    ctx.fillStyle = '#001F40';
    ctx.fillRect(0, 0, w, headerH);
    ctx.fillStyle = 'rgba(89, 204, 167, 0.35)';
    ctx.fillRect(0, headerH - 1.5, w, 1.5);

    ctx.font = '700 12px "Prompt", "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#D8F1EA';
    ctx.fillText(isPrizesLayer() ? 'PRÊMIOS' : 'CORREDORES', 14, headerH / 2);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#59CCA7';
    ctx.fillText('LARGADA', startX, headerH / 2);

    // 25% / 50% / 75% emerald dashed markers
    const milestones = [0.25, 0.5, 0.75];
    milestones.forEach((pct) => {
      const mx = startX + trackSpan * pct;
      ctx.save();
      ctx.strokeStyle = 'rgba(3, 171, 128, 0.42)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(mx, trackTop);
      ctx.lineTo(mx, h);
      ctx.stroke();
      ctx.restore();

      // Milestone pill on top rail
      drawRoundedRect(ctx, mx - 22, 5, 44, headerH - 10, 6);
      ctx.fillStyle = 'rgba(3, 171, 128, 0.22)';
      ctx.fill();
      ctx.fillStyle = '#59CCA7';
      ctx.font = '700 11px "Prompt", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(pct * 100)}%`, mx, headerH / 2);
    });

    // Finish Banner in #FFC629 on top rail
    const bannerW = 84;
    const bannerX = Math.min(w - bannerW - 6, finishX + finishW / 2 - bannerW / 2);
    drawRoundedRect(ctx, bannerX, 4, bannerW, headerH - 8, 6);
    ctx.fillStyle = '#FFC629';
    ctx.fill();
    ctx.fillStyle = '#001F40';
    ctx.font = '800 11.5px "Prompt", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CHEGADA', bannerX + bannerW / 2, headerH / 2 + 0.5);

    // 3. Lanes
    const laneCount = Math.max(1, racers.length);
    const laneH = trackH / laneCount;

    // Sort ranks for live position badges
    const ranked = [...racers].sort((a, b) => {
      if (phase === 'finished') {
        if (a.isWinner) return -1;
        if (b.isWinner) return 1;
      }
      return b.progress - a.progress;
    });
    ranked.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    racers.forEach((racer, idx) => {
      const yTop = trackTop + idx * laneH;
      const yMid = yTop + laneH / 2;
      const isLeaderNow = (phase === 'racing' || phase === 'finished') && racer.rank === 1;
      const isWon = phase === 'finished' && racer.isWinner;

      // Alternating petrol lane band
      ctx.fillStyle = idx % 2 === 0 ? 'rgba(6, 48, 58, 0.72)' : 'rgba(0, 31, 64, 0.34)';
      ctx.fillRect(leftColW, yTop, w - leftColW, laneH);

      // Winner / Leader highlight band
      if (isWon) {
        ctx.fillStyle = 'rgba(255, 198, 41, 0.16)';
        ctx.fillRect(leftColW, yTop, w - leftColW, laneH);
      } else if (isLeaderNow) {
        ctx.fillStyle = 'rgba(89, 204, 167, 0.09)';
        ctx.fillRect(leftColW, yTop, w - leftColW, laneH);
      }

      // Left Paddock Cell
      ctx.fillStyle = isWon
        ? '#FFC629'
        : isLeaderNow
          ? 'rgba(3, 171, 128, 0.28)'
          : idx % 2 === 0
            ? 'rgba(0, 31, 64, 0.86)'
            : 'rgba(0, 31, 64, 0.68)';
      ctx.fillRect(0, yTop, leftColW, laneH);

      // Color bar at very left edge
      ctx.fillStyle = racer.color;
      ctx.fillRect(0, yTop + 1, 7, laneH - 2);

      // Lane / Rank Pill inside paddock
      const badgeSize = Math.max(20, Math.min(28, laneH * 0.56));
      const badgeX = 14;
      const badgeY = yMid - badgeSize / 2;
      drawRoundedRect(ctx, badgeX, badgeY, badgeSize + 4, badgeSize, 6);
      ctx.fillStyle = isWon
        ? '#001F40'
        : isLeaderNow
          ? '#FFC629'
          : 'rgba(4, 48, 59, 0.95)';
      ctx.fill();
      if (!isWon && !isLeaderNow) {
        ctx.strokeStyle = 'rgba(89, 204, 167, 0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const rankFontSize = Math.max(11, Math.min(14, badgeSize * 0.54));
      ctx.font = `800 ${rankFontSize}px "Prompt", "Segoe UI", sans-serif`;
      ctx.fillStyle = isWon ? '#FFC629' : isLeaderNow ? '#001F40' : '#D8F1EA';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const badgeText =
        phase === 'racing' || phase === 'finished' ? `${racer.rank}º` : String(idx + 1).padStart(2, '0');
      ctx.fillText(badgeText, badgeX + (badgeSize + 4) / 2, yMid + 0.5);

      // High-contrast Racer Name in Paddock Column
      const nameX = badgeX + badgeSize + 12;
      const nameMaxW = Math.max(40, leftColW - nameX - 10);
      const nameFontSize = Math.max(13, Math.min(21, laneH * 0.42));
      ctx.font = `700 ${nameFontSize}px "Nunito", "Segoe UI", sans-serif`;
      ctx.fillStyle = isWon ? '#001F40' : '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateCanvasText(ctx, racer.name, nameMaxW), nameX, yMid + 0.5);

      // Crisp horizontal lane divider
      if (idx > 0) {
        ctx.fillStyle = 'rgba(216, 241, 234, 0.14)';
        ctx.fillRect(0, yTop, w, 1);
      }
    });

    // Vertical divider between paddock and track
    ctx.fillStyle = 'rgba(89, 204, 167, 0.4)';
    ctx.fillRect(leftColW, trackTop, 2, trackH);

    // 4. Start Line (Emerald)
    ctx.fillStyle = '#03AB80';
    ctx.fillRect(startX - 1.5, trackTop, 3, trackH);

    // 5. Checkered Finish Line (White & Navy)
    // Photo-finish slow-motion golden spotlight band near finish line
    if (phase === 'racing' && tenseState?.slowMoActive) {
      const spotStart = startX + trackSpan * 0.8;
      const spotW = Math.max(40, finishX - spotStart);
      const pulse = 0.1 + Math.sin(performance.now() * 0.008) * 0.045;
      const grad = ctx.createLinearGradient(spotStart, 0, finishX, 0);
      grad.addColorStop(0, 'rgba(255, 198, 41, 0)');
      grad.addColorStop(0.45, `rgba(255, 198, 41, ${pulse.toFixed(3)})`);
      grad.addColorStop(1, `rgba(255, 198, 41, ${(pulse * 1.65).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(spotStart, trackTop, spotW, trackH);

      // Crisp broadcast slow-motion corner pill inside finish zone
      const pillW = 104;
      const pillH = 22;
      const pillX = Math.max(leftColW + 10, finishX - pillW - 10);
      const pillY = trackTop + 8;
      drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
      ctx.fillStyle = 'rgba(0, 31, 64, 0.88)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#FFC629';
      ctx.stroke();
      ctx.font = '800 10px "Prompt", "Segoe UI", sans-serif';
      ctx.fillStyle = '#FFC629';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CÂMERA LENTA', pillX + pillW / 2, pillY + pillH / 2 + 0.5);
    }

    const sqSize = 10;
    const cols = 2;
    const rows = Math.ceil(trackH / sqSize);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const sy = trackTop + r * sqSize;
        const sh = Math.min(sqSize, trackTop + trackH - sy);
        ctx.fillStyle = (r + c) % 2 === 0 ? '#FFFFFF' : '#001F40';
        ctx.fillRect(finishX + c * sqSize, sy, sqSize, sh);
      }
    }
    // Crisp gold left edge on finish line
    ctx.fillStyle = '#FFC629';
    ctx.fillRect(finishX - 2, trackTop, 2, trackH);

    // 6. Speed Trail & Sputter Smoke Particles (under rockets)
    for (let i = 0; i < smokeParticles.length; i += 1) {
      const sm = smokeParticles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, sm.life * 0.55);
      ctx.fillStyle = sm.isSpark ? '#FF7A45' : '#94A3B8';
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, sm.isSpark ? Math.max(2, sm.radius * 0.35) : sm.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.length, p.y);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Racers (Rocket tokens + trailing high-contrast on-track name tags)
    const tokenScale = Math.max(0.68, Math.min(1.22, laneH / 44));
    const noseOffset = 20 * tokenScale;

    racers.forEach((racer, idx) => {
      const yTop = trackTop + idx * laneH;
      const yMid = yTop + laneH / 2;
      const isLeaderNow = (phase === 'racing' || phase === 'finished') && racer.rank === 1;
      const isWon = phase === 'finished' && racer.isWinner;

      // Map progress 0..1 so nose crosses finishX cleanly at progress === 1
      const usableSpan = Math.max(40, trackSpan - noseOffset);
      const rx = startX + 16 + racer.progress * usableSpan;

      // Progress beam behind racer
      if (racer.progress > 0.01) {
        const beamH = Math.max(4, Math.min(racer.isSuperTurbo ? 10 : 8, laneH * (racer.isSuperTurbo ? 0.18 : 0.14)));
        ctx.save();
        ctx.globalAlpha = isWon ? 0.55 : racer.isSuperTurbo ? 0.6 : isLeaderNow ? 0.36 : 0.2;
        ctx.fillStyle = isWon || racer.isSuperTurbo ? '#FFC629' : racer.color;
        ctx.fillRect(startX + 2, yMid - beamH / 2, Math.max(0, rx - startX - 18), beamH);
        ctx.restore();
      }

      // Floating high-contrast name tag trailing behind the rocket once clear of start
      if (racer.progress > 0.14) {
        const fadeIn = Math.min(1, (racer.progress - 0.14) / 0.14);
        const tagFont = Math.max(12, Math.min(17, laneH * 0.34));
        ctx.save();
        ctx.font = `800 ${tagFont}px "Nunito", "Segoe UI", sans-serif`;
        const maxTagTextW = Math.min(180, Math.max(60, rx - startX - 58));
        if (maxTagTextW >= 54) {
          const shortLabel = truncateCanvasText(ctx, racer.name, maxTagTextW);
          const textW = ctx.measureText(shortLabel).width;
          const padX = 10;
          const tagW = textW + padX * 2;
          const tagH = Math.max(20, Math.min(28, laneH * 0.54));
          const tagX = Math.max(startX + 6, rx - 34 * tokenScale - tagW - 8);
          const tagY = yMid - tagH / 2;

          ctx.globalAlpha = fadeIn;
          drawRoundedRect(ctx, tagX, tagY, tagW, tagH, 999);
          ctx.fillStyle = isWon ? '#FFC629' : '#001F40';
          ctx.fill();
          ctx.lineWidth = isWon || isLeaderNow ? 2 : 1.5;
          ctx.strokeStyle = isWon || isLeaderNow ? '#FFC629' : racer.color;
          ctx.stroke();

          ctx.fillStyle = isWon ? '#001F40' : '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(shortLabel, tagX + tagW / 2, yMid + 0.5);
        }
        ctx.restore();
      }

      // Draw aerodynamic capsule/rocket
      drawRocketToken(
        ctx,
        rx,
        yMid,
        tokenScale,
        racer.color,
        racer.isBoosting,
        racer.boostIntensity,
        idx + 1,
        isLeaderNow || isWon,
        racer.isSputtering,
        racer.isSuperTurbo
      );
    });

    // 8. Golden Finish Sparks
    for (let i = 0; i < finishSparks.length; i += 1) {
      const s = finishSparks[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);
      ctx.fillStyle = s.color;
      ctx.fillRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.65);
      ctx.restore();
    }

    ctx.restore();
  }

  function updateTenseChoreography(u, now) {
    if (!tenseState) return;
    const { script, flags } = tenseState;

    if (script === 'comeback') {
      if (u >= 0.28 && !flags.decoyLead) {
        flags.decoyLead = true;
        setTenseCallout('⚡ DISPAROU NA FRENTE!', 'gold');
      }
      if (u >= 0.65 && !flags.sputter) {
        flags.sputter = true;
        setTenseCallout('⚡ PERDEU O MOTOR!', 'alert');
        soundEngine?.playTenseFakeout?.();
      }
      if (u >= 0.69 && !flags.riser) {
        flags.riser = true;
        soundEngine?.playTenseRiser?.(Math.max(1.8, currentRaceDuration * 0.28));
      }
      if (u >= 0.72 && !flags.turboIgnite) {
        flags.turboIgnite = true;
        setTenseCallout('⚡ TURBO FINAL!', 'turbo');
        soundEngine?.playBoost?.();
      }
      if (u >= 0.87 && !flags.turboPunch) {
        flags.turboPunch = true;
        soundEngine?.playBoost?.();
      }
      if (u >= 0.92 && !flags.upset) {
        flags.upset = true;
        setTenseCallout('⚡ VIRADA MILAGROSA!', 'gold');
      }
      return;
    }

    if (script === 'photofinish') {
      if (u >= 0.24 && !flags.tightPack) {
        flags.tightPack = true;
        setTenseCallout('⚡ DISPUTA ACIRRADA!', 'gold');
      }
      if (u >= 0.56) {
        tenseState.slowMoActive = true;
        tenseState.slowMoFactor = 0.3;

        if (!flags.slowMoStart) {
          flags.slowMoStart = true;
          setTenseCallout('⚡ FOTO-FINISH!', 'gold');
          soundEngine?.playTenseRiser?.(Math.max(2.4, currentRaceDuration * 0.38));
        }

        const slowProgress = Math.max(0, Math.min(1, (u - 0.56) / 0.44));
        const heartbeatGapMs = 600 - slowProgress * 280;
        if (now - tenseState.lastHeartbeatPerf >= heartbeatGapMs) {
          tenseState.lastHeartbeatPerf = now;
          tenseState.heartbeatCount += 1;
          const intensity = Math.min(1, 0.42 + slowProgress * 0.58);
          soundEngine?.playTenseHeartbeat?.(intensity);
        }

        if (u >= 0.73 && !flags.neckAndNeck) {
          flags.neckAndNeck = true;
          setTenseCallout('⚡ LADO A LADO!', 'turbo');
        }
        if (u >= 0.87 && !flags.hairline) {
          flags.hairline = true;
          setTenseCallout('⚡ NO DETALHE!', 'alert');
        }
      }
      return;
    }

    if (script === 'chaos') {
      const currentLeader = getCurrentLeader();
      if (currentLeader && u > 0.08 && u < 0.96) {
        if (tenseState.lastLeaderLane !== -1 && currentLeader.lane !== tenseState.lastLeaderLane) {
          tenseState.leadChangeCount += 1;
          const chaosCallouts = [
            ['⚡ VIRADA NA PISTA!', 'gold'],
            ['⚡ QUEM LEVA?!', 'turbo'],
            ['⚡ TROCA DE LÍDER!', 'gold'],
            ['⚡ FREIO E TURBO!', 'alert'],
            ['⚡ QUE LOUCURA!', 'turbo'],
          ];
          const [msg, tone] = chaosCallouts[(tenseState.leadChangeCount - 1) % chaosCallouts.length];
          setTenseCallout(msg, tone);
        }
        tenseState.lastLeaderLane = currentLeader.lane;
      }

      // Fire playful stall/surge SFX at wave boundaries
      const waveMarks = [
        { u: 0.21, key: 'w1', kind: 'rewind' },
        { u: 0.37, key: 'w2', kind: 'boost' },
        { u: 0.53, key: 'w3', kind: 'fakeout' },
        { u: 0.69, key: 'w4', kind: 'rewind' },
        { u: 0.84, key: 'w5', kind: 'sprint' },
      ];
      for (const wm of waveMarks) {
        if (u >= wm.u && !flags[wm.key]) {
          flags[wm.key] = true;
          if (wm.kind === 'rewind') {
            soundEngine?.playTenseRewind?.();
          } else if (wm.kind === 'fakeout') {
            soundEngine?.playTenseFakeout?.();
          } else if (wm.kind === 'boost') {
            soundEngine?.playBoost?.();
          } else if (wm.kind === 'sprint') {
            setTenseCallout('⚡ SPRINT FINAL!', 'turbo');
            soundEngine?.playBoost?.();
            soundEngine?.playTenseRiser?.(Math.max(1.1, currentRaceDuration * 0.16));
          }
        }
      }
    }
  }

  function stepAnimation(now) {
    if (!mounted) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFramePerf) / 1000));
    lastFramePerf = now;

    if (phase === 'racing') {
      const elapsedSec = (now - raceStartPerf) / 1000;
      const u = Math.min(1, elapsedSec / currentRaceDuration);
      const g = computeTrackGeometry();
      const laneH = g.trackH / Math.max(1, racers.length);
      const tokenScale = Math.max(0.68, Math.min(1.22, laneH / 44));
      const usableSpan = Math.max(40, g.trackSpan - 20 * tokenScale);

      let winnerFinished = false;

      if (tenseState) {
        updateTenseChoreography(u, now);
      }

      racers.forEach((racer, idx) => {
        const target = evaluateRacerTargetProgress(racer, u);
        racer.prevProgress = racer.progress;
        // Never move backward
        racer.progress = Math.max(racer.progress, target);
        racer.velocity = (racer.progress - racer.prevProgress) / dt;

        const avgVel = 1 / currentRaceDuration;
        let isBoosting = false;
        let boostIntensity = 0;
        let isSputtering = false;
        let isSuperTurbo = false;

        if (tenseState && racer.profile?.mode === 'tense') {
          const p = racer.profile;
          if (p.script === 'comeback') {
            if (p.role === 'decoy') {
              if (u < 0.63) {
                isBoosting = true;
                boostIntensity = 0.85;
              } else {
                isSputtering = true;
              }
            } else if (p.role === 'winner' && u >= 0.7) {
              isBoosting = true;
              isSuperTurbo = true;
              boostIntensity = 1.0;
            } else if (racer.velocity > avgVel * 1.25) {
              isBoosting = true;
              boostIntensity = 0.6;
            }
          } else if (p.script === 'photofinish') {
            if (u < 0.56) {
              isBoosting = racer.velocity > avgVel * 1.28;
              boostIntensity = isBoosting ? 0.75 : 0;
            } else if (p.role !== 'pack') {
              // Subtle final burst glow on winner in last 10%
              if (p.role === 'winner' && u >= 0.9) {
                isBoosting = true;
                isSuperTurbo = true;
                boostIntensity = 0.95;
              }
            }
          } else if (p.script === 'chaos') {
            let segIdx = 0;
            for (let k = 0; k < p.tNodes.length - 1; k += 1) {
              if (u <= p.tNodes[k + 1] || k === p.tNodes.length - 2) {
                segIdx = k;
                break;
              }
            }
            if (p.stallIntervals.has(segIdx)) {
              isSputtering = true;
            } else if (p.surgeIntervals.has(segIdx)) {
              isBoosting = true;
              boostIntensity = segIdx === 5 && racer.isWinner ? 1.0 : 0.8;
              isSuperTurbo = segIdx === 5 && racer.isWinner;
            }
          }
        } else {
          const inWinnerSprint = racer.isWinner && u >= 0.74;
          const inBurstWindow =
            !racer.isWinner && racer.profile && u >= racer.profile.burstStart && u <= racer.profile.burstEnd;
          const highVel = racer.velocity > avgVel * 1.24;

          isBoosting = inWinnerSprint || highVel || inBurstWindow;
          boostIntensity = inWinnerSprint ? 1.0 : highVel ? 0.75 : inBurstWindow ? 0.55 : 0;

          // Throttled punchy boost SFX (normal mode)
          if (inWinnerSprint && !winnerSprintBoostPlayed) {
            winnerSprintBoostPlayed = true;
            lastBoostSoundPerf = now;
            boostSoundCount += 1;
            soundEngine?.playBoost?.();
          } else if (
            isBoosting &&
            u > 0.12 &&
            u < 0.72 &&
            boostSoundCount < 4 &&
            now - lastBoostSoundPerf > 820
          ) {
            lastBoostSoundPerf = now;
            boostSoundCount += 1;
            soundEngine?.playBoost?.();
          }
        }

        racer.isBoosting = isBoosting;
        racer.boostIntensity = boostIntensity;
        racer.isSputtering = isSputtering;
        racer.isSuperTurbo = isSuperTurbo;

        const rx = g.startX + 16 + racer.progress * usableSpan;
        const yMid = g.trackTop + idx * laneH + laneH / 2;

        if (isSputtering && Math.random() < 0.42) {
          spawnSmokeParticles(rx - 14 * tokenScale, yMid, laneH);
        } else if ((isSuperTurbo || isBoosting) && Math.random() < (isSuperTurbo ? 0.92 : boostIntensity > 0.7 ? 0.65 : 0.42)) {
          spawnTrailParticles(racer, rx - 14 * tokenScale, yMid, laneH);
        }

        if (racer.isWinner && (u >= 1 || racer.progress >= 0.999)) {
          racer.progress = 1.0;
          winnerFinished = true;
        }
      });

      updateParticles(dt);
      updateTelemetry();
      renderFrame();

      if (winnerFinished) {
        completeRace();
        return;
      }

      rafId = window.requestAnimationFrame(stepAnimation);
      return;
    }

    if (phase === 'finished') {
      updateParticles(dt);
      renderFrame();
      if (particles.length > 0 || smokeParticles.length > 0 || finishSparks.length > 0) {
        rafId = window.requestAnimationFrame(stepAnimation);
      } else {
        rafId = 0;
      }
      return;
    }

    renderFrame();
    rafId = 0;
  }

  function completeRace() {
    phase = 'finished';
    const winner = racers.find((r) => r.isWinner) || racers[0];
    if (winner) {
      winner.progress = 1.0;
      winner.isBoosting = false;
      winner.isSuperTurbo = false;
      winner.isSputtering = false;

      const g = computeTrackGeometry();
      const laneH = g.trackH / Math.max(1, racers.length);
      const yMid = g.trackTop + winner.lane * laneH + laneH / 2;
      spawnFinishSparks(g.finishX + 4, yMid, winner.color);
    }

    racers.forEach((r) => {
      if (!r.isWinner) {
        r.isBoosting = false;
        r.isSuperTurbo = false;
        r.isSputtering = false;
      }
    });

    if (tenseState) {
      tenseState.slowMoActive = false;
      setTenseCallout('');
    }

    updateTelemetry();
    renderFrame();

    // Keep animating golden sparks during photo-finish hold
    lastFramePerf = performance.now();
    stopLoop();
    rafId = window.requestAnimationFrame(stepAnimation);

    safeTimeout(() => {
      lastFinishPerf = performance.now();
      prevItemsLength = activeItems.length;
      setBusy(false);
      if (winner && typeof onWinner === 'function') {
        onWinner({
          item: winner.name,
          color: winner.color,
          gameId: 'race',
          gameName: 'Corrida Turbo',
        });
      }
      if (pendingItems) {
        const next = pendingItems;
        pendingItems = null;
        applyItems(next);
      }
    }, FINISH_HOLD_MS);
  }

  function startRace() {
    if (!mounted || isBusy) return;
    activeItems = readItems();
    if (activeItems.length === 0) {
      syncControlStates();
      return;
    }

    soundEngine?.unlock?.();
    clearAllTimers();
    stopLoop();

    particles = [];
    smokeParticles = [];
    finishSparks = [];
    boostSoundCount = 0;
    lastBoostSoundPerf = 0;
    winnerSprintBoostPlayed = false;

    const isTense = Boolean(store?.getTenseMode?.());
    if (isTense && activeItems.length >= 2) {
      const script = TENSE_RACE_SCRIPTS[pickFairIndex(TENSE_RACE_SCRIPTS.length)];
      tenseState = {
        script,
        calloutText: '',
        calloutTone: 'gold',
        slowMoActive: false,
        slowMoFactor: 1,
        lastHeartbeatPerf: 0,
        heartbeatCount: 0,
        lastLeaderLane: -1,
        leadChangeCount: 0,
        flags: {},
      };
      racers = buildTenseRaceLineup(activeItems, script);
      currentRaceDuration = 8.4 + fairFloat() * 1.3; // ~8.4s to 9.7s dramatic suspense
      setTenseCallout('⚡ SORTEIO TENSO', 'gold');
    } else {
      tenseState = null;
      setTenseCallout('');
      racers = buildFairRaceLineup(activeItems);
      currentRaceDuration = activeItems.length === 1 ? SOLO_RACE_DURATION_SEC : RACE_DURATION_SEC;
    }

    phase = 'countdown';
    setBusy(true);
    updateTelemetry();
    renderFrame();

    // Crisp 1.2s countdown choreography: 3 -> 2 -> 1 -> JÁ!
    setCountdownVisual({ text: '3', litCount: 1, isGo: false });
    soundEngine?.playCountdownBeep?.(false);

    safeTimeout(() => {
      setCountdownVisual({ text: '2', litCount: 2, isGo: false });
      soundEngine?.playCountdownBeep?.(false);
    }, 310);

    safeTimeout(() => {
      setCountdownVisual({ text: '1', litCount: 3, isGo: false });
      soundEngine?.playCountdownBeep?.(false);
    }, 620);

    safeTimeout(() => {
      setCountdownVisual({ text: 'JÁ!', litCount: 3, isGo: true });
      soundEngine?.playCountdownBeep?.(true);
    }, 930);

    safeTimeout(() => {
      setCountdownVisual(null);
      phase = 'racing';
      raceStartPerf = performance.now();
      lastFramePerf = raceStartPerf;
      updateTelemetry();
      syncControlStates();
      rafId = window.requestAnimationFrame(stepAnimation);
    }, COUNTDOWN_TOTAL_MS);
  }

  function rerollPreviewHeat() {
    if (isBusy || activeItems.length <= MAX_LANES) return;
    soundEngine?.unlock?.();
    soundEngine?.playUiClick?.();
    phase = 'idle';
    tenseState = null;
    setTenseCallout('');
    particles = [];
    smokeParticles = [];
    finishSparks = [];
    racers = buildPreviewRacers(activeItems);
    updateTelemetry();
    renderFrame();
  }

  function applyItems(items) {
    const nextList = Array.isArray(items)
      ? items.filter((s) => typeof s === 'string' && s.trim().length > 0)
      : readItems();

    if (isBusy) {
      pendingItems = nextList;
      return;
    }

    const justAutoRemoved =
      phase === 'finished' &&
      performance.now() - lastFinishPerf < 900 &&
      nextList.length === prevItemsLength - 1;

    activeItems = nextList;

    if (justAutoRemoved) {
      // Keep the photo-finish visible behind the winner modal until next start or manual edit
      updateTelemetry();
      syncControlStates();
      return;
    }

    phase = 'idle';
    tenseState = null;
    setTenseCallout('');
    particles = [];
    smokeParticles = [];
    finishSparks = [];
    racers = buildPreviewRacers(activeItems);
    updateTelemetry();
    syncControlStates();
    renderFrame();
  }

  function resize() {
    if (!mounted || !canvas || !trackWrap) return;
    const rect = trackWrap.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (w !== viewWidth || h !== viewHeight || canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      viewWidth = w;
      viewHeight = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    renderFrame();
  }

  function mount() {
    if (mounted || !container) return;
    mounted = true;
    phase = 'idle';
    isBusy = false;
    pendingItems = null;

    container.innerHTML = `
      <div class="race-stage" data-phase="idle">
        <div class="race-telemetry" aria-live="polite">
          <div class="race-status-group">
            <span class="race-status-dot" aria-hidden="true"></span>
            <span class="race-status-label">Pronto para largada</span>
            <span class="race-leader-pill" hidden>
              <span class="race-leader-swatch" aria-hidden="true"></span>
              <span class="race-leader-tag">Líder:</span>
              <span class="race-leader-name"></span>
            </span>
            <span class="race-tense-callout" hidden></span>
          </div>
          <div class="race-meta-group">
            <span class="race-heat-badge" hidden></span>
            <span class="race-count-badge">0 participantes</span>
          </div>
        </div>

        <div class="race-track-wrap">
          <canvas class="race-canvas" aria-label="Pista da Corrida Turbo"></canvas>

          <div class="race-countdown" aria-hidden="true">
            <div class="race-lights">
              <span class="race-light"></span>
              <span class="race-light"></span>
              <span class="race-light"></span>
            </div>
            <div class="race-countdown-value">3</div>
          </div>

          <div class="race-empty" hidden>
            <div class="race-empty-icon" aria-hidden="true">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
                <line x1="4" y1="22" x2="4" y2="15"></line>
              </svg>
            </div>
            <h3 class="race-empty-title">Pista pronta — adicione participantes!</h3>
            <p class="race-empty-desc">
              Inclua nomes ou itens no painel lateral (ou escolha um preset pronto) para dar a largada na Corrida Turbo.
            </p>
          </div>
        </div>

        <div class="race-controls">
          <button type="button" class="race-btn race-btn-primary" data-action="start">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <polygon points="6,4 20,12 6,20"></polygon>
            </svg>
            <span class="race-btn-text">Iniciar Corrida</span>
            <span class="race-btn-kbd">Espaço</span>
          </button>
          <button type="button" class="race-btn race-btn-secondary" data-action="reroll" hidden>
            <span>Nova Prévia de Bateria</span>
          </button>
        </div>
      </div>
    `;

    stageEl = container.querySelector('.race-stage');
    statusLabelEl = container.querySelector('.race-status-label');
    leaderPillEl = container.querySelector('.race-leader-pill');
    leaderSwatchEl = container.querySelector('.race-leader-swatch');
    leaderTagEl = container.querySelector('.race-leader-tag');
    leaderNameEl = container.querySelector('.race-leader-name');
    tenseCalloutEl = container.querySelector('.race-tense-callout');
    heatBadgeEl = container.querySelector('.race-heat-badge');
    countBadgeEl = container.querySelector('.race-count-badge');
    trackWrap = container.querySelector('.race-track-wrap');
    canvas = container.querySelector('.race-canvas');
    ctx = canvas ? canvas.getContext('2d') : null;
    countdownOverlayEl = container.querySelector('.race-countdown');
    countdownValueEl = container.querySelector('.race-countdown-value');
    lightEls = Array.from(container.querySelectorAll('.race-light'));
    emptyEl = container.querySelector('.race-empty');
    startBtnEl = container.querySelector('[data-action="start"]');
    rerollHeatBtnEl = container.querySelector('[data-action="reroll"]');

    if (startBtnEl) startBtnEl.addEventListener('click', startRace);
    if (rerollHeatBtnEl) rerollHeatBtnEl.addEventListener('click', rerollPreviewHeat);

    if (typeof ResizeObserver !== 'undefined' && trackWrap) {
      resizeObserver = new ResizeObserver(() => resize());
      resizeObserver.observe(trackWrap);
    }

    applyItems(readItems());
    resize();
  }

  function unmount() {
    if (!mounted) return;
    mounted = false;
    clearAllTimers();
    stopLoop();

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }

    if (startBtnEl) startBtnEl.removeEventListener('click', startRace);
    if (rerollHeatBtnEl) rerollHeatBtnEl.removeEventListener('click', rerollPreviewHeat);

    if (isBusy) {
      isBusy = false;
      if (typeof onBusyChange === 'function') {
        onBusyChange(false);
      }
    }

    particles = [];
    smokeParticles = [];
    finishSparks = [];
    racers = [];
    pendingItems = null;
    tenseState = null;

    if (container) {
      container.innerHTML = '';
    }
  }

  function triggerAction() {
    startRace();
  }

  function onItemsChange(items) {
    if (!mounted) return;
    applyItems(items);
  }

  return {
    mount,
    unmount,
    triggerAction,
    onItemsChange,
    resize,
  };
}
