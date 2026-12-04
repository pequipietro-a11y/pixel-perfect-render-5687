import type { Layer } from "@/lib/motion";
import { DEFAULT_PARTICLES, PARTICLE_PRESETS, type ParticleSettings } from "@/lib/particles";

export function ParticleControls({ layer, onUpdateLayer }: { layer: Layer; onUpdateLayer: (id: string, patch: Partial<Layer>) => void }) {
  const settings = layer.particles ?? DEFAULT_PARTICLES;
  const fields = [
    { key: "count", label: "Quantidade", min: 0, max: 500, step: 1, unit: "" },
    { key: "speed", label: "Velocidade", min: 0, max: 400, step: 1, unit: "px/s" },
    { key: "size", label: "Tamanho", min: 1, max: 30, step: 1, unit: "px" },
    { key: "life", label: "Duração da partícula", min: 0.5, max: 10, step: 0.5, unit: "s" },
    { key: "gravity", label: "Gravidade", min: -200, max: 200, step: 1, unit: "px/s²" },
    { key: "spread", label: "Dispersão", min: 0, max: 180, step: 1, unit: "°" },
  ] as const;
  return <section className="space-y-3 border-t border-border pt-3">
    <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Partículas</h3>
    <label className="block text-xs text-muted-foreground">Tipo
      <select className="num-field mt-1" value={settings.preset} onChange={(e) => {
        const preset = e.target.value as ParticleSettings["preset"];
        onUpdateLayer(layer.id, { particles: { ...PARTICLE_PRESETS[preset], seed: settings.seed } });
      }}><option value="sparks">Faíscas</option><option value="snow">Neve</option><option value="confetti">Confetes</option></select>
    </label>
    {fields.map((field) => <label key={field.key} className="block text-xs text-muted-foreground">
      {field.label} · {settings[field.key]} {field.unit}
      <input aria-label={field.label} className="mt-1 w-full accent-primary" type="range" min={field.min} max={field.max} step={field.step} value={settings[field.key]} onChange={(e) => onUpdateLayer(layer.id, { particles: { ...settings, [field.key]: Number(e.target.value) } })} />
    </label>)}
  </section>;
}