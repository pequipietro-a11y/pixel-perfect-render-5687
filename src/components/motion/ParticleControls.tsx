import type { Layer } from "@/lib/motion";
import { DEFAULT_PARTICLES, PARTICLE_PRESETS, type ParticleSettings, type ParticleShape } from "@/lib/particles";

export function ParticleControls({ layer, onUpdateLayer }: { layer: Layer; onUpdateLayer: (id: string, patch: Partial<Layer>) => void }) {
  const settings = { ...DEFAULT_PARTICLES, ...layer.particles };
  const fields = [
    { key: "count", label: "Quantidade", min: 0, max: 500, step: 1, unit: "" },
    { key: "speed", label: "Velocidade", min: 0, max: 400, step: 1, unit: "px/s" },
    { key: "size", label: "Tamanho", min: 1, max: 30, step: 1, unit: "px" },
    { key: "life", label: "Duração da partícula", min: 0.5, max: 10, step: 0.5, unit: "s" },
    { key: "gravity", label: "Gravidade", min: -200, max: 200, step: 1, unit: "px/s²" },
    { key: "spread", label: "Dispersão", min: 0, max: 180, step: 1, unit: "°" },
    { key: "spin", label: "Giro da partícula", min: -360, max: 360, step: 5, unit: "°/s" },
    { key: "pulse", label: "Pulso do tamanho", min: 0, max: 100, step: 5, unit: "%" },
  ] as const;
  const update = (patch: Partial<ParticleSettings>) => onUpdateLayer(layer.id, { particles: { ...settings, ...patch } });
  return <section className="space-y-3 border-t border-border pt-3">
    <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Partículas</h3>
    <label className="block text-xs text-muted-foreground">Tipo de movimento
      <select className="num-field mt-1" value={settings.preset} onChange={(e) => {
        const preset = e.target.value as ParticleSettings["preset"];
        onUpdateLayer(layer.id, { particles: { ...PARTICLE_PRESETS[preset], seed: settings.seed } });
      }}><option value="sparks">Faíscas</option><option value="snow">Neve</option><option value="confetti">Confetes</option></select>
    </label>
    <label className="block text-xs text-muted-foreground">Forma da partícula
      <select aria-label="Forma da partícula" className="num-field mt-1" value={settings.shape} onChange={(e) => update({ shape: e.target.value as ParticleShape })}>
        <option value="circle">Círculo</option>
        <option value="square">Quadrado</option>
        <option value="star">Estrela</option>
        <option value="triangle">Triângulo</option>
        <option value="image" disabled={!settings.image}>Minha imagem</option>
      </select>
    </label>
    <label className="tool-btn flex cursor-pointer items-center justify-center text-xs">
      {settings.image ? "Trocar imagem da partícula" : "Enviar imagem da partícula"}
      <input
        aria-label="Imagem da própria partícula"
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => update({ image: String(reader.result), shape: "image" });
          reader.readAsDataURL(file);
          e.target.value = "";
        }}
      />
    </label>
    {settings.image && <p className="text-[10px] text-muted-foreground">Imagem própria pronta. Escolha “Minha imagem” na forma.</p>}
    {fields.map((field) => <label key={field.key} className="block text-xs text-muted-foreground">
      {field.label} · {settings[field.key]} {field.unit}
      <input aria-label={field.label} className="mt-1 w-full accent-primary" type="range" min={field.min} max={field.max} step={field.step} value={settings[field.key]} onChange={(e) => update({ [field.key]: Number(e.target.value) })} />
    </label>)}
  </section>;
}
