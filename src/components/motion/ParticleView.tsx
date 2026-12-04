import { useEffect, useRef } from "react";
import type { Layer } from "@/lib/motion";
import { DEFAULT_PARTICLES, drawParticles } from "@/lib/particles";

export function ParticleView({ layer, time }: { layer: Layer; time: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    drawParticles(ctx, layer.particles ?? DEFAULT_PARTICLES, time, canvas.width, canvas.height, layer.color);
    ctx.restore();
  }, [layer, time]);
  return <canvas ref={ref} width={Math.max(1, Math.round(layer.width))} height={Math.max(1, Math.round(layer.height))} className="h-full w-full" aria-label={layer.name} />;
}