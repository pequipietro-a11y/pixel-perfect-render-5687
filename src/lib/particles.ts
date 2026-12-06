import * as ProtonModule from "proton-engine";

// CommonJS/ESM interop differs between SSR, the browser and Vitest.
type ProtonConstructor = typeof ProtonModule.default;
type ParticleConstructor = typeof ProtonModule.Particle;
type ProtonExports = { default?: ProtonConstructor; Particle?: ParticleConstructor };
const protonRoot = ProtonModule.default as unknown as ProtonConstructor | ProtonExports;
const Proton = (typeof protonRoot === "function" ? protonRoot : protonRoot.default) as ProtonConstructor;
const Particle = (ProtonModule.Particle ?? (protonRoot as ProtonExports).Particle) as ParticleConstructor;

export type ParticleShape = "circle" | "square" | "star" | "triangle" | "image";

export interface ParticleSettings {
  preset: "sparks" | "snow" | "confetti";
  shape: ParticleShape;
  count: number;
  speed: number;
  size: number;
  life: number;
  gravity: number;
  spread: number;
  spin: number;
  pulse: number;
  seed: number;
  image?: string | undefined;
}

export const DEFAULT_PARTICLES: ParticleSettings = {
  preset: "sparks", shape: "circle", count: 120, speed: 160, size: 4,
  life: 3, gravity: 60, spread: 70, spin: 0, pulse: 0, seed: 42,
};

export const PARTICLE_PRESETS: Record<ParticleSettings["preset"], ParticleSettings> = {
  sparks: DEFAULT_PARTICLES,
  snow: { ...DEFAULT_PARTICLES, preset: "snow", speed: 70, gravity: 5, life: 6, spread: 30, spin: 15 },
  confetti: { ...DEFAULT_PARTICLES, preset: "confetti", shape: "square", speed: 110, size: 7, gravity: 35, life: 4, spread: 90, spin: 120 },
};

export interface ParticlePoint { x: number; y: number; size: number; alpha: number; rotation: number }
let engine: InstanceType<typeof Proton> | undefined;
const cache = new Map<string, ParticlePoint[]>();

const clamp = (v: number, min: number, max: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** Seeded births and fixed-step Proton integration make seeking and export repeatable. */
export function sampleParticles(settings: ParticleSettings, time: number, width: number, height: number): ParticlePoint[] {
  const count = Math.round(clamp(settings.count, 0, 500, 120));
  const life = clamp(settings.life, 0.5, 10, 3);
  const speed = clamp(settings.speed, 0, 400, 160);
  const size = clamp(settings.size, 1, 30, 4);
  const gravity = clamp(settings.gravity, -200, 200, 60);
  const spread = clamp(settings.spread, 0, 180, 70);
  const spin = clamp(settings.spin ?? 0, -360, 360, 0);
  const pulse = clamp(settings.pulse ?? 0, 0, 100, 0);
  const t = Math.round(Math.max(0, Number.isFinite(time) ? time : 0) * 60) / 60;
  const key = JSON.stringify([settings, t, width, height]);
  const previous = cache.get(key);
  if (previous) return previous;
  engine ??= new Proton();
  const points: ParticlePoint[] = [];
  for (let i = 0; i < count; i++) {
    const phased = t + i / count * life;
    const cycle = Math.floor(phased / life);
    const age = phased - cycle * life;
    let seed = (settings.seed + Math.imul(i + 1, 374761393) + Math.imul(cycle, 668265263)) >>> 0;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const p = new Particle();
    const falling = settings.preset !== "sparks";
    p.p.set(falling ? (random() - 0.5) * width : (random() - 0.5) * width * 0.08, falling ? -height / 2 : height / 2 - size * 2);
    const angle = (falling ? Math.PI / 2 : -Math.PI / 2) + (random() - 0.5) * spread * Math.PI / 180;
    const velocity = speed * (0.6 + random() * 0.8);
    p.v.set(Math.cos(angle) * velocity, Math.sin(angle) * velocity);
    const radius = size * (0.5 + random() * 0.5);
    const rotation = random() * Math.PI * 2 + age * spin * Math.PI / 180;
    const steps = Math.floor(age * 60);
    for (let step = 0; step < steps; step++) {
      p.a.set(0, gravity);
      engine.integrator.calculate(p, 1 / 60, 1);
    }
    const remainder = age - steps / 60;
    if (remainder > 1e-8) {
      p.a.set(0, gravity);
      engine.integrator.calculate(p, remainder, 1);
    }
    const pulseScale = Math.max(0.05, 1 + Math.sin(age / life * Math.PI * 2) * pulse / 100);
    points.push({ x: p.p.x, y: p.p.y, size: radius * pulseScale, alpha: Math.min(1, (life - age) / (life * 0.25)), rotation });
  }
  if (cache.size >= 24) cache.delete(cache.keys().next().value ?? "");
  cache.set(key, points);
  return points;
}

function traceStar(ctx: CanvasRenderingContext2D, radius: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Local centered coordinates; the caller owns layer transforms, effects and masks. */
export function drawParticles(
  ctx: CanvasRenderingContext2D,
  settings: ParticleSettings,
  time: number,
  width: number,
  height: number,
  color: string,
  image?: HTMLImageElement | null,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-width / 2, -height / 2, width, height);
  ctx.clip();
  ctx.fillStyle = color;
  const alpha = ctx.globalAlpha;
  const shape = settings.shape ?? (settings.preset === "confetti" ? "square" : "circle");
  for (const p of sampleParticles(settings, time, width, height)) {
    ctx.save();
    ctx.globalAlpha = alpha * p.alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    if (shape === "image" && image?.naturalWidth && image.naturalHeight) {
      const w = p.size * 2;
      const h = w * image.naturalHeight / image.naturalWidth;
      ctx.drawImage(image, -w / 2, -h / 2, w, h);
    } else if (shape === "square") {
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
    } else if (shape === "star") {
      traceStar(ctx, p.size * 0.75);
      ctx.fill();
    } else if (shape === "triangle") {
      ctx.beginPath();
      ctx.moveTo(0, -p.size * 0.7);
      ctx.lineTo(p.size * 0.65, p.size * 0.55);
      ctx.lineTo(-p.size * 0.65, p.size * 0.55);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}
