import { isLayerActive, revealText } from "./motion";
import { applyMask } from "./layerMask";
import { DEFAULT_PARTICLES, drawParticles } from "./particles";
import { type Layer } from "@/lib/motion";
import { sampleRigLayer } from "@/lib/rig";
import { puppetDeformer } from "@/lib/puppet";
import { cameraOffsetAt, cameraViewAt, isOutsideFrame, type CameraMotion } from "@/lib/cameraTrack";
import { GIFEncoder, applyPalette, quantize } from "gifenc";

export interface Background {
  color: string;
  image?: string | undefined;
  video?: string | undefined;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

function loadVideo(src: string): Promise<HTMLVideoElement> {
  return new Promise((res, rej) => {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.onloadeddata = () => res(video);
    video.onerror = rej;
    video.src = src;
    video.load();
  });
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  if (!Number.isFinite(video.duration) || video.duration <= 0) return Promise.resolve();
  const target = time % video.duration;
  if (Math.abs(video.currentTime - target) < 1 / 120) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => resolve();
    video.addEventListener("seeked", done, { once: true });
    video.currentTime = target;
  });
}

function containRect(iw: number, ih: number, w: number, h: number) {
  const s = Math.min(w / iw, h / ih);
  return { w: iw * s, h: ih * s };
}

/** Builds a reusable 3D renderer (imported model or 3D text) for video export. */
async function buildExportRenderer(
  layer: Layer,
): Promise<import("@/lib/scene3d").ModelRenderer | null> {
  try {
    const { createModelRenderer } = await import("@/lib/scene3d");
    return await createModelRenderer(layer);
  } catch {
    return null;
  }
}

let warpTmp: HTMLCanvasElement | null = null;
function warpCanvas(W: number, H: number) {
  if (!warpTmp) warpTmp = document.createElement("canvas");
  if (warpTmp.width !== W) warpTmp.width = W;
  if (warpTmp.height !== H) warpTmp.height = H;
  return warpTmp;
}

/** Projects a rectangle with CSS-like perspective(900px) rotateX/Y/Z and draws it as a triangle mesh. */
export function drawPerspective(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
  v: Record<import("@/lib/motion").PropKey, number>,
  W: number,
  H: number,
  deform?: ReturnType<typeof puppetDeformer>,
) {
  const d = Math.PI / 180;
  const ax = (v.rotX ?? 0) * d;
  const ay = (v.rotY ?? 0) * d;
  const az = ((v.rotation ?? 0) + (v.rotZ ?? 0)) * d;
  const sx = (v.scaleX ?? 100) / 100;
  const sy = (v.scaleY ?? 100) / 100;
  const P = 900;
  const cx = W / 2 + (v.x ?? 0);
  const cy = H / 2 + (v.y ?? 0);
  // CSS order: rotateX, rotateY, rotateZ, scale applied right-to-left to the point.
  const project = (px: number, py: number): [number, number] => {
    const p = deform?.(px, py);
    let x = (p?.x ?? px) * sx;
    let y = (p?.y ?? py) * sy;
    let z = p?.z ?? 0;
    // rotateZ
    [x, y] = [x * Math.cos(az) - y * Math.sin(az), x * Math.sin(az) + y * Math.cos(az)];
    // rotateY
    [x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)];
    // rotateX
    [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
    const k = P / Math.max(1, P - z);
    return [cx + x * k, cy + y * k];
  };
  const N = deform ? 24 : 10;
  const grid: [number, number][][] = [];
  for (let j = 0; j <= N; j++) {
    const row: [number, number][] = [];
    for (let i = 0; i <= N; i++) row.push(project(-dw / 2 + (dw * i) / N, -dh / 2 + (dh * j) / N));
    grid.push(row);
  }
  const tri = (
    s0: [number, number], s1: [number, number], s2: [number, number],
    d0: [number, number], d1: [number, number], d2: [number, number],
  ) => {
    // Expand destination triangle slightly to hide seams.
    const mx = (d0[0] + d1[0] + d2[0]) / 3;
    const my = (d0[1] + d1[1] + d2[1]) / 3;
    const ex = (p: [number, number]): [number, number] => {
      const dx = p[0] - mx, dy = p[1] - my;
      const l = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / l) * 0.6, p[1] + (dy / l) * 0.6];
    };
    const [e0, e1, e2] = [ex(d0), ex(d1), ex(d2)];
    const den = s0[0] * (s1[1] - s2[1]) + s1[0] * (s2[1] - s0[1]) + s2[0] * (s0[1] - s1[1]);
    if (!den) return;
    const a = (d0[0] * (s1[1] - s2[1]) + d1[0] * (s2[1] - s0[1]) + d2[0] * (s0[1] - s1[1])) / den;
    const b = (d0[1] * (s1[1] - s2[1]) + d1[1] * (s2[1] - s0[1]) + d2[1] * (s0[1] - s1[1])) / den;
    const c = (d0[0] * (s2[0] - s1[0]) + d1[0] * (s0[0] - s2[0]) + d2[0] * (s1[0] - s0[0])) / den;
    const dd = (d0[1] * (s2[0] - s1[0]) + d1[1] * (s0[0] - s2[0]) + d2[1] * (s1[0] - s0[0])) / den;
    const e = (d0[0] * (s1[0] * s2[1] - s2[0] * s1[1]) + d1[0] * (s2[0] * s0[1] - s0[0] * s2[1]) + d2[0] * (s0[0] * s1[1] - s1[0] * s0[1])) / den;
    const f = (d0[1] * (s1[0] * s2[1] - s2[0] * s1[1]) + d1[1] * (s2[0] * s0[1] - s0[0] * s2[1]) + d2[1] * (s0[0] * s1[1] - s1[0] * s0[1])) / den;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(e0[0], e0[1]);
    ctx.lineTo(e1[0], e1[1]);
    ctx.lineTo(e2[0], e2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(a, b, c, dd, e, f);
    ctx.drawImage(src, 0, 0, sw, sh);
    ctx.restore();
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u0 = (sw * i) / N, u1 = (sw * (i + 1)) / N;
      const v0 = (sh * j) / N, v1 = (sh * (j + 1)) / N;
      const p00 = grid[j]?.[i], p10 = grid[j]?.[i + 1], p01 = grid[j + 1]?.[i], p11 = grid[j + 1]?.[i + 1];
      if (!p00 || !p10 || !p01 || !p11) continue;
      tri([u0, v0], [u1, v0], [u0, v1], p00, p10, p01);
      tri([u1, v0], [u1, v1], [u0, v1], p10, p11, p01);
    }
  }
}


function drawFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  layers: Layer[],
  time: number,
  bg: Background,
  images: Map<string, HTMLImageElement>,
  models: Map<string, import("@/lib/scene3d").ModelRenderer>,
  videos: Map<string, HTMLVideoElement>,
  cameraMotion?: CameraMotion | null,
) {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  ctx.fillStyle = bg.color;
  ctx.fillRect(0, 0, W, H);
  const bgVid = bg.video ? videos.get(bg.video) : undefined;
  if (bgVid && bgVid.videoWidth) {
    const s = Math.max(W / bgVid.videoWidth, H / bgVid.videoHeight);
    const w = bgVid.videoWidth * s;
    const h = bgVid.videoHeight * s;
    ctx.drawImage(bgVid, (W - w) / 2, (H - h) / 2, w, h);
  } else {
    const bgImg = bg.image ? images.get(bg.image) : undefined;
    if (bgImg) {
      const s = Math.max(W / bgImg.width, H / bgImg.height);
      const w = bgImg.width * s;
      const h = bgImg.height * s;
      ctx.drawImage(bgImg, (W - w) / 2, (H - h) / 2, w, h);
    }
  }
  ctx.restore();

  const matteSources = new Set<string>();
  layers.forEach((l, i) => { const above = layers[i - 1]; if (l.matte && above) matteSources.add(above.id); });
  for (const layer of [...layers].reverse()) {
    if (!layer.visible || !isLayerActive(layer, time)) continue;
    if (matteSources.has(layer.id)) continue;
    const matteLayer = layer.matte ? layers[layers.indexOf(layer) - 1] : undefined;
    if (layer.matte && matteLayer) {
      const content = document.createElement("canvas"); content.width = W; content.height = H;
      const cc = content.getContext("2d");
      const mc = document.createElement("canvas"); mc.width = W; mc.height = H;
      const mctx = mc.getContext("2d");
      if (cc && mctx) {
        const clear = { color: "rgba(0,0,0,0)" };
        drawFrame(cc, W, H, layers.map((l) => l.id === layer.id ? { ...l, matte: undefined } : { ...l, visible: false }), time, clear, images, models, videos, cameraMotion);
        drawFrame(mctx, W, H, layers.map((l) => l.id === matteLayer.id ? { ...l, visible: true } : { ...l, visible: false }), time, clear, images, models, videos, cameraMotion);
        cc.globalCompositeOperation = layer.matte === "invert" ? "destination-out" : "destination-in";
        cc.drawImage(mc, 0, 0);
        ctx.drawImage(content, 0, 0);
      }
      continue;
    }
    const v = sampleRigLayer(layer, layers, time);
    if (layer.followCamera && cameraMotion) {
      const off = cameraOffsetAt(cameraMotion, time);
      v.x += off.x;
      v.y += off.y;
    }
    const is3d = layer.kind === "model3d" || (layer.kind === "text" && layer.text3d);
    if (is3d && layer.followCamera && cameraMotion &&
      isOutsideFrame(v.x, v.y, layer.width * Math.abs(v.scaleX / 100), layer.height * Math.abs(v.scaleY / 100), W, H)) continue;
    const f: string[] = [];
    if (v.blur) f.push(`blur(${v.blur}px)`);
    if (v.glow) f.push(`drop-shadow(0 0 ${v.glow}px ${layer.color})`);
    if (v.shadow)
      f.push(`drop-shadow(0 ${v.shadow}px ${v.shadow * 1.4}px rgba(0,0,0,0.55))`);
    const filter = f.length ? f.join(" ") : "none";
    const alpha = Math.max(0, Math.min(1, v.opacity / 100));
    const blend: GlobalCompositeOperation =
      layer.blend === "normal" ? "source-over" : layer.blend;

    // True 3D perspective for media layers rotated in X/Y.
    let textCanvas: HTMLCanvasElement | undefined;
    if (layer.kind === "text" && !layer.text3d && (v.rotX || v.rotY)) {
      textCanvas = document.createElement("canvas");
      textCanvas.width = Math.max(1, layer.width);
      textCanvas.height = Math.max(1, layer.height);
      const tc = textCanvas.getContext("2d");
      if (tc) {
        tc.fillStyle = layer.color;
        tc.font = `bold ${layer.fontSize ?? 48}px "Space Grotesk", sans-serif`;
        tc.textAlign = "center";
        tc.textBaseline = "middle";
        tc.fillText(revealText(layer.text ?? "", v.reveal ?? 100), layer.width / 2, layer.height / 2);
      }
    }
    const deform = layer.kind === "image" && layer.rig?.deform ? puppetDeformer(layer.rig, time) : undefined;
    if ((layer.kind === "image" || layer.kind === "video" || textCanvas) && (v.rotX || v.rotY || deform)) {
      const src: CanvasImageSource | undefined = textCanvas ? textCanvas :
        layer.kind === "image"
          ? layer.src ? images.get(layer.src) : undefined
          : layer.src ? videos.get(layer.src) : undefined;
      if (src) {
        const sw = textCanvas ? textCanvas.width : layer.kind === "image" ? (src as HTMLImageElement).width : (src as HTMLVideoElement).videoWidth;
        const sh = textCanvas ? textCanvas.height : layer.kind === "image" ? (src as HTMLImageElement).height : (src as HTMLVideoElement).videoHeight;
        if (sw && sh) {
          const r = containRect(sw, sh, layer.width, layer.height);
          let warpSrc: CanvasImageSource = src;
          if (layer.mask) {
            const mc = document.createElement("canvas");
            mc.width = sw; mc.height = sh;
            mc.getContext("2d")?.drawImage(src, 0, 0, sw, sh);
            warpSrc = applyMask(mc, layer.mask);
          }
          const tmp = warpCanvas(W, H);
          const tctx = tmp.getContext("2d");
          if (tctx) {
            tctx.clearRect(0, 0, W, H);
            drawPerspective(tctx, warpSrc, sw, sh, r.w, r.h, v, W, H, deform);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.globalCompositeOperation = blend;
            ctx.filter = filter;
            ctx.drawImage(tmp, 0, 0);
            ctx.restore();
          }
        }
      }
      continue;
    }

    ctx.save();
    ctx.translate(W / 2 + v.x, H / 2 + v.y);
    if (!is3d) ctx.rotate(((v.rotation + v.rotZ) * Math.PI) / 180);
    ctx.scale(v.scaleX / 100, v.scaleY / 100);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = blend;
    ctx.filter = filter;
    const w = layer.width;
    const h = layer.height;
    const outer = ctx;
    let local: HTMLCanvasElement | undefined;
    if (layer.mask) {
      local = document.createElement("canvas");
      local.width = Math.max(1, Math.round(w));
      local.height = Math.max(1, Math.round(h));
      const lc = local.getContext("2d");
      if (lc) { lc.translate(w / 2, h / 2); ctx = lc; } else local = undefined;
    }
    if (is3d) {
      const model = models.get(layer.id);
      if (model) {
        const view = layer.followCamera && layer.cameraAngle && cameraMotion
          ? cameraViewAt(cameraMotion, time) : { x: 0, y: 0 };
        model.render(v.rotX + view.x, v.rotY + view.y, v.rotation + v.rotZ, time, layer.rig);
        ctx.drawImage(model.canvas, -w / 2, -h / 2, w, h);
      }
    } else if (layer.kind === "particles") {
      const settings = { ...DEFAULT_PARTICLES, ...layer.particles };
      drawParticles(ctx, settings, time, w, h, layer.color, settings.image ? images.get(settings.image) : undefined);
    } else if (layer.kind === "text") {
      ctx.fillStyle = layer.color;
      ctx.font = `bold ${layer.fontSize ?? 48}px "Space Grotesk", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(revealText(layer.text ?? "", v.reveal ?? 100), 0, 0);
    } else if (layer.kind === "image") {
      const img = layer.src ? images.get(layer.src) : undefined;
      if (img) {
        const r = containRect(img.width, img.height, w, h);
        ctx.drawImage(img, -r.w / 2, -r.h / 2, r.w, r.h);
      }
    } else if (layer.kind === "video") {
      const video = layer.src ? videos.get(layer.src) : undefined;
      if (video && video.videoWidth) {
        const r = containRect(video.videoWidth, video.videoHeight, w, h);
        ctx.drawImage(video, -r.w / 2, -r.h / 2, r.w, r.h);
      }
    } else if (layer.kind !== "model3d") {
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      if (layer.kind === "ellipse") ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      else ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(layer.radius, w / 2, h / 2));
      ctx.fill();
    }
    if (local && layer.mask) {
      ctx = outer;
      ctx.drawImage(applyMask(local, layer.mask), -w / 2, -h / 2);
    }
    ctx.restore();
  }
}

/** Renders the animation in real time into a video file (MP4 when supported). */
export async function exportVideo(opts: {
  layers: Layer[];
  duration: number;
  fps: number;
  width: number;
  height: number;
  background: Background;
  cameraMotion?: CameraMotion | null;
  onProgress?: (p: number) => void;
}): Promise<{ blob: Blob; ext: string }> {
  const { layers, duration, fps, width, height, background, cameraMotion, onProgress } = opts;
  const images = new Map<string, HTMLImageElement>();
  const srcs = [
    ...layers.filter((l) => l.kind === "image" && l.src).map((l) => l.src as string),
    ...layers.map((l) => l.particles?.image).filter((src): src is string => !!src),
    ...(background.image ? [background.image] : []),
  ];
  await Promise.all(
    srcs.map(async (s) => {
      try {
        images.set(s, await loadImage(s));
      } catch {
        /* ignore */
      }
    }),
  );
  await document.fonts?.ready;

  const videos = new Map<string, HTMLVideoElement>();
  const videoSrcs = [
    ...layers.filter((l) => l.kind === "video" && l.src).map((l) => l.src as string),
    ...(background.video ? [background.video] : []),
  ];
  await Promise.all(
    videoSrcs.map(async (src) => {
      try {
        videos.set(src, await loadVideo(src));
      } catch {
        /* ignore */
      }
    }),
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");

  const types = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm",
  ];
  const mime = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? "video/webm";
  const ext = mime.startsWith("video/mp4") ? "mp4" : "webm";

  const models = new Map<string, import("@/lib/scene3d").ModelRenderer>();
  for (const l of layers) {
    if (l.kind !== "model3d" && !(l.kind === "text" && l.text3d)) continue;
    try {
      const mc = await buildExportRenderer(l);
      if (mc) models.set(l.id, mc);
    } catch {
      /* ignore */
    }
  }

  await Promise.all([...videos.values()].map((video) => seekVideo(video, 0)));
  drawFrame(ctx, width, height, layers, 0, background, images, models, videos, cameraMotion);
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  // Play videos in real time instead of seeking every frame (seeking causes stutter).
  for (const video of videos.values()) {
    video.loop = true;
    void video.play().catch(() => undefined);
  }

  await new Promise<void>((resolve) => {
    const start = performance.now();
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      const frameTime = Math.min(t, duration);
      for (const video of videos.values()) {
        if (!Number.isFinite(video.duration) || video.duration <= 0) continue;
        const target = frameTime % video.duration;
        if (Math.abs(video.currentTime - target) > 0.25 && !video.seeking) video.currentTime = target;
      }
      drawFrame(ctx, width, height, layers, frameTime, background, images, models, videos, cameraMotion);
      onProgress?.(Math.min(1, t / duration));
      if (t >= duration) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  for (const video of videos.values()) video.pause();
  rec.stop();
  await done;
  for (const model of models.values()) model.dispose();
  return { blob: new Blob(chunks, { type: mime.split(";")[0] ?? mime }), ext };
}

/** Renders a looping GIF frame by frame; capped at 15 fps to keep downloads manageable. */
export async function exportGif(opts: {
  layers: Layer[];
  duration: number;
  fps: number;
  width: number;
  height: number;
  background: Background;
  cameraMotion?: CameraMotion | null;
  onProgress?: (p: number) => void;
}): Promise<Blob> {
  const { layers, duration, width, height, background, cameraMotion, onProgress } = opts;
  const frameFps = Math.max(1, Math.min(15, Math.round(opts.fps)));
  const frameCount = Math.max(1, Math.round(duration * frameFps));
  const images = new Map<string, HTMLImageElement>();
  const imageSrcs = [
    ...layers.filter((l) => l.kind === "image" && l.src).map((l) => l.src as string),
    ...layers.map((l) => l.particles?.image).filter((src): src is string => !!src),
    ...(background.image ? [background.image] : []),
  ];
  await Promise.all(imageSrcs.map(async (src) => {
    try { images.set(src, await loadImage(src)); } catch { /* ignore broken media */ }
  }));
  await document.fonts?.ready;

  const videos = new Map<string, HTMLVideoElement>();
  const videoSrcs = [
    ...layers.filter((l) => l.kind === "video" && l.src).map((l) => l.src as string),
    ...(background.video ? [background.video] : []),
  ];
  await Promise.all(videoSrcs.map(async (src) => {
    try { videos.set(src, await loadVideo(src)); } catch { /* ignore broken media */ }
  }));

  const models = new Map<string, import("@/lib/scene3d").ModelRenderer>();
  try {
    for (const layer of layers) {
      if (layer.kind !== "model3d" && !(layer.kind === "text" && layer.text3d)) continue;
      const renderer = await buildExportRenderer(layer);
      if (renderer) models.set(layer.id, renderer);
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas indisponível");
    const gif = GIFEncoder();
    const delay = Math.round(1000 / frameFps);
    for (let frame = 0; frame < frameCount; frame++) {
      const time = Math.min(duration, frame / frameFps);
      await Promise.all([...videos.values()].map((video) => seekVideo(video, time)));
      drawFrame(ctx, width, height, layers, time, background, images, models, videos, cameraMotion);
      const pixels = ctx.getImageData(0, 0, width, height).data;
      const palette = quantize(pixels, 256);
      const indexed = applyPalette(pixels, palette);
      gif.writeFrame(indexed, width, height, { palette, delay, repeat: 0 });
      onProgress?.((frame + 1) / frameCount);
      // Let the progress bar and the rest of the editor repaint between frames.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    gif.finish();
    const bytes = gif.bytes();
    return new Blob([bytes.buffer as ArrayBuffer], { type: "image/gif" });
  } finally {
    for (const model of models.values()) model.dispose();
  }
}

/** Flattens several layers at a given time into one transparent PNG, cropped to content. */
export async function flattenLayers(all: Layer[], ids: string[], time: number, W = 1280, H = 720) {
  const picked = all.filter((l) => ids.includes(l.id));
  const images = new Map<string, HTMLImageElement>();
  for (const l of picked) {
    if (l.kind === "image" && l.src) images.set(l.src, await loadImage(l.src));
    if (l.particles?.image) images.set(l.particles.image, await loadImage(l.particles.image));
  }
  const videos = new Map<string, HTMLVideoElement>();
  for (const l of picked) if (l.kind === "video" && l.src) {
    const v = await loadVideo(l.src); await seekVideo(v, time); videos.set(l.src, v);
  }
  const models = new Map<string, import("@/lib/scene3d").ModelRenderer>();
  for (const l of picked) if (l.kind === "model3d" || (l.kind === "text" && l.text3d)) {
    const m = await buildExportRenderer(l); if (m) models.set(l.id, m);
  }
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d"); if (!ctx) return null;
  drawFrame(ctx, W, H, picked, time, { color: "rgba(0,0,0,0)" }, images, models, videos);
  models.forEach((m) => m.dispose());
  const d = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((d[(y * W + x) * 4 + 3] ?? 0) > 2) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  out.getContext("2d")?.drawImage(c, x0, y0, w, h, 0, 0, w, h);
  return { src: out.toDataURL("image/png"), w, h, x: x0 + w / 2 - W / 2, y: y0 + h / 2 - H / 2 };
}

const matteImages = new Map<string, HTMLImageElement>();
/** Synchronous matte alpha for the stage (shapes, text and already-loaded images). */
export function stageMatteUrl(layers: Layer[], matteId: string, time: number, W: number, H: number) {
  const only = layers.map((l) => l.id === matteId ? { ...l, visible: true, matte: undefined } : { ...l, visible: false });
  for (const l of only) if (l.visible) {
    const src = l.kind === "image" ? l.src : l.particles?.image;
    if (src && !matteImages.has(src)) {
      const img = new Image(); img.src = src; matteImages.set(src, img);
    }
  }
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d"); if (!ctx) return "";
  const ready = new Map([...matteImages].filter(([, i]) => i.complete && i.naturalWidth));
  drawFrame(ctx, W, H, only, time, { color: "rgba(0,0,0,0)" }, ready, new Map(), new Map());
  return c.toDataURL("image/png");
}
