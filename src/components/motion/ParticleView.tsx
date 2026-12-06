import { useEffect, useState, useRef } from "react";
import type { Layer } from "@/lib/motion";
import { DEFAULT_PARTICLES, drawParticles } from "@/lib/particles";

export function ParticleView({ layer, time }: { layer: Layer; time: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const settings = { ...DEFAULT_PARTICLES, ...layer.particles };
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const imageSrc = settings.image;
  useEffect(() => {
    if (!imageSrc) {
      setImage(null);
      return;
    }
    let active = true;
    const img = new Image();
    img.onload = () => { if (active) setImage(img); };
    img.src = imageSrc;
    return () => { active = false; };
  }, [imageSrc]);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    drawParticles(ctx, settings, time, canvas.width, canvas.height, layer.color, image);
    ctx.restore();
  }, [layer, time, image, settings]);
  return <canvas ref={ref} role="img" width={Math.max(1, Math.round(layer.width))} height={Math.max(1, Math.round(layer.height))} className="h-full w-full" aria-label={layer.name} />;
}
