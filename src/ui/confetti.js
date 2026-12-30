/**
 * Motor leve de confete em Canvas 2D (DPR-aware) com paleta oficial Imediato.
 * Executa a 60fps durante a celebração do vencedor e encerra o loop automaticamente.
 */

const CONFETTI_COLORS = [
  '#FFC629',
  '#03AB80',
  '#59CCA7',
  '#FFFFFF',
  '#1B8C8B',
  '#FF7A45',
  '#38BDF8',
];

const SHAPES = ['rect', 'ribbon', 'diamond', 'circle'];

export function createConfetti(canvas) {
  const ctx = canvas.getContext('2d');
  let particles = [];
  let rafId = null;
  let lastTime = 0;
  let width = 0;
  let height = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnParticle(originX, originY, angleRad, speed) {
    const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
    const color = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
    const size = 7 + Math.random() * 8;
    return {
      x: originX,
      y: originY,
      vx: Math.cos(angleRad) * speed,
      vy: Math.sin(angleRad) * speed,
      size,
      aspect: shape === 'ribbon' ? 2.4 : 1.5,
      shape,
      color,
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 11,
      tiltPhase: Math.random() * Math.PI * 2,
      tiltSpeed: 5 + Math.random() * 6,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: 22 + Math.random() * 28,
      gravity: 540 + Math.random() * 220,
      drag: 0.985 + Math.random() * 0.008,
      life: 0,
      maxLife: 3.0 + Math.random() * 1.4,
    };
  }

  function burst(count = 150) {
    resize();
    particles = [];

    const sideCount = Math.floor(count * 0.36);
    const centerCount = count - sideCount * 2;

    // Canhão esquerdo
    for (let i = 0; i < sideCount; i++) {
      const angle = -Math.PI * 0.38 + (Math.random() - 0.5) * 0.55;
      const speed = 560 + Math.random() * 520;
      particles.push(spawnParticle(width * 0.06, height * 0.72, angle, speed));
    }

    // Canhão direito
    for (let i = 0; i < sideCount; i++) {
      const angle = -Math.PI * 0.62 + (Math.random() - 0.5) * 0.55;
      const speed = 560 + Math.random() * 520;
      particles.push(spawnParticle(width * 0.94, height * 0.72, angle, speed));
    }

    // Explosão central superior
    for (let i = 0; i < centerCount; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.3;
      const speed = 280 + Math.random() * 440;
      particles.push(spawnParticle(width * 0.5, height * 0.36, angle, speed));
    }

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
    }
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    ctx.clearRect(0, 0, width, height);

    const nextParticles = [];
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife || p.y > height + 40) {
        continue;
      }

      const dragStep = Math.pow(p.drag, dt * 60);
      p.vx *= dragStep;
      p.vy = p.vy * dragStep + p.gravity * dt;
      p.x += (p.vx + Math.sin(p.wobblePhase + p.life * 4.5) * p.wobbleAmp) * dt;
      p.y += p.vy * dt;
      p.rotation += p.vr * dt;
      p.tiltPhase += p.tiltSpeed * dt;

      const fadeStart = p.maxLife * 0.7;
      const alpha =
        p.life > fadeStart
          ? Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart))
          : 1;

      const scaleY = Math.cos(p.tiltPhase);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.scale(1, Math.abs(scaleY) < 0.15 ? 0.15 : scaleY);
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'diamond') {
        const s = p.size * 0.65;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.75, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.75, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        const w = p.size * p.aspect;
        const h = p.size * 0.58;
        ctx.fillRect(-w / 2, -h / 2, w, h);
      }

      ctx.restore();
      nextParticles.push(p);
    }

    particles = nextParticles;

    if (particles.length > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
      ctx.clearRect(0, 0, width, height);
    }
  }

  function stop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    particles = [];
    ctx.clearRect(0, 0, width, height);
  }

  window.addEventListener('resize', resize);

  return {
    burst,
    stop,
    destroy() {
      stop();
      window.removeEventListener('resize', resize);
    },
  };
}
