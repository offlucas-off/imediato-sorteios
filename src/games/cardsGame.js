import './cards.css';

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

const MAX_CARDS = 12;
const REVEAL_HOLD_MS = 680;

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

function getGridColumns(count) {
  if (count <= 1) return 1;
  if (count === 2) return 2;
  if (count === 3 || count === 5 || count === 6 || count === 9) return 3;
  return 4;
}

function getTextSizeClass(text) {
  const len = (text || '').trim().length;
  if (len <= 16) return 'lg';
  if (len <= 34) return 'md';
  return 'sm';
}

export function createCardsGame({ container, store, soundEngine, onWinner, onBusyChange }) {
  let mounted = false;
  let isBusy = false;

  let activeItems = [];
  let cards = []; // { index, numberLabel, flipped, item, color, el }
  let timers = new Set();
  let resizeObserver = null;

  let headerEl = null;
  let promptTextEl = null;
  let poolBadgeEl = null;
  let boardEl = null;
  let gridEl = null;
  let emptyEl = null;
  let spotlightBtnEl = null;
  let shuffleBtnEl = null;
  let newRoundBtnEl = null;

  let lastWinnerTimestamp = 0;
  let prevItemsLength = 0;
  let needsGridResync = false;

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

  function setPrompt(text, isTenseStyle = false) {
    if (promptTextEl) {
      promptTextEl.textContent = text;
    }
    if (headerEl) {
      headerEl.classList.toggle('is-tense-prompt', Boolean(isTenseStyle));
    }
  }

  function isPrizesLayer() {
    return typeof store?.getActiveLayer === 'function' && store.getActiveLayer() === 'prizes';
  }

  function updateHeaderBadges() {
    const total = activeItems.length;
    const shown = cards.length;
    const prizesMode = isPrizesLayer();
    if (poolBadgeEl) {
      if (total === 0) {
        poolBadgeEl.textContent = prizesMode ? '0 prêmios ativos' : '0 itens ativos';
      } else if (total > MAX_CARDS) {
        poolBadgeEl.textContent = `${shown} cartas · pool justo de ${total} ${prizesMode ? 'prêmios' : 'itens'}`;
      } else {
        poolBadgeEl.textContent = `${shown} ${shown === 1 ? 'carta na mesa' : 'cartas na mesa'}`;
      }
    }
  }

  function syncControlStates() {
    const total = activeItems.length;
    const anyFlipped = cards.some((c) => c.flipped);
    const hasFaceDown = cards.some((c) => !c.flipped);
    const prizesMode = isPrizesLayer();

    if (emptyEl) {
      // If list became empty while a revealed card is being showcased, show empty state only if no card is revealed
      emptyEl.hidden = total > 0 || anyFlipped;
      const titleEl = emptyEl.querySelector('.cards-empty-title');
      const descEl = emptyEl.querySelector('.cards-empty-desc');
      if (titleEl) {
        titleEl.textContent = prizesMode
          ? 'Mesa vazia — adicione prêmios!'
          : 'Mesa vazia — adicione participantes!';
      }
      if (descEl) {
        descEl.textContent = prizesMode
          ? 'Cole uma lista de brindes ou selecione um preset de prêmios no painel lateral para distribuir as Cartas Misteriosas no telão.'
          : 'Cole uma lista ou selecione um preset no painel lateral para distribuir as Cartas Misteriosas no telão.';
      }
    }

    cards.forEach((card) => {
      if (!card.el) return;
      card.el.disabled = isBusy || card.flipped || total === 0;
    });

    if (spotlightBtnEl) {
      spotlightBtnEl.disabled = isBusy || total === 0;
      const textSpan = spotlightBtnEl.querySelector('.cards-btn-text');
      if (textSpan) {
        if (isBusy) {
          textSpan.textContent = 'Sorteando...';
        } else if (total === 0) {
          textSpan.textContent = 'Lista Vazia';
        } else if (!hasFaceDown || needsGridResync) {
          textSpan.textContent = 'Nova Rodada e Sortear';
        } else {
          textSpan.textContent = 'Sortear Carta';
        }
      }
    }

    if (shuffleBtnEl) {
      shuffleBtnEl.disabled = isBusy || total === 0;
    }

    if (newRoundBtnEl) {
      newRoundBtnEl.hidden = !anyFlipped;
      newRoundBtnEl.disabled = isBusy || total === 0;
    }
  }

  function buildCardElement(card) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mcard-slot';
    btn.dataset.cardIndex = String(card.index);
    btn.setAttribute('aria-label', `Carta ${card.numberLabel}`);

    btn.innerHTML = `
      <div class="mcard-inner">
        <div class="mcard-face mcard-back">
          <div class="mcard-back-frame">
            <span class="mcard-back-emblem" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="12 2 19 9 12 22 5 9 12 2"></polygon>
              </svg>
            </span>
            <span class="mcard-number">${card.numberLabel}</span>
            <span class="mcard-back-hint">IMEDIATO</span>
          </div>
        </div>
        <div class="mcard-face mcard-front">
          <div class="mcard-front-header">
            <span class="mcard-front-num">#${card.numberLabel}</span>
            <span class="mcard-front-badge">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="#FFC629" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
              <span>Sorteado</span>
            </span>
          </div>
          <div class="mcard-front-body">
            <span class="mcard-revealed-name" data-size="lg"></span>
          </div>
          <div class="mcard-front-accent"></div>
        </div>
      </div>
    `;

    btn.addEventListener('click', () => handleAudiencePick(card.index));
    return btn;
  }

  function rebuildGrid(items) {
    activeItems = Array.isArray(items)
      ? items.filter((s) => typeof s === 'string' && s.trim().length > 0)
      : readItems();

    const count = Math.min(activeItems.length, MAX_CARDS);
    needsGridResync = false;
    cards = [];

    if (!gridEl) return;
    gridEl.innerHTML = '';

    const cols = getGridColumns(count);
    gridEl.dataset.cols = String(cols);

    for (let i = 0; i < count; i += 1) {
      const card = {
        index: i,
        numberLabel: String(i + 1).padStart(2, '0'),
        flipped: false,
        item: null,
        color: null,
        el: null,
      };
      card.el = buildCardElement(card);
      cards.push(card);
      gridEl.appendChild(card.el);
    }

    const prizesMode = isPrizesLayer();
    setPrompt(
      count === 0
        ? prizesMode
          ? 'Adicione prêmios para começar'
          : 'Adicione participantes para começar'
        : count === 1
          ? 'Última carta restante — clique ou pressione Espaço!'
          : prizesMode
            ? 'Qual número revela o prêmio?'
            : 'Qual número o time escolhe?'
    );
    updateHeaderBadges();
    syncControlStates();
    resize();
  }

  function clearSpotlightClasses() {
    cards.forEach((c) => {
      if (c.el) {
        c.el.classList.remove(
          'is-spotlight',
          'is-tense-lock',
          'is-fakeout-miss',
          'is-finalist',
          'is-dimmed',
          'is-tense-tremble',
          'is-tense-peek-open',
          'is-tense-peek-snap'
        );
      }
    });
  }

  function runShuffleAnimation({ playAudio = true, onComplete } = {}) {
    if (!mounted || !gridEl) {
      if (onComplete) onComplete();
      return;
    }

    if (cards.length <= 1) {
      if (playAudio) soundEngine?.playCardShuffle?.();
      if (onComplete) onComplete();
      return;
    }

    const boardRect = gridEl.getBoundingClientRect();
    const centerX = boardRect.left + boardRect.width / 2;
    const centerY = boardRect.top + boardRect.height / 2;

    if (playAudio) {
      soundEngine?.playCardShuffle?.();
    }

    setPrompt('Embaralhando as cartas...');

    // Snapshot initial deltas to grid center before transforms move elements
    const centerOffsets = cards.map((card) => {
      if (!card.el) return { dx: 0, dy: 0 };
      const rect = card.el.getBoundingClientRect();
      return {
        dx: centerX - (rect.left + rect.width / 2),
        dy: centerY - (rect.top + rect.height / 2),
      };
    });

    // Phase 1: Gather cards neatly to the center with fanned rotation
    cards.forEach((card, i) => {
      if (!card.el) return;
      const { dx, dy } = centerOffsets[i];
      const fanAngle = ((i - (cards.length - 1) / 2) * 2.4).toFixed(2);
      card.el.classList.add('is-shuffling');
      card.el.style.transition = 'transform 260ms cubic-bezier(0.32, 0, 0.24, 1)';
      card.el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${fanAngle}deg) scale(0.92)`;
    });

    // Phase 2: Quick lively deck crossover jitter at the center
    safeTimeout(() => {
      cards.forEach((card, i) => {
        if (!card.el) return;
        const { dx, dy } = centerOffsets[i];
        const shiftX = i % 2 === 0 ? -26 : 26;
        const shiftY = i % 3 === 0 ? -8 : 8;
        const rot = i % 2 === 0 ? -6 : 6;
        card.el.style.transition = 'transform 160ms ease-in-out';
        card.el.style.transform = `translate3d(${(dx + shiftX).toFixed(1)}px, ${(dy + shiftY).toFixed(1)}px, 0) rotate(${rot}deg) scale(0.94)`;
      });
    }, 260);

    // Phase 3: Fan back out smoothly to grid slots
    safeTimeout(() => {
      cards.forEach((card, i) => {
        if (!card.el) return;
        const delay = i * 18;
        card.el.style.transition = `transform 300ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`;
        card.el.style.transform = 'translate3d(0, 0, 0) rotate(0deg) scale(1)';
      });

      const totalOutMs = 320 + cards.length * 18;
      safeTimeout(() => {
        cards.forEach((card) => {
          if (!card.el) return;
          card.el.classList.remove('is-shuffling');
          card.el.style.transition = '';
          card.el.style.transform = '';
        });
        setPrompt(isPrizesLayer() ? 'Qual número revela o prêmio?' : 'Qual número o time escolhe?');
        if (onComplete) onComplete();
      }, totalOutMs);
    }, 430);
  }

  function commitCardFlip(card, { slowFlip = false } = {}) {
    if (!mounted || !card || card.flipped) {
      setBusy(false);
      return;
    }

    const pool = readItems();
    activeItems = pool;
    if (pool.length === 0) {
      setBusy(false);
      rebuildGrid([]);
      return;
    }

    // Exact 1/N uniform draw across the ENTIRE active list — populated ONLY when the real flip begins!
    const winIdx = pickFairIndex(pool.length);
    const winItem = pool[winIdx];
    const winColor = getItemColor(winIdx);

    card.flipped = true;
    card.item = winItem;
    card.color = winColor;

    clearSpotlightClasses();

    if (card.el) {
      const nameEl = card.el.querySelector('.mcard-revealed-name');
      const accentEl = card.el.querySelector('.mcard-front-accent');
      if (nameEl) {
        nameEl.textContent = winItem;
        nameEl.dataset.size = getTextSizeClass(winItem);
      }
      if (accentEl) {
        accentEl.style.backgroundColor = winColor;
      }
      card.el.classList.toggle('is-tense-slow-flip', Boolean(slowFlip));
      card.el.classList.add('is-flipped');
      card.el.setAttribute('aria-label', `Carta ${card.numberLabel}: ${winItem}`);
    }

    soundEngine?.playCardFlip?.();
    setPrompt(`Carta ${card.numberLabel} revelada!`, false);

    safeTimeout(() => {
      lastWinnerTimestamp = performance.now();
      prevItemsLength = activeItems.length;
      setBusy(false);
      if (typeof onWinner === 'function') {
        onWinner({
          item: winItem,
          color: winColor,
          gameId: 'cards',
          gameName: 'Cartas Misteriosas',
        });
      }
    }, slowFlip ? 880 : REVEAL_HOLD_MS);
  }

  function revealCardWithTease(card) {
    if (!mounted || !card || card.flipped) {
      setBusy(false);
      return;
    }

    const pool = readItems();
    activeItems = pool;
    if (pool.length === 0) {
      setBusy(false);
      rebuildGrid([]);
      return;
    }

    clearSpotlightClasses();

    // Ensure front face text stays completely blank during the tease so nothing can spoil the winner
    if (card.el) {
      const nameEl = card.el.querySelector('.mcard-revealed-name');
      if (nameEl) nameEl.textContent = '';
    }

    // Randomly choose one of 2 playful reveal teases (~1.15s - 1.45s before the real 180° flip)
    const teaseVariant = pickFairIndex(2);

    if (teaseVariant === 0) {
      // Variant A: Tremor de Suspense + Virada Lenta
      if (card.el) card.el.classList.add('is-tense-tremble');
      setPrompt(`⚡ SEGURA A EMOÇÃO... #${card.numberLabel}`, true);
      soundEngine?.playTenseHeartbeat?.(0.65);
      soundEngine?.playTenseRiser?.(1.25);

      safeTimeout(() => {
        soundEngine?.playTenseHeartbeat?.(0.85);
      }, 420);

      safeTimeout(() => {
        soundEngine?.playTenseHeartbeat?.(1.0);
      }, 820);

      safeTimeout(() => {
        commitCardFlip(card, { slowFlip: true });
      }, 1220);
      return;
    }

    // Variant B: Espiadinha (Micro-Peek Tease to ~42° -> snap back to 0° -> pause -> real 180° flip!)
    if (card.el) card.el.classList.add('is-tense-peek-open');
    setPrompt(`⚡ DANDO UMA ESPIADINHA NA #${card.numberLabel}...`, true);
    soundEngine?.playTenseRiser?.(0.55);
    soundEngine?.playTenseHeartbeat?.(0.72);

    safeTimeout(() => {
      if (card.el) {
        card.el.classList.remove('is-tense-peek-open');
        card.el.classList.add('is-tense-peek-snap');
      }
      soundEngine?.playTenseFakeout?.();
      setPrompt('⚡ OPA! CALMA AÍ...', true);
    }, 560);

    safeTimeout(() => {
      soundEngine?.playTenseHeartbeat?.(1.0);
    }, 920);

    safeTimeout(() => {
      commitCardFlip(card, { slowFlip: true });
    }, 1180);
  }

  function revealCard(card, isTense = false) {
    if (isTense && activeItems.length >= 2) {
      revealCardWithTease(card);
    } else {
      commitCardFlip(card, { slowFlip: false });
    }
  }

  function handleAudiencePick(cardIndex) {
    if (!mounted || isBusy) return;
    const card = cards[cardIndex];
    if (!card || card.flipped) return;

    const pool = readItems();
    activeItems = pool;
    if (pool.length === 0) {
      rebuildGrid([]);
      return;
    }

    const isTense = Boolean(store?.getTenseMode?.());

    soundEngine?.unlock?.();
    clearAllTimers();
    clearSpotlightClasses();
    setBusy(true);
    revealCard(card, isTense);
  }

  function buildRandomHops(faceDown, count, endCard, avoidFirst = null) {
    const seq = [];
    let lastCard = avoidFirst;
    for (let i = 0; i < count - 1; i += 1) {
      let candidate;
      let guard = 0;
      do {
        candidate = faceDown[pickFairIndex(faceDown.length)];
        guard += 1;
      } while (
        guard < 14 &&
        (candidate === lastCard || (i === count - 2 && endCard && candidate === endCard))
      );
      seq.push(candidate);
      lastCard = candidate;
    }
    if (endCard) seq.push(endCard);
    return seq;
  }

  function runTenseSpotlightDraw(faceDown) {
    if (faceDown.length === 1) {
      const onlyCard = faceDown[0];
      if (onlyCard.el) onlyCard.el.classList.add('is-spotlight');
      soundEngine?.playCardSpotlight?.();
      setPrompt(`⚡ ABRINDO CARTA #${onlyCard.numberLabel}...`, true);
      safeTimeout(() => {
        revealCardWithTease(onlyCard);
      }, 340);
      return;
    }

    const targetCard = faceDown[pickFairIndex(faceDown.length)];
    const otherCards = faceDown.filter((c) => c !== targetCard);
    const scriptIndex = pickFairIndex(3);

    if (scriptIndex === 0) {
      // Script 1: Falsa Parada + Salto Surpresa (~5.2s)
      const decoyCard = otherCards[pickFairIndex(otherCards.length)];
      const firstHops = buildRandomHops(faceDown, Math.min(15, Math.max(11, faceDown.length + 3)), decoyCard);
      const secondHops = buildRandomHops(
        faceDown,
        Math.min(14, Math.max(10, faceDown.length + 2)),
        targetCard,
        decoyCard
      );

      // Phase A: Decelerate onto decoy (~2.05s)
      const rawA = firstHops.map((_, i) => {
        const t = i / Math.max(1, firstHops.length - 1);
        return 58 + t * t * 240;
      });
      const scaleA = 2050 / rawA.reduce((a, b) => a + b, 0);

      setPrompt('⚡ ESCOLHENDO UMA CARTA...', true);

      let elapsed = 0;
      firstHops.forEach((card, idx) => {
        safeTimeout(() => {
          clearSpotlightClasses();
          if (card.el) card.el.classList.add('is-spotlight');
          soundEngine?.playCardSpotlight?.();

          if (idx === firstHops.length - 1) {
            // Phase B: Fake stop on decoy for ~0.68s!
            if (card.el) card.el.classList.add('is-tense-lock');
            setPrompt(`⚡ SERÁ A #${decoyCard.numberLabel}?!`, true);
            soundEngine?.playTenseHeartbeat?.(0.76);

            safeTimeout(() => {
              soundEngine?.playTenseHeartbeat?.(0.95);
            }, 330);

            // Phase C: Jump away + second sprint onto the real card (~2.25s)
            safeTimeout(() => {
              clearSpotlightClasses();
              if (decoyCard.el) decoyCard.el.classList.add('is-fakeout-miss');
              soundEngine?.playTenseFakeout?.();
              setPrompt('⚡ OPA! FUGIU! SEGURA AÍ!', true);

              const rawB = secondHops.map((_, j) => {
                const t = j / Math.max(1, secondHops.length - 1);
                return 64 + t * t * 230;
              });
              const scaleB = 2200 / rawB.reduce((a, b) => a + b, 0);

              let elapsedB = 90;
              secondHops.forEach((c2, j) => {
                safeTimeout(() => {
                  clearSpotlightClasses();
                  if (c2.el) c2.el.classList.add('is-spotlight');
                  soundEngine?.playCardSpotlight?.();

                  if (j === secondHops.length - 1) {
                    setPrompt(`⚡ CARTA #${targetCard.numberLabel} ESCOLHIDA!`, true);
                    safeTimeout(() => {
                      revealCardWithTease(targetCard);
                    }, 240);
                  }
                }, Math.round(elapsedB));
                elapsedB += rawB[j] * scaleB;
              });
            }, 680);
          }
        }, Math.round(elapsed));
        elapsed += rawA[idx] * scaleA;
      });
      return;
    }

    if (scriptIndex === 1) {
      // Script 2: Duelo Ping-Pong de 2 Finalistas (~5.3s)
      const rivalCard = otherCards[pickFairIndex(otherCards.length)];
      const introHops = buildRandomHops(faceDown, Math.min(16, Math.max(12, faceDown.length + 4)), rivalCard);
      const rawIntro = introHops.map((_, i) => 62 + (i / Math.max(1, introHops.length - 1)) * 70);
      const scaleIntro = 1750 / rawIntro.reduce((a, b) => a + b, 0);

      setPrompt('⚡ FILTRANDO OS FINALISTAS...', true);

      let elapsed = 0;
      introHops.forEach((card, idx) => {
        safeTimeout(() => {
          clearSpotlightClasses();
          if (card.el) card.el.classList.add('is-spotlight');
          soundEngine?.playCardSpotlight?.();

          if (idx === introHops.length - 1) {
            // Lock onto 2 finalists and dim all others
            const pairNums = [targetCard.numberLabel, rivalCard.numberLabel].sort();
            setPrompt(`⚡ DUELO FINAL! #${pairNums[0]} vs #${pairNums[1]}`, true);
            soundEngine?.playTenseRiser?.(2.9);

            cards.forEach((c) => {
              if (!c.el) return;
              c.el.classList.remove('is-spotlight');
              if (c === targetCard || c === rivalCard) {
                c.el.classList.add('is-finalist');
              } else {
                c.el.classList.add('is-dimmed');
              }
            });

            // 10 bounces alternating rival -> target -> ... -> target
            const bounces = 10;
            const pingSeq = [];
            for (let b = 0; b < bounces; b += 1) {
              // Last index (bounces - 1 = 9, odd) MUST be targetCard
              const isTargetTurn = (bounces - 1 - b) % 2 === 0;
              pingSeq.push(isTargetTurn ? targetCard : rivalCard);
            }

            const rawPing = pingSeq.map((_, b) => {
              const t = b / Math.max(1, pingSeq.length - 1);
              return 135 + t * t * 340;
            });
            const scalePing = 2950 / rawPing.reduce((a, b) => a + b, 0);

            let pingElapsed = 380;
            pingSeq.forEach((pCard, b) => {
              safeTimeout(() => {
                if (targetCard.el) targetCard.el.classList.remove('is-spotlight');
                if (rivalCard.el) rivalCard.el.classList.remove('is-spotlight');
                if (pCard.el) pCard.el.classList.add('is-spotlight');

                const intensity = 0.45 + (b / Math.max(1, pingSeq.length - 1)) * 0.55;
                soundEngine?.playTenseHeartbeat?.(intensity);
                soundEngine?.playCardSpotlight?.();

                if (b === pingSeq.length - 1) {
                  setPrompt(`⚡ VENCEU O DUELO: #${targetCard.numberLabel}!`, true);
                  safeTimeout(() => {
                    revealCardWithTease(targetCard);
                  }, 260);
                }
              }, Math.round(pingElapsed));
              pingElapsed += rawPing[b] * scalePing;
            });
          }
        }, Math.round(elapsed));
        elapsed += rawIntro[idx] * scaleIntro;
      });
      return;
    }

    // Script 3: Acelera / Freia Errático (~5.1s)
    const erraticPhases = [
      { count: 4, minMs: 185, maxMs: 255, label: '⚡ QUASE PARANDO...', sfx: 'heartbeat', intensity: 0.52 },
      { count: 6, minMs: 56, maxMs: 76, label: '⚡ ACELEROU!', sfx: 'rewind' },
      { count: 4, minMs: 235, maxMs: 325, label: '⚡ VAI PARAR?!', sfx: 'heartbeat', intensity: 0.78 },
      { count: 5, minMs: 62, maxMs: 88, label: '⚡ MUDOU DE IDEIA!', sfx: 'fakeout' },
      { count: 4, minMs: 215, maxMs: 350, label: '⚡ TRAVANDO...', sfx: 'heartbeat', intensity: 0.96 },
    ];
    const totalSteps = erraticPhases.reduce((acc, ph) => acc + ph.count, 0);
    const erraticSeq = buildRandomHops(faceDown, totalSteps, targetCard);

    const stepPlan = [];
    let cursor = 0;
    erraticPhases.forEach((ph) => {
      for (let k = 0; k < ph.count; k += 1) {
        const t = ph.count > 1 ? k / (ph.count - 1) : 1;
        stepPlan.push({
          card: erraticSeq[cursor],
          delay: ph.minMs + t * (ph.maxMs - ph.minMs),
          isPhaseStart: k === 0,
          label: ph.label,
          sfx: ph.sfx,
          intensity: ph.intensity,
        });
        cursor += 1;
      }
    });

    const totalRaw = stepPlan.reduce((sum, s) => sum + s.delay, 0);
    const scaleErratic = 5050 / totalRaw;

    setPrompt('⚡ SORTEIO TENSO...', true);

    let elapsed = 0;
    stepPlan.forEach((step, idx) => {
      safeTimeout(() => {
        clearSpotlightClasses();
        if (step.card.el) step.card.el.classList.add('is-spotlight');
        soundEngine?.playCardSpotlight?.();

        if (step.isPhaseStart) {
          setPrompt(step.label, true);
          if (step.sfx === 'rewind') soundEngine?.playTenseRewind?.();
          else if (step.sfx === 'fakeout') soundEngine?.playTenseFakeout?.();
          else if (step.sfx === 'heartbeat') soundEngine?.playTenseHeartbeat?.(step.intensity || 0.7);
        } else if (step.sfx === 'heartbeat' && idx === stepPlan.length - 2) {
          soundEngine?.playTenseHeartbeat?.(0.95);
        }

        if (idx === stepPlan.length - 1) {
          setPrompt(`⚡ TRAVOU NA #${targetCard.numberLabel}!`, true);
          safeTimeout(() => {
            revealCardWithTease(targetCard);
          }, 240);
        }
      }, Math.round(elapsed));
      elapsed += step.delay * scaleErratic;
    });
  }

  function runSpotlightDraw(isTense = false) {
    const faceDown = cards.filter((c) => !c.flipped);
    if (faceDown.length === 0) {
      setBusy(false);
      return;
    }

    if (isTense && activeItems.length >= 2) {
      runTenseSpotlightDraw(faceDown);
      return;
    }

    if (faceDown.length === 1) {
      const onlyCard = faceDown[0];
      if (onlyCard.el) onlyCard.el.classList.add('is-spotlight');
      soundEngine?.playCardSpotlight?.();
      setPrompt(`Abrindo carta ${onlyCard.numberLabel}...`);
      safeTimeout(() => {
        revealCard(onlyCard, false);
      }, 360);
      return;
    }

    const targetCard = faceDown[pickFairIndex(faceDown.length)];
    const totalHops = Math.min(20, Math.max(14, faceDown.length + 7));

    // Build hop sequence ensuring no immediate repeat and landing exactly on targetCard
    const sequence = buildRandomHops(faceDown, totalHops, targetCard);

    // Build decelerating schedule (~2.2s total)
    const rawIntervals = [];
    let sum = 0;
    for (let i = 0; i < sequence.length; i += 1) {
      const t = i / (sequence.length - 1);
      const delay = 52 + (t * t * 235);
      rawIntervals.push(delay);
      sum += delay;
    }
    const scale = 2150 / sum;

    setPrompt('Escolhendo uma carta...');

    let elapsed = 0;
    sequence.forEach((card, stepIdx) => {
      safeTimeout(() => {
        clearSpotlightClasses();
        if (card.el) card.el.classList.add('is-spotlight');
        soundEngine?.playCardSpotlight?.();

        if (stepIdx === sequence.length - 1) {
          setPrompt(`Carta ${card.numberLabel} selecionada!`);
          safeTimeout(() => {
            revealCard(card, false);
          }, 220);
        }
      }, Math.round(elapsed));
      elapsed += rawIntervals[stepIdx] * scale;
    });
  }

  function startSpotlight() {
    if (!mounted || isBusy) return;
    activeItems = readItems();
    if (activeItems.length === 0) {
      rebuildGrid([]);
      return;
    }

    const isTense = Boolean(store?.getTenseMode?.());

    soundEngine?.unlock?.();
    clearAllTimers();
    setBusy(true);

    const hasFaceDown = cards.some((c) => !c.flipped);
    const desiredCount = Math.min(activeItems.length, MAX_CARDS);

    if (!hasFaceDown || needsGridResync || cards.length !== desiredCount) {
      rebuildGrid(activeItems);
      setBusy(true);
      runShuffleAnimation({
        playAudio: true,
        onComplete: () => {
          runSpotlightDraw(isTense);
        },
      });
      return;
    }

    runSpotlightDraw(isTense);
  }

  function handleShuffleRound() {
    if (!mounted || isBusy) return;
    activeItems = readItems();
    if (activeItems.length === 0) {
      rebuildGrid([]);
      return;
    }

    soundEngine?.unlock?.();
    clearAllTimers();
    clearSpotlightClasses();
    setBusy(true);

    rebuildGrid(activeItems);
    setBusy(true);
    runShuffleAnimation({
      playAudio: true,
      onComplete: () => {
        setBusy(false);
        syncControlStates();
      },
    });
  }

  function resize() {
    if (!mounted || !boardEl || !gridEl) return;
    const count = cards.length;
    if (count === 0) return;

    const rect = boardEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    let cols = getGridColumns(count);
    if (window.innerWidth <= 540 && cols > 2) cols = 2;
    else if (window.innerWidth <= 780 && cols > 3) cols = 3;

    const rows = Math.ceil(count / cols);
    const gap = Math.max(10, Math.min(18, Math.round(rect.width * 0.014)));
    const availH = Math.max(160, rect.height - 26);

    if (count >= 3) {
      const rowH = Math.max(104, Math.floor((availH - gap * (rows - 1)) / rows));
      gridEl.style.gridAutoRows = `${rowH}px`;
    } else {
      gridEl.style.gridAutoRows = '';
    }
  }

  function mount() {
    if (mounted || !container) return;
    mounted = true;
    isBusy = false;
    needsGridResync = false;

    container.innerHTML = `
      <div class="cards-stage">
        <div class="cards-header" aria-live="polite">
          <div class="cards-prompt-group">
            <span class="cards-prompt-icon" aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="14" height="18" rx="2"></rect>
                <path d="M7 2h12a2 2 0 0 1 2 2v14"></path>
              </svg>
            </span>
            <span class="cards-prompt-text">Qual número o time escolhe?</span>
          </div>
          <span class="cards-pool-badge">0 itens ativos</span>
        </div>

        <div class="cards-board">
          <div class="cards-grid" data-cols="4"></div>

          <div class="cards-empty" hidden>
            <div class="cards-empty-icon" aria-hidden="true">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="14" height="18" rx="2"></rect>
                <path d="M7 2h12a2 2 0 0 1 2 2v14"></path>
              </svg>
            </div>
            <h3 class="cards-empty-title">Mesa vazia — adicione participantes!</h3>
            <p class="cards-empty-desc">
              Cole uma lista ou selecione um preset no painel lateral para distribuir as Cartas Misteriosas no telão.
            </p>
          </div>
        </div>

        <div class="cards-controls">
          <button type="button" class="cards-btn cards-btn-primary" data-action="spotlight">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
            </svg>
            <span class="cards-btn-text">Sortear Carta</span>
            <span class="cards-btn-kbd">Espaço</span>
          </button>

          <button type="button" class="cards-btn cards-btn-secondary" data-action="shuffle">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="16 3 21 3 21 8"></polyline>
              <line x1="4" y1="20" x2="21" y2="3"></line>
              <polyline points="21 16 21 21 16 21"></polyline>
              <line x1="15" y1="15" x2="21" y2="21"></line>
              <line x1="4" y1="4" x2="9" y2="9"></line>
            </svg>
            <span>Embaralhar</span>
          </button>

          <button type="button" class="cards-btn cards-btn-accent" data-action="new-round" hidden>
            <span>Nova Rodada</span>
          </button>
        </div>
      </div>
    `;

    headerEl = container.querySelector('.cards-header');
    promptTextEl = container.querySelector('.cards-prompt-text');
    poolBadgeEl = container.querySelector('.cards-pool-badge');
    boardEl = container.querySelector('.cards-board');
    gridEl = container.querySelector('.cards-grid');
    emptyEl = container.querySelector('.cards-empty');
    spotlightBtnEl = container.querySelector('[data-action="spotlight"]');
    shuffleBtnEl = container.querySelector('[data-action="shuffle"]');
    newRoundBtnEl = container.querySelector('[data-action="new-round"]');

    if (spotlightBtnEl) spotlightBtnEl.addEventListener('click', startSpotlight);
    if (shuffleBtnEl) shuffleBtnEl.addEventListener('click', handleShuffleRound);
    if (newRoundBtnEl) newRoundBtnEl.addEventListener('click', handleShuffleRound);

    if (typeof ResizeObserver !== 'undefined' && boardEl) {
      resizeObserver = new ResizeObserver(() => resize());
      resizeObserver.observe(boardEl);
    }

    rebuildGrid(readItems());
  }

  function unmount() {
    if (!mounted) return;
    mounted = false;
    clearAllTimers();

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }

    if (spotlightBtnEl) spotlightBtnEl.removeEventListener('click', startSpotlight);
    if (shuffleBtnEl) shuffleBtnEl.removeEventListener('click', handleShuffleRound);
    if (newRoundBtnEl) newRoundBtnEl.removeEventListener('click', handleShuffleRound);

    if (isBusy) {
      isBusy = false;
      if (typeof onBusyChange === 'function') {
        onBusyChange(false);
      }
    }

    cards = [];
    if (container) {
      container.innerHTML = '';
    }
  }

  function triggerAction() {
    startSpotlight();
  }

  function onItemsChange(items) {
    if (!mounted) return;
    const nextList = Array.isArray(items)
      ? items.filter((s) => typeof s === 'string' && s.trim().length > 0)
      : readItems();

    const anyFlipped = cards.some((c) => c.flipped);
    const justAutoRemoved =
      anyFlipped &&
      performance.now() - lastWinnerTimestamp < 900 &&
      nextList.length === prevItemsLength - 1;

    activeItems = nextList;

    if (justAutoRemoved) {
      // Keep the just-revealed card visible on stage behind the Winner Modal
      needsGridResync = true;
      updateHeaderBadges();
      syncControlStates();
      return;
    }

    if (isBusy) {
      needsGridResync = true;
      return;
    }

    rebuildGrid(nextList);
  }

  return {
    mount,
    unmount,
    triggerAction,
    onItemsChange,
    resize,
  };
}
