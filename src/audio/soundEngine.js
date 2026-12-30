/**
 * Imediato Sorteios — Procedural Web Audio Engine
 * Zero external audio assets. All SFX and background tracks are synthesized
 * in real time via Web Audio API with a master DynamicsCompressorNode limiter
 * and Chris Wilson's Lookahead Scheduler for drift-free background music.
 */

const VALID_TRACKS = new Set(['off', 'lounge', 'gameshow', 'lofi']);

const TRACK_CONFIG = {
  lounge: { bpm: 112, swing: 0.04, gain: 0.36 },
  gameshow: { bpm: 124, swing: 0.0, gain: 0.34 },
  lofi: { bpm: 78, swing: 0.12, gain: 0.38 },
};

// Lookahead Scheduler constants (Chris Wilson pattern)
const SCHEDULER_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.1;
const PHRASE_STEPS = 64; // 4 bars x 16 sixteenth notes

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Harmonic progressions (MIDI notes) for the 4-bar phrases
const LOUNGE_BARS = [
  { root: 36, fifth: 43, approach: 35, chord: [60, 64, 67, 71] }, // Cmaj7
  { root: 33, fifth: 40, approach: 38, chord: [57, 60, 64, 67] }, // Am7
  { root: 41, fifth: 48, approach: 40, chord: [53, 57, 60, 64] }, // Fmaj7
  { root: 31, fifth: 38, approach: 35, chord: [55, 59, 62, 64] }, // G6
];

const GAMESHOW_BARS = [
  { root: 36, arp: [60, 64, 67, 72, 74, 72, 67, 64], chord: [60, 64, 67, 74] }, // Cmaj9
  { root: 43, arp: [59, 62, 67, 71, 74, 71, 67, 62], chord: [59, 62, 67, 71] }, // G/B
  { root: 33, arp: [57, 60, 64, 67, 72, 67, 64, 60], chord: [57, 60, 64, 67] }, // Am7
  { root: 41, altRoot: 43, arp: [57, 60, 65, 69, 62, 67, 71, 74], chord: [53, 57, 60, 64] }, // F -> G
];

const LOFI_BARS = [
  { bass: 29, chord: [53, 57, 60, 64, 67], melody: [76, null, 72, 74] }, // Fmaj9
  { bass: 28, chord: [52, 55, 59, 62, 67], melody: [71, null, 74, null] }, // Em7
  { bass: 38, chord: [50, 53, 57, 60, 64], melody: [72, 69, null, 72] }, // Dm9
  { bass: 36, chord: [48, 52, 55, 59, 62], melody: [71, null, 67, null] }, // Cmaj9
];

export class SoundEngine {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._muteGain = null;
    this._compressor = null;
    this._sfxBus = null;
    this._musicDuckGain = null;
    this._musicMasterGain = null;
    this._activeTrackBus = null;
    this._noiseBuffer = null;

    this._volume = 0.75;
    this._muted = false;
    this._track = 'off';

    // Lookahead scheduler state
    this._schedulerTimer = null;
    this._nextNoteTime = 0;
    this._currentStep = 0;

    // Anti-overload throttles (in AudioContext seconds)
    this._lastPegTickTime = -1;
    this._lastSlotTickTime = -1;
    this._lastBoostTime = -1;
    this._lastSpotlightTime = -1;
    this._lastHeartbeatTime = -1;
    this._spotlightStep = 0;
  }

  /**
   * Safely creates/resumes AudioContext on first user gesture.
   * Idempotent and never throws if Web Audio API is unavailable.
   */
  unlock() {
    try {
      if (!this._ctx) {
        const AudioCtx =
          typeof window !== 'undefined'
            ? window.AudioContext || window.webkitAudioContext
            : typeof globalThis !== 'undefined'
              ? globalThis.AudioContext || globalThis.webkitAudioContext
              : null;

        if (!AudioCtx) return false;

        const ctx = new AudioCtx();
        this._ctx = ctx;
        this._buildAudioGraph(ctx);
      }

      if (this._ctx.state === 'suspended') {
        const resumePromise = this._ctx.resume();
        if (resumePromise && typeof resumePromise.then === 'function') {
          resumePromise
            .then(() => {
              if (this._track !== 'off' && !this._schedulerTimer) {
                this._startScheduler();
              }
            })
            .catch(() => {});
        }
      } else if (this._track !== 'off' && !this._schedulerTimer) {
        this._startScheduler();
      }

      return true;
    } catch {
      return false;
    }
  }

  _buildAudioGraph(ctx) {
    // Master output stages:
    // [music / sfx] -> DynamicsCompressorNode -> masterGain -> muteGain -> destination
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, ctx.currentTime);
    compressor.knee.setValueAtTime(14, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.15, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this._volume, ctx.currentTime);

    const muteGain = ctx.createGain();
    muteGain.gain.setValueAtTime(this._muted ? 0 : 1, ctx.currentTime);

    const sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime(0.95, ctx.currentTime);

    const musicDuckGain = ctx.createGain();
    musicDuckGain.gain.setValueAtTime(1.0, ctx.currentTime);

    const musicMasterGain = ctx.createGain();
    musicMasterGain.gain.setValueAtTime(1.0, ctx.currentTime);

    musicMasterGain.connect(musicDuckGain);
    musicDuckGain.connect(compressor);
    sfxBus.connect(compressor);

    compressor.connect(masterGain);
    masterGain.connect(muteGain);
    muteGain.connect(ctx.destination);

    this._compressor = compressor;
    this._masterGain = masterGain;
    this._muteGain = muteGain;
    this._sfxBus = sfxBus;
    this._musicDuckGain = musicDuckGain;
    this._musicMasterGain = musicMasterGain;

    // Pre-generate 2 seconds of white noise once to avoid GC pauses during rapid ticks
    const sampleRate = ctx.sampleRate || 44100;
    const bufferLength = Math.floor(sampleRate * 2);
    const noiseBuffer = ctx.createBuffer(1, bufferLength, sampleRate);
    const channelData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferLength; i++) {
      channelData[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = noiseBuffer;
  }

  _ensureReadyForSfx() {
    if (!this._ctx) {
      this.unlock();
    }
    if (!this._ctx || !this._sfxBus) return null;
    if (this._ctx.state === 'suspended') {
      try {
        this._ctx.resume().catch(() => {});
      } catch {
        // Ignore autoplay restrictions
      }
    }
    return this._ctx;
  }

  /**
   * Sets master volume smoothly (0.0 to 1.0).
   */
  setVolume(v) {
    const next = clamp(v, 0, 1);
    this._volume = next;
    if (this._ctx && this._masterGain) {
      const now = this._ctx.currentTime;
      this._masterGain.gain.setTargetAtTime(next, now, 0.015);
    }
  }

  getVolume() {
    return this._volume;
  }

  /**
   * Instant, click-free mute/unmute.
   */
  setMuted(bool) {
    const next = Boolean(bool);
    this._muted = next;
    if (this._ctx && this._muteGain) {
      const now = this._ctx.currentTime;
      this._muteGain.gain.cancelScheduledValues(now);
      this._muteGain.gain.setTargetAtTime(next ? 0 : 1, now, 0.008);
    }
  }

  isMuted() {
    return this._muted;
  }

  /**
   * Selects background music track: 'off' | 'lounge' | 'gameshow' | 'lofi'
   */
  setTrack(trackId) {
    const normalized = VALID_TRACKS.has(trackId) ? trackId : 'off';
    if (normalized === this._track) {
      if (normalized !== 'off' && this._ctx && !this._schedulerTimer) {
        this._startScheduler();
      }
      return;
    }

    this._track = normalized;

    if (normalized === 'off') {
      this._stopScheduler();
      return;
    }

    if (!this._ctx) {
      this.unlock();
    }

    if (this._ctx) {
      this._stopScheduler();
      this._startScheduler();
    }
  }

  getTrack() {
    return this._track;
  }

  /**
   * Smoothly ducks background music to ~20% for durationSec, then fades back over 1.0s.
   */
  duckMusic(durationSec = 2.2) {
    if (!this._ctx || !this._musicDuckGain) return;

    const ctx = this._ctx;
    const now = ctx.currentTime;
    const hold = Math.max(0.15, Number.isFinite(Number(durationSec)) ? Number(durationSec) : 2.2);
    const param = this._musicDuckGain.gain;
    const currentVal = clamp(param.value, 0.001, 1.0);

    param.cancelScheduledValues(now);
    param.setValueAtTime(currentVal, now);
    param.linearRampToValueAtTime(0.2, now + 0.06);
    param.setValueAtTime(0.2, now + hold);
    param.linearRampToValueAtTime(1.0, now + hold + 1.0);
  }

  // =========================================================================
  // BACKGROUND MUSIC — CHRIS WILSON LOOKAHEAD SCHEDULER
  // =========================================================================

  _startScheduler() {
    if (!this._ctx || !this._musicMasterGain || this._track === 'off') return;
    if (this._schedulerTimer) {
      clearInterval(this._schedulerTimer);
      this._schedulerTimer = null;
    }

    const ctx = this._ctx;
    const now = ctx.currentTime;
    const cfg = TRACK_CONFIG[this._track];
    if (!cfg) return;

    // Dedicated per-session bus allows smooth fade-in and click-free crossfade out
    const trackBus = ctx.createGain();
    trackBus.gain.setValueAtTime(0.0001, now);
    trackBus.gain.linearRampToValueAtTime(cfg.gain, now + 0.25);
    trackBus.connect(this._musicMasterGain);
    this._activeTrackBus = trackBus;

    this._currentStep = 0;
    this._nextNoteTime = now + 0.06;

    this._schedulerTimer = setInterval(() => this._schedulerTick(), SCHEDULER_INTERVAL_MS);
    this._schedulerTick();
  }

  _stopScheduler() {
    if (this._schedulerTimer) {
      clearInterval(this._schedulerTimer);
      this._schedulerTimer = null;
    }

    if (this._activeTrackBus && this._ctx) {
      const bus = this._activeTrackBus;
      this._activeTrackBus = null;
      const now = this._ctx.currentTime;
      try {
        const cur = clamp(bus.gain.value, 0.0001, 1.0);
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(cur, now);
        bus.gain.linearRampToValueAtTime(0.0001, now + 0.16);
        setTimeout(() => {
          try {
            bus.disconnect();
          } catch {
            // Already disconnected
          }
        }, 220);
      } catch {
        // Ignore teardown issues
      }
    }
  }

  _schedulerTick() {
    if (!this._ctx || !this._activeTrackBus || this._track === 'off') return;
    if (this._ctx.state !== 'running') return;

    const ctx = this._ctx;
    const cfg = TRACK_CONFIG[this._track];
    if (!cfg) return;

    const secPer16th = 60 / cfg.bpm / 4;

    // Guard against browser background-tab throttling causing a burst of old notes
    if (this._nextNoteTime < ctx.currentTime - 0.15) {
      this._nextNoteTime = ctx.currentTime + 0.05;
    }

    while (this._nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const swingOffset = this._currentStep % 2 === 1 ? secPer16th * cfg.swing : 0;
      const scheduleTime = this._nextNoteTime + swingOffset;

      this._scheduleMusicStep(this._track, this._currentStep, scheduleTime, secPer16th, this._activeTrackBus);

      this._nextNoteTime += secPer16th;
      this._currentStep = (this._currentStep + 1) % PHRASE_STEPS;
    }
  }

  _scheduleMusicStep(trackId, step, time, stepDur, bus) {
    if (trackId === 'lounge') {
      this._scheduleLoungeStep(step, time, stepDur, bus);
    } else if (trackId === 'gameshow') {
      this._scheduleGameShowStep(step, time, stepDur, bus);
    } else if (trackId === 'lofi') {
      this._scheduleLofiStep(step, time, stepDur, bus);
    }
  }

  // --- Track 1: Upbeat Lounge (112 BPM) ---
  _scheduleLoungeStep(step, time, stepDur, bus) {
    const barIndex = Math.floor(step / 16) % LOUNGE_BARS.length;
    const beatStep = step % 16;
    const bar = LOUNGE_BARS[barIndex];

    // Warm filtered pad on bar downbeat
    if (beatStep === 0) {
      this._synthPadChord(bar.chord, time, stepDur * 15.5, {
        bus,
        wave: 'triangle',
        cutoff: 680,
        attack: 0.09,
        release: 0.35,
        gain: 0.17,
      });
    }

    // Subtle syncopated Rhodes-style comp chord
    if (beatStep === 6 || beatStep === 10) {
      this._synthPadChord(bar.chord, time, stepDur * 2.2, {
        bus,
        wave: 'sine',
        cutoff: 950,
        attack: 0.015,
        release: 0.18,
        gain: beatStep === 6 ? 0.11 : 0.08,
      });
    }

    // Syncopated triangle bass
    if (beatStep === 0 || beatStep === 3 || beatStep === 6 || beatStep === 10 || beatStep === 12 || beatStep === 14) {
      let note = bar.root;
      if (beatStep === 6 || beatStep === 12) note = bar.fifth;
      else if (beatStep === 10) note = bar.root + 12;
      else if (beatStep === 14) note = bar.approach;

      const dur = beatStep === 0 || beatStep === 6 ? stepDur * 2.4 : stepDur * 1.6;
      this._synthWarmBass(midiToFreq(note), time, dur, {
        bus,
        wave: 'triangle',
        cutoff: 380,
        gain: beatStep === 0 ? 0.34 : 0.26,
      });
    }

    // Soft warm kick
    if (beatStep === 0 || beatStep === 8) {
      this._synthKick(time, bus, { startFreq: 96, endFreq: 44, dur: 0.12, gain: 0.28 });
    }

    // Gentle brushed rim/shaker pulse on 4 & 12
    if (beatStep === 4 || beatStep === 12) {
      this._synthHat(time, bus, { freq: 3400, q: 1.8, dur: 0.045, gain: 0.065 });
    }

    // Soft filtered hi-hat
    if (beatStep % 2 === 0) {
      const accented = beatStep % 4 === 2;
      this._synthHat(time, bus, {
        freq: accented ? 7600 : 6800,
        q: 1.4,
        dur: accented ? 0.05 : 0.025,
        gain: accented ? 0.08 : 0.035,
      });
    }
  }

  // --- Track 2: Game Show Energy (124 BPM) ---
  _scheduleGameShowStep(step, time, stepDur, bus) {
    const barIndex = Math.floor(step / 16) % GAMESHOW_BARS.length;
    const beatStep = step % 16;
    const bar = GAMESHOW_BARS[barIndex];

    // Warm harmonic pad underneath
    if (beatStep === 0) {
      this._synthPadChord(bar.chord, time, stepDur * 15, {
        bus,
        wave: 'triangle',
        cutoff: 760,
        attack: 0.05,
        release: 0.22,
        gain: 0.13,
      });
    }

    // Driving octave bass on 8th notes
    if (beatStep % 2 === 0) {
      const baseRoot = bar.altRoot && beatStep >= 8 ? bar.altRoot : bar.root;
      const isOctave = beatStep % 4 === 2;
      const midi = isOctave ? baseRoot + 12 : baseRoot;
      this._synthWarmBass(midiToFreq(midi), time, stepDur * 1.55, {
        bus,
        wave: isOctave ? 'triangle' : 'sawtooth',
        cutoff: isOctave ? 520 : 420,
        gain: isOctave ? 0.22 : 0.25,
      });
    }

    // Light filtered arpeggio with rhythmic breathing space
    if (beatStep % 2 === 0 && beatStep !== 6 && beatStep !== 14) {
      const arpNote = bar.arp[(beatStep / 2) % bar.arp.length];
      this._synthArpNote(midiToFreq(arpNote), time, stepDur * 1.35, bus, {
        cutoff: 1350,
        gain: beatStep % 4 === 0 ? 0.11 : 0.085,
      });
    }

    // Crisp soft kick on all 4 quarter beats
    if (beatStep % 4 === 0) {
      this._synthKick(time, bus, { startFreq: 118, endFreq: 46, dur: 0.1, gain: 0.3 });
    }

    // Crisp soft snare on beats 2 & 4 (steps 4 & 12)
    if (beatStep === 4 || beatStep === 12) {
      this._synthSoftSnare(time, bus, { gain: 0.13 });
    }

    // Off-beat hi-hat energy
    if (beatStep % 4 === 2) {
      this._synthHat(time, bus, { freq: 8200, q: 1.5, dur: 0.045, gain: 0.075 });
    }
  }

  // --- Track 3: Chill Lo-Fi (78 BPM) ---
  _scheduleLofiStep(step, time, stepDur, bus) {
    const barIndex = Math.floor(step / 16) % LOFI_BARS.length;
    const beatStep = step % 16;
    const bar = LOFI_BARS[barIndex];

    // Lush 7th/9th chords low-pass filtered ~450Hz
    if (beatStep === 0) {
      this._synthPadChord(bar.chord, time, stepDur * 15.6, {
        bus,
        wave: 'sawtooth',
        cutoff: 450,
        q: 1.1,
        attack: 0.18,
        release: 0.45,
        gain: 0.19,
        detuneCents: 6,
      });
    }

    // Round sub-bass
    if (beatStep === 0 || beatStep === 10) {
      this._synthWarmBass(midiToFreq(bar.bass + 12), time, stepDur * (beatStep === 0 ? 7.5 : 4.5), {
        bus,
        wave: 'sine',
        cutoff: 190,
        gain: beatStep === 0 ? 0.36 : 0.25,
      });
    }

    // Sparse delicate Rhodes/kalimba melody accents
    if (beatStep === 2 || beatStep === 6 || beatStep === 10 || beatStep === 14) {
      const mIdx = (beatStep - 2) / 4;
      const mel = bar.melody[mIdx];
      if (mel !== null && mel !== undefined) {
        this._synthLofiBell(midiToFreq(mel), time, stepDur * 3.2, bus, 0.07);
      }
    }

    // Gentle lo-fi muffled pulse
    if (beatStep === 0 || beatStep === 10) {
      this._synthKick(time, bus, { startFreq: 82, endFreq: 40, dur: 0.13, gain: 0.22 });
    }
    if (beatStep === 4 || beatStep === 12) {
      this._synthHat(time, bus, { freq: 1150, q: 1.2, dur: 0.065, gain: 0.075 });
    }
    if (beatStep % 4 === 2) {
      this._synthHat(time, bus, { freq: 5200, q: 1.0, dur: 0.032, gain: 0.035 });
    }
  }

  // --- Music Synth Voices ---

  _synthPadChord(midiNotes, time, duration, opts) {
    const ctx = this._ctx;
    const {
      bus,
      wave = 'triangle',
      cutoff = 650,
      q = 0.8,
      attack = 0.08,
      release = 0.3,
      gain = 0.15,
      detuneCents = 4,
    } = opts;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.Q.setValueAtTime(q, time);

    const env = ctx.createGain();
    const peak = gain / Math.sqrt(Math.max(1, midiNotes.length));
    const sustainEnd = time + Math.max(attack + 0.02, duration);
    const stopTime = sustainEnd + release;

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + attack);
    env.gain.setValueAtTime(peak * 0.88, sustainEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    filter.connect(env);
    env.connect(bus);

    for (let i = 0; i < midiNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(midiToFreq(midiNotes[i]), time);
      osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * detuneCents, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(stopTime + 0.02);
    }
  }

  _synthWarmBass(freq, time, duration, opts) {
    const ctx = this._ctx;
    const { bus, wave = 'triangle', cutoff = 360, gain = 0.28 } = opts;

    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 1.4, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(100, cutoff * 0.7), time + Math.min(0.18, duration));
    filter.Q.setValueAtTime(0.9, time);

    const env = ctx.createGain();
    const stopTime = time + duration + 0.05;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + 0.012);
    env.gain.setValueAtTime(gain * 0.82, time + duration * 0.75);
    env.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    osc.connect(filter);
    filter.connect(env);
    env.connect(bus);

    osc.start(time);
    osc.stop(stopTime + 0.01);
  }

  _synthArpNote(freq, time, duration, bus, opts = {}) {
    const ctx = this._ctx;
    const cutoff = opts.cutoff || 1300;
    const gain = opts.gain || 0.1;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.45, time + duration);

    const env = ctx.createGain();
    const stopTime = time + duration + 0.04;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    osc.connect(filter);
    filter.connect(env);
    env.connect(bus);

    osc.start(time);
    osc.stop(stopTime + 0.01);
  }

  _synthLofiBell(freq, time, duration, bus, gain = 0.07) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, time);

    const env = ctx.createGain();
    const stopTime = time + duration;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    osc.connect(filter);
    filter.connect(env);
    env.connect(bus);

    osc.start(time);
    osc.stop(stopTime + 0.01);
  }

  _synthKick(time, bus, opts = {}) {
    const ctx = this._ctx;
    const startFreq = opts.startFreq || 105;
    const endFreq = opts.endFreq || 44;
    const dur = opts.dur || 0.11;
    const gain = opts.gain || 0.28;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + dur * 0.65);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(env);
    env.connect(bus);

    osc.start(time);
    osc.stop(time + dur + 0.015);
  }

  _synthSoftSnare(time, bus, opts = {}) {
    const ctx = this._ctx;
    const gain = opts.gain || 0.12;

    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1750, time);
      filter.Q.setValueAtTime(1.1, time);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gain, time + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.095);

      noise.connect(filter);
      filter.connect(env);
      env.connect(bus);

      const offset = Math.random() * 1.4;
      noise.start(time, offset, 0.11);
    }

    // Subtle body tone
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(200, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.05);

    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, time);
    bodyEnv.gain.linearRampToValueAtTime(gain * 0.55, time + 0.003);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);

    body.connect(bodyEnv);
    bodyEnv.connect(bus);
    body.start(time);
    body.stop(time + 0.07);
  }

  _synthHat(time, bus, opts = {}) {
    if (!this._noiseBuffer) return;
    const ctx = this._ctx;
    const freq = opts.freq || 7200;
    const q = opts.q || 1.4;
    const dur = opts.dur || 0.04;
    const gain = opts.gain || 0.06;

    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(q, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    noise.connect(filter);
    filter.connect(env);
    env.connect(bus);

    const offset = Math.random() * 1.5;
    noise.start(time, offset, dur + 0.02);
  }

  // =========================================================================
  // PROCEDURAL SFX LIBRARY
  // =========================================================================

  /**
   * Physical wheel peg slapping a flexible leather/plastic flapper.
   * Includes anti-overload throttle (~18ms) and +/-3% natural pitch jitter.
   */
  playPegTick(speedRatio = 0.5) {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Anti-overload throttle so ultra-fast spins sound smooth ("trrrrr...")
    if (now - this._lastPegTickTime < 0.018) return;
    this._lastPegTickTime = now;

    const s = clamp(speedRatio, 0, 1);
    const jitter = 1 + (Math.random() * 0.06 - 0.03); // +/- 3%
    const pitchScale = (0.88 + 0.24 * s) * jitter;
    const gainScale = 0.72 + 0.28 * s;

    // (a) Fast pitch-dropping body oscillator (triangle ~900Hz -> 55Hz over ~24ms)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(900 * pitchScale, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(35, 55 * jitter), now + 0.024);

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(3200, now);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.38 * gainScale, now + 0.0015);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    bodyOsc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(this._sfxBus);

    bodyOsc.start(now);
    bodyOsc.stop(now + 0.038);

    // (b) Crisp filtered noise transient (bandpass ~2400Hz, Q=2.2, ~14ms)
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime((2200 + 420 * s) * jitter, now);
      bandpass.Q.setValueAtTime(2.2, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(0.34 * gainScale, now + 0.001);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);

      noise.connect(bandpass);
      bandpass.connect(noiseGain);
      noiseGain.connect(this._sfxBus);

      const offset = Math.random() * 1.6;
      noise.start(now, offset, 0.024);
    }

    // (c) Subtle woody flapper flex weight
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'sine';
    thumpOsc.frequency.setValueAtTime(310 * jitter, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(88 * jitter, now + 0.018);

    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.linearRampToValueAtTime(0.14 * gainScale, now + 0.0015);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(this._sfxBus);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.028);
  }

  /**
   * Tactile upward whoosh/chime when spin launches.
   */
  playSpinStart() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Upward filtered noise whoosh
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, now);
      bp.frequency.exponentialRampToValueAtTime(2200, now + 0.24);
      bp.Q.setValueAtTime(1.6, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this._sfxBus);
      noise.start(now, Math.random() * 1.4, 0.3);
    }

    // Two-note upward launch chime (C5 -> G5)
    const notes = [
      { freq: 523.25, offset: 0.0, dur: 0.16, gain: 0.16 },
      { freq: 783.99, offset: 0.055, dur: 0.24, gain: 0.18 },
    ];

    for (const n of notes) {
      const t = now + n.offset;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(n.gain, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);

      osc.connect(env);
      env.connect(this._sfxBus);
      osc.start(t);
      osc.stop(t + n.dur + 0.02);
    }
  }

  /**
   * Crisp mechanical reel tick for the Slot Machine.
   */
  playSlotTick() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this._lastSlotTickTime < 0.022) return;
    this._lastSlotTickTime = now;

    const jitter = 1 + (Math.random() * 0.08 - 0.04);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1320 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(210 * jitter, now + 0.014);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.16, now + 0.0015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    osc.connect(env);
    env.connect(this._sfxBus);
    osc.start(now);
    osc.stop(now + 0.024);

    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400 * jitter, now);
      bp.Q.setValueAtTime(2.6, now);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, now);
      nEnv.gain.linearRampToValueAtTime(0.12, now + 0.001);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.01);

      noise.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(this._sfxBus);
      noise.start(now, Math.random() * 1.6, 0.018);
    }
  }

  /**
   * Heavy satisfying mechanical clunk when a slot reel locks in.
   * reelIndex 0, 1, 2 rises slightly in tension and brightness on 2.
   */
  playSlotStop(reelIndex = 0) {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const idx = Math.round(clamp(reelIndex, 0, 2));

    // Heavy low mechanical thud
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(185 + idx * 12, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.095);

    const thudEnv = ctx.createGain();
    thudEnv.gain.setValueAtTime(0.0001, now);
    thudEnv.gain.linearRampToValueAtTime(0.42, now + 0.004);
    thudEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    thud.connect(thudEnv);
    thudEnv.connect(this._sfxBus);
    thud.start(now);
    thud.stop(now + 0.14);

    // Metallic latch click
    const latch = ctx.createOscillator();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(1080 + idx * 240, now);
    latch.frequency.exponentialRampToValueAtTime(300 + idx * 60, now + 0.038);

    const latchEnv = ctx.createGain();
    latchEnv.gain.setValueAtTime(0.0001, now);
    latchEnv.gain.linearRampToValueAtTime(0.22, now + 0.002);
    latchEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    latch.connect(latchEnv);
    latchEnv.connect(this._sfxBus);
    latch.start(now);
    latch.stop(now + 0.055);

    // Short metallic noise snap
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + idx * 450, now);
      bp.Q.setValueAtTime(2.0, now);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, now);
      nEnv.gain.linearRampToValueAtTime(0.18, now + 0.002);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);

      noise.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(this._sfxBus);
      noise.start(now, Math.random() * 1.6, 0.035);
    }

    // Rising musical tension confirmation tone (C5 -> E5 -> G5+C6)
    const tones = idx === 0 ? [523.25] : idx === 1 ? [659.25] : [783.99, 1046.5];
    const toneDur = idx === 2 ? 0.3 : 0.17;
    for (const freq of tones) {
      const chime = ctx.createOscillator();
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(freq, now + 0.012);

      const cEnv = ctx.createGain();
      cEnv.gain.setValueAtTime(0.0001, now + 0.012);
      cEnv.gain.linearRampToValueAtTime(idx === 2 ? 0.17 : 0.14, now + 0.022);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.012 + toneDur);

      chime.connect(cEnv);
      cEnv.connect(this._sfxBus);
      chime.start(now + 0.012);
      chime.stop(now + 0.03 + toneDur);
    }
  }

  /**
   * Clean game-show race start tones:
   * isGo=false -> 440Hz short beep (3-2-1)
   * isGo=true  -> 880Hz sustained harmonic chord (JÁ!)
   */
  playCountdownBeep(isGo = false) {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (!isGo) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);

      const harm = ctx.createOscillator();
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(880, now);

      const harmGain = ctx.createGain();
      harmGain.gain.setValueAtTime(0.18, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.28, now + 0.008);
      env.gain.setValueAtTime(0.26, now + 0.11);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);

      osc.connect(env);
      harm.connect(harmGain);
      harmGain.connect(env);
      env.connect(this._sfxBus);

      osc.start(now);
      harm.start(now);
      osc.stop(now + 0.19);
      harm.stop(now + 0.19);
      return;
    }

    // JÁ! — sustained bright 880Hz harmonic fanfare beep
    const partials = [
      { freq: 880, wave: 'sine', gain: 0.28 },
      { freq: 1318.51, wave: 'triangle', gain: 0.12 }, // E6 fifth sparkle
      { freq: 1760, wave: 'sine', gain: 0.08 },        // A6 octave
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = p.wave;
      osc.frequency.setValueAtTime(p.freq, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.gain, now + 0.01);
      env.gain.setValueAtTime(p.gain * 0.85, now + 0.24);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      osc.connect(env);
      env.connect(this._sfxBus);
      osc.start(now);
      osc.stop(now + 0.45);
    }
  }

  /**
   * Energetic upward filtered sweep for race overtakes/turbos.
   */
  playBoost() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this._lastBoostTime < 0.08) return;
    this._lastBoostTime = now;

    // Upward filtered noise sweep
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(450, now);
      bp.frequency.exponentialRampToValueAtTime(3200, now + 0.24);
      bp.Q.setValueAtTime(2.0, now);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, now);
      nEnv.gain.linearRampToValueAtTime(0.18, now + 0.06);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

      noise.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(this._sfxBus);
      noise.start(now, Math.random() * 1.3, 0.29);
    }

    // Filtered upward synth turbine sweep
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.22);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(650, now);
    lp.frequency.exponentialRampToValueAtTime(2600, now + 0.22);
    lp.Q.setValueAtTime(1.8, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.14, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this._sfxBus);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  /**
   * Tactile sequence of 4 rapid soft card-slide whooshes.
   */
  playCardShuffle() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const offsets = [0, 0.072, 0.14, 0.215];

    for (let i = 0; i < offsets.length; i++) {
      const t = now + offsets[i];

      if (this._noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this._noiseBuffer;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(650 + i * 140, t);
        bp.frequency.exponentialRampToValueAtTime(2100 + i * 180, t + 0.062);
        bp.Q.setValueAtTime(1.8, t);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.16, t + 0.018);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);

        noise.connect(bp);
        bp.connect(env);
        env.connect(this._sfxBus);
        noise.start(t, Math.random() * 1.5, 0.085);
      }

      // Soft card edge flick
      const flick = ctx.createOscillator();
      flick.type = 'triangle';
      flick.frequency.setValueAtTime(480 + i * 45, t + 0.01);
      flick.frequency.exponentialRampToValueAtTime(170, t + 0.024);

      const fEnv = ctx.createGain();
      fEnv.gain.setValueAtTime(0.0001, t + 0.01);
      fEnv.gain.linearRampToValueAtTime(0.06, t + 0.012);
      fEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

      flick.connect(fEnv);
      fEnv.connect(this._sfxBus);
      flick.start(t + 0.01);
      flick.stop(t + 0.034);
    }
  }

  /**
   * Light marimba/wood pop when spotlight jumps across cards.
   */
  playCardSpotlight() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this._lastSpotlightTime < 0.03) return;
    this._lastSpotlightTime = now;

    // Subtle warm pentatonic lift so rapid spotlight jumps feel lively & musical
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0];
    const baseFreq = pentatonic[this._spotlightStep % pentatonic.length];
    this._spotlightStep = (this._spotlightStep + 1) % pentatonic.length;
    const jitter = 1 + (Math.random() * 0.02 - 0.01);

    // Warm marimba body
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(baseFreq * jitter, now);

    const bEnv = ctx.createGain();
    bEnv.gain.setValueAtTime(0.0001, now);
    bEnv.gain.linearRampToValueAtTime(0.22, now + 0.004);
    bEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    body.connect(bEnv);
    bEnv.connect(this._sfxBus);
    body.start(now);
    body.stop(now + 0.1);

    // Woody mallet knock transient (4th harmonic decay)
    const knock = ctx.createOscillator();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(baseFreq * 3.0 * jitter, now);
    knock.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.014);

    const kEnv = ctx.createGain();
    kEnv.gain.setValueAtTime(0.0001, now);
    kEnv.gain.linearRampToValueAtTime(0.085, now + 0.002);
    kEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    knock.connect(kEnv);
    kEnv.connect(this._sfxBus);
    knock.start(now);
    knock.stop(now + 0.024);
  }

  /**
   * Crisp snap + warm shimmer when revealing a card.
   */
  playCardFlip() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Crisp dry snap
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1750, now);
      bp.frequency.exponentialRampToValueAtTime(3400, now + 0.032);
      bp.Q.setValueAtTime(1.8, now);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, now);
      nEnv.gain.linearRampToValueAtTime(0.24, now + 0.003);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

      noise.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(this._sfxBus);
      noise.start(now, Math.random() * 1.5, 0.05);
    }

    const snap = ctx.createOscillator();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(920, now);
    snap.frequency.exponentialRampToValueAtTime(220, now + 0.022);

    const sEnv = ctx.createGain();
    sEnv.gain.setValueAtTime(0.0001, now);
    sEnv.gain.linearRampToValueAtTime(0.2, now + 0.002);
    sEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    snap.connect(sEnv);
    sEnv.connect(this._sfxBus);
    snap.start(now);
    snap.stop(now + 0.035);

    // Warm reveal shimmer (G5 -> C6 -> E6)
    const shimmerNotes = [
      { freq: 783.99, offset: 0.028, gain: 0.13, dur: 0.28 },
      { freq: 1046.5, offset: 0.068, gain: 0.15, dur: 0.34 },
      { freq: 1318.51, offset: 0.11, gain: 0.12, dur: 0.4 },
    ];

    for (const n of shimmerNotes) {
      const t = now + n.offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(n.gain, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);

      osc.connect(env);
      env.connect(this._sfxBus);
      osc.start(t);
      osc.stop(t + n.dur + 0.02);
    }
  }

  /**
   * Triumphant fanfare (C5-E5-G5-C6 arpeggio + rich warm chord + sparkles).
   * Automatically ducks background music for 2.4s.
   */
  playVictory() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    this.duckMusic(2.4);

    const now = ctx.currentTime;

    // 1. Triumphant C5 - E5 - G5 - C6 brassy-bell arpeggio
    const arp = [
      { freq: 523.25, t: 0.0, dur: 0.26, gain: 0.22 },
      { freq: 659.25, t: 0.105, dur: 0.26, gain: 0.23 },
      { freq: 783.99, t: 0.21, dur: 0.28, gain: 0.24 },
      { freq: 1046.5, t: 0.32, dur: 0.95, gain: 0.26 },
    ];

    for (const note of arp) {
      const t = now + note.t;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2800, t);
      lp.frequency.exponentialRampToValueAtTime(1150, t + note.dur);
      lp.Q.setValueAtTime(1.0, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(note.gain, t + 0.016);
      env.gain.setValueAtTime(note.gain * 0.78, t + note.dur * 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, t + note.dur);

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(note.freq, t);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(note.freq, t);
      osc2.detune.setValueAtTime(5, t);

      const sawMix = ctx.createGain();
      sawMix.gain.setValueAtTime(0.32, t);

      osc1.connect(lp);
      osc2.connect(sawMix);
      sawMix.connect(lp);
      lp.connect(env);
      env.connect(this._sfxBus);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + note.dur + 0.03);
      osc2.stop(t + note.dur + 0.03);
    }

    // 2. Rich warm celebratory chord swell at the C6 peak
    const chordStart = now + 0.32;
    const chordDur = 1.45;
    const chordFreqs = [261.63, 392.0, 523.25, 659.25, 783.99]; // C4 G4 C5 E5 G5

    const chordFilter = ctx.createBiquadFilter();
    chordFilter.type = 'lowpass';
    chordFilter.frequency.setValueAtTime(2200, chordStart);
    chordFilter.frequency.exponentialRampToValueAtTime(780, chordStart + chordDur);

    const chordEnv = ctx.createGain();
    chordEnv.gain.setValueAtTime(0.0001, chordStart);
    chordEnv.gain.linearRampToValueAtTime(0.24, chordStart + 0.06);
    chordEnv.gain.setValueAtTime(0.19, chordStart + 0.6);
    chordEnv.gain.exponentialRampToValueAtTime(0.0001, chordStart + chordDur);

    chordFilter.connect(chordEnv);
    chordEnv.connect(this._sfxBus);

    for (let i = 0; i < chordFreqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(chordFreqs[i], chordStart);
      osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 5, chordStart);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(i === 0 ? 0.32 : 0.16, chordStart);

      osc.connect(voiceGain);
      voiceGain.connect(chordFilter);
      osc.start(chordStart);
      osc.stop(chordStart + chordDur + 0.04);
    }

    // 3. Subtle celebratory sparkles & soft confetti pops
    const sparkles = [
      { freq: 1567.98, t: 0.44, gain: 0.07 }, // G6
      { freq: 2093.0, t: 0.56, gain: 0.065 }, // C7
      { freq: 1318.51, t: 0.68, gain: 0.06 }, // E6
      { freq: 1975.53, t: 0.81, gain: 0.055 }, // B6
      { freq: 2093.0, t: 0.96, gain: 0.06 },  // C7
      { freq: 2637.02, t: 1.12, gain: 0.045 }, // E7
    ];

    for (const sp of sparkles) {
      const t = now + sp.t;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(sp.freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(sp.gain, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      osc.connect(env);
      env.connect(this._sfxBus);
      osc.start(t);
      osc.stop(t + 0.31);
    }

    if (this._noiseBuffer) {
      const popTimes = [0.34, 0.5, 0.68];
      for (const pt of popTimes) {
        const t = now + pt;
        const noise = ctx.createBufferSource();
        noise.buffer = this._noiseBuffer;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1600, t);
        bp.frequency.exponentialRampToValueAtTime(4200, t + 0.08);
        bp.Q.setValueAtTime(1.5, t);

        const nEnv = ctx.createGain();
        nEnv.gain.setValueAtTime(0.0001, t);
        nEnv.gain.linearRampToValueAtTime(0.08, t + 0.006);
        nEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);

        noise.connect(bp);
        bp.connect(nEnv);
        nEnv.connect(this._sfxBus);
        noise.start(t, Math.random() * 1.4, 0.11);
      }
    }
  }

  /**
   * Subtle, refined UI click tick.
   */
  playUiClick() {
    const ctx = this._ensureReadyForSfx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.015);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.1, now + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    osc.connect(env);
    env.connect(this._sfxBus);
    osc.start(now);
    osc.stop(now + 0.024);
  }

  /**
   * Realistic deep double-thump heartbeat ("tum-tum") for Tense Mode suspense.
   * Two low sine pulses (~64Hz -> 36Hz) spaced ~145ms apart with warm low-pass body.
   */
  playTenseHeartbeat(intensity = 0.6) {
    try {
      const ctx = this._ensureReadyForSfx();
      if (!ctx) return;

      const now = ctx.currentTime;
      if (now - this._lastHeartbeatTime < 0.16) return;
      this._lastHeartbeatTime = now;

      const level = clamp(intensity, 0.2, 1.0);
      const baseGain = 0.2 + 0.34 * level;

      const schedulePulse = (startTime, startFreq, endFreq, dur, peakGain, cutoff) => {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(cutoff, startTime);
        lp.Q.setValueAtTime(1.15, startTime);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

        // Fundamental deep chest thump
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(startFreq, startTime);
        sub.frequency.exponentialRampToValueAtTime(endFreq, startTime + dur * 0.72);

        // Subtle warm 2nd harmonic so projector/laptop speakers still feel the pulse
        const body = ctx.createOscillator();
        body.type = 'triangle';
        body.frequency.setValueAtTime(startFreq * 2.0, startTime);
        body.frequency.exponentialRampToValueAtTime(endFreq * 1.85, startTime + dur * 0.65);

        const bodyMix = ctx.createGain();
        bodyMix.gain.setValueAtTime(0.18, startTime);

        sub.connect(lp);
        body.connect(bodyMix);
        bodyMix.connect(lp);
        lp.connect(env);
        env.connect(this._sfxBus);

        sub.start(startTime);
        body.start(startTime);
        sub.stop(startTime + dur + 0.02);
        body.stop(startTime + dur + 0.02);
      };

      // First thump ("tum-")
      schedulePulse(now, 64, 36, 0.145, baseGain * 0.9, 185);
      // Second thump ("-tum"), spaced ~145ms apart
      schedulePulse(now + 0.145, 70, 38, 0.165, baseGain, 210);
    } catch {
      // Never throw if audio context is unavailable or restricted
    }
  }

  /**
   * Playful/dramatic "gotcha / twist!" cue when a Tense Mode game fakes out the crowd.
   * Quick ascending filtered sweep + crisp percussive snap/rim accent.
   */
  playTenseFakeout() {
    try {
      const ctx = this._ensureReadyForSfx();
      if (!ctx) return;

      const now = ctx.currentTime;

      // 1. Quick ascending filtered sweep with playful top-end twist
      const sweepOsc = ctx.createOscillator();
      sweepOsc.type = 'triangle';
      sweepOsc.frequency.setValueAtTime(280, now);
      sweepOsc.frequency.exponentialRampToValueAtTime(920, now + 0.125);
      sweepOsc.frequency.exponentialRampToValueAtTime(810, now + 0.195);

      const sawOsc = ctx.createOscillator();
      sawOsc.type = 'sawtooth';
      sawOsc.frequency.setValueAtTime(280, now);
      sawOsc.frequency.exponentialRampToValueAtTime(920, now + 0.125);
      sawOsc.frequency.exponentialRampToValueAtTime(810, now + 0.195);
      sawOsc.detune.setValueAtTime(6, now);

      const sawMix = ctx.createGain();
      sawMix.gain.setValueAtTime(0.28, now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(560, now);
      filter.frequency.exponentialRampToValueAtTime(3000, now + 0.13);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.21);
      filter.Q.setValueAtTime(2.6, now);

      const sweepEnv = ctx.createGain();
      sweepEnv.gain.setValueAtTime(0.0001, now);
      sweepEnv.gain.linearRampToValueAtTime(0.22, now + 0.02);
      sweepEnv.gain.setValueAtTime(0.2, now + 0.12);
      sweepEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.225);

      sweepOsc.connect(filter);
      sawOsc.connect(sawMix);
      sawMix.connect(filter);
      filter.connect(sweepEnv);
      sweepEnv.connect(this._sfxBus);

      sweepOsc.start(now);
      sawOsc.start(now);
      sweepOsc.stop(now + 0.24);
      sawOsc.stop(now + 0.24);

      // 2. Crisp percussive rim/snap accent at the twist peak
      const snapTime = now + 0.115;

      const rim = ctx.createOscillator();
      rim.type = 'triangle';
      rim.frequency.setValueAtTime(1520, snapTime);
      rim.frequency.exponentialRampToValueAtTime(480, snapTime + 0.024);

      const rimEnv = ctx.createGain();
      rimEnv.gain.setValueAtTime(0.0001, snapTime);
      rimEnv.gain.linearRampToValueAtTime(0.25, snapTime + 0.002);
      rimEnv.gain.exponentialRampToValueAtTime(0.0001, snapTime + 0.032);

      rim.connect(rimEnv);
      rimEnv.connect(this._sfxBus);
      rim.start(snapTime);
      rim.stop(snapTime + 0.04);

      if (this._noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this._noiseBuffer;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2500, snapTime);
        bp.frequency.exponentialRampToValueAtTime(3900, snapTime + 0.032);
        bp.Q.setValueAtTime(2.3, snapTime);

        const nEnv = ctx.createGain();
        nEnv.gain.setValueAtTime(0.0001, snapTime);
        nEnv.gain.linearRampToValueAtTime(0.24, snapTime + 0.002);
        nEnv.gain.exponentialRampToValueAtTime(0.0001, snapTime + 0.038);

        noise.connect(bp);
        bp.connect(nEnv);
        nEnv.connect(this._sfxBus);
        noise.start(snapTime, Math.random() * 1.5, 0.05);
      }

      // Playful bright grace ping
      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1174.66, snapTime + 0.005); // D6
      ping.frequency.exponentialRampToValueAtTime(1318.51, snapTime + 0.035); // E6

      const pingEnv = ctx.createGain();
      pingEnv.gain.setValueAtTime(0.0001, snapTime + 0.005);
      pingEnv.gain.linearRampToValueAtTime(0.13, snapTime + 0.012);
      pingEnv.gain.exponentialRampToValueAtTime(0.0001, snapTime + 0.11);

      ping.connect(pingEnv);
      pingEnv.connect(this._sfxBus);
      ping.start(snapTime + 0.005);
      ping.stop(snapTime + 0.13);
    } catch {
      // Never throw if audio context is unavailable or restricted
    }
  }

  /**
   * Smooth rising suspense shimmer/filter sweep over durationSec.
   * Bandpass noise + soft detuned triangles gliding upward, clean click-free fade-out.
   */
  playTenseRiser(durationSec = 1.4) {
    try {
      const ctx = this._ensureReadyForSfx();
      if (!ctx) return;

      const now = ctx.currentTime;
      const dur = clamp(durationSec, 0.35, 6.0);
      const peakTime = now + dur * 0.86;
      const endTime = now + dur;

      // 1. Rising bandpass-filtered noise shimmer
      if (this._noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this._noiseBuffer;
        noise.loop = true;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(280, now);
        bp.frequency.exponentialRampToValueAtTime(2600, peakTime);
        bp.Q.setValueAtTime(1.6, now);
        bp.Q.linearRampToValueAtTime(3.2, peakTime);

        const nEnv = ctx.createGain();
        nEnv.gain.setValueAtTime(0.0001, now);
        nEnv.gain.linearRampToValueAtTime(0.04, now + Math.min(0.14, dur * 0.18));
        nEnv.gain.linearRampToValueAtTime(0.15, peakTime);
        nEnv.gain.exponentialRampToValueAtTime(0.0001, endTime);

        noise.connect(bp);
        bp.connect(nEnv);
        nEnv.connect(this._sfxBus);

        noise.start(now, Math.random() * 1.2);
        noise.stop(endTime + 0.03);
      }

      // 2. Soft detuned dual-triangle upward glide + subtle fifth shimmer
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, now);
      lp.frequency.exponentialRampToValueAtTime(2200, peakTime);
      lp.Q.setValueAtTime(1.2, now);

      const synthEnv = ctx.createGain();
      synthEnv.gain.setValueAtTime(0.0001, now);
      synthEnv.gain.linearRampToValueAtTime(0.045, now + Math.min(0.16, dur * 0.2));
      synthEnv.gain.linearRampToValueAtTime(0.15, peakTime);
      synthEnv.gain.exponentialRampToValueAtTime(0.0001, endTime);

      lp.connect(synthEnv);
      synthEnv.connect(this._sfxBus);

      const detunes = [-7, 7];
      for (const cents of detunes) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(587.33, peakTime);
        osc.detune.setValueAtTime(cents, now);
        osc.connect(lp);
        osc.start(now);
        osc.stop(endTime + 0.03);
      }

      const fifth = ctx.createOscillator();
      fifth.type = 'sine';
      fifth.frequency.setValueAtTime(330, now);
      fifth.frequency.exponentialRampToValueAtTime(880, peakTime);

      const fifthGain = ctx.createGain();
      fifthGain.gain.setValueAtTime(0.32, now);

      fifth.connect(fifthGain);
      fifthGain.connect(lp);
      fifth.start(now);
      fifth.stop(endTime + 0.03);
    } catch {
      // Never throw if audio context is unavailable or restricted
    }
  }

  /**
   * Tactile short mechanical pull-back / surge sound (~220ms)
   * for roulette reverse/resurge or slot re-spin.
   */
  playTenseRewind() {
    try {
      const ctx = this._ensureReadyForSfx();
      if (!ctx) return;

      const now = ctx.currentTime;
      const peakTime = now + 0.135;
      const endTime = now + 0.22;

      // 1. Reverse-feel pitch glide (220Hz -> 620Hz -> 340Hz)
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(620, peakTime);
      osc.frequency.exponentialRampToValueAtTime(340, endTime);

      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(220, now);
      saw.frequency.exponentialRampToValueAtTime(620, peakTime);
      saw.frequency.exponentialRampToValueAtTime(340, endTime);

      const sawMix = ctx.createGain();
      sawMix.gain.setValueAtTime(0.22, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(620, now);
      lp.frequency.exponentialRampToValueAtTime(2300, peakTime);
      lp.frequency.exponentialRampToValueAtTime(920, endTime);
      lp.Q.setValueAtTime(1.6, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.23, peakTime);
      env.gain.exponentialRampToValueAtTime(0.0001, endTime + 0.008);

      osc.connect(lp);
      saw.connect(sawMix);
      sawMix.connect(lp);
      lp.connect(env);
      env.connect(this._sfxBus);

      osc.start(now);
      saw.start(now);
      osc.stop(endTime + 0.02);
      saw.stop(endTime + 0.02);

      // 2. Subtle reverse air whoosh
      if (this._noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this._noiseBuffer;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(480, now);
        bp.frequency.exponentialRampToValueAtTime(2700, peakTime);
        bp.frequency.exponentialRampToValueAtTime(1050, endTime);
        bp.Q.setValueAtTime(1.8, now);

        const nEnv = ctx.createGain();
        nEnv.gain.setValueAtTime(0.0001, now);
        nEnv.gain.linearRampToValueAtTime(0.15, peakTime);
        nEnv.gain.exponentialRampToValueAtTime(0.0001, endTime + 0.006);

        noise.connect(bp);
        bp.connect(nEnv);
        nEnv.connect(this._sfxBus);
        noise.start(now, Math.random() * 1.4, 0.25);
      }

      // 3. Subtle mechanical spring catch click at the peak
      const catchOsc = ctx.createOscillator();
      catchOsc.type = 'triangle';
      catchOsc.frequency.setValueAtTime(980, peakTime);
      catchOsc.frequency.exponentialRampToValueAtTime(300, peakTime + 0.018);

      const catchEnv = ctx.createGain();
      catchEnv.gain.setValueAtTime(0.0001, peakTime);
      catchEnv.gain.linearRampToValueAtTime(0.12, peakTime + 0.002);
      catchEnv.gain.exponentialRampToValueAtTime(0.0001, peakTime + 0.022);

      catchOsc.connect(catchEnv);
      catchEnv.connect(this._sfxBus);
      catchOsc.start(peakTime);
      catchOsc.stop(peakTime + 0.03);
    } catch {
      // Never throw if audio context is unavailable or restricted
    }
  }
}

export const soundEngine = new SoundEngine();
