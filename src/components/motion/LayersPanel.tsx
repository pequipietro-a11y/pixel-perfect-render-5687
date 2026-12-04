import type { Layer, LayerKind } from "@/lib/motion";
import { Button } from "@/components/ui/button";
import { Sparkles } from "lucide-react";

interface Props {
  layers: Layer[];
  selectedId: string | null;
  onSelect: (id: string, additive?: boolean) => void;
  multiIds: string[];
  onMerge: () => void;
  onAdd: (kind: LayerKind) => void;
  onToggleVisible: (id: string) => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, dir: -1 | 1) => void;
  onImportImage: (file: File) => void;
  onImportVideo: (file: File) => void;
  onImport3D: (file: File) => void;
}

export function LayersPanel({
  layers,
  selectedId,
  onSelect,
  onAdd,
  onToggleVisible,
  onDelete,
  onReorder,
  onImportImage,
  onImportVideo,
  onImport3D,
  multiIds,
  onMerge,
}: Props) {
  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden p-3">
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Ativos
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <Button variant="outline" className="col-span-2 h-7 text-xs" onClick={() => onAdd("particles")}><Sparkles className="h-3 w-3" />Partículas</Button>
          <button className="tool-btn" onClick={() => onAdd("rect")}>
            Retângulo
          </button>
          <button className="tool-btn" onClick={() => onAdd("ellipse")}>
            Elipse
          </button>
          <button className="tool-btn" onClick={() => onAdd("text")}>
            Texto
          </button>
          <label className="tool-btn cursor-pointer">
            Imagem
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportImage(f);
                e.target.value = "";
              }}
            />
          </label>
          <label className="tool-btn cursor-pointer">
            Objeto 3D
            <input
              type="file"
              accept=".glb,.gltf,.obj"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport3D(f);
                e.target.value = "";
              }}
            />
          </label>
          <label className="tool-btn cursor-pointer">
            Vídeo
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportVideo(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Camadas
        </h2>
        <button className="tool-btn mt-2 w-full" disabled={multiIds.length < 2} onClick={onMerge}
          title="Segure Ctrl ou Shift e clique nas camadas para selecionar várias">
          Juntar {multiIds.length >= 2 ? `(${multiIds.length})` : "camadas"}
        </button>
        <p className="mt-1 text-[10px] text-muted-foreground">Ctrl/Shift + clique para selecionar várias.</p>
        <div className="mt-2 flex-1 space-y-1 overflow-y-auto pr-1">
          {layers.map((layer, i) => (
            <div
              key={layer.id}
              onClick={(e) => onSelect(layer.id, e.ctrlKey || e.metaKey || e.shiftKey)}
              className={`group flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-xs transition-colors ${
                layer.id === selectedId || multiIds.includes(layer.id)
                  ? "border-primary bg-panel-raised"
                  : "border-border bg-panel hover:bg-panel-raised"
              }`}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleVisible(layer.id);
                }}
                className={`h-3 w-3 shrink-0 rounded-full border ${
                  layer.visible ? "border-transparent" : "border-muted-foreground"
                }`}
                style={{
                  background: layer.visible ? layer.color : "transparent",
                }}
                title="Mostrar/ocultar"
              />
              <span className="flex-1 truncate">{layer.name}</span>
              <span className="opacity-0 transition-opacity group-hover:opacity-100">
                <button
                  className="px-1 text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    onReorder(layer.id, -1);
                  }}
                  disabled={i === 0}
                >
                  ↑
                </button>
                <button
                  className="px-1 text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    onReorder(layer.id, 1);
                  }}
                  disabled={i === layers.length - 1}
                >
                  ↓
                </button>
                <button
                  className="px-1 text-muted-foreground hover:text-destructive"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(layer.id);
                  }}
                >
                  ✕
                </button>
              </span>
            </div>
          ))}
          {!layers.length && (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Nenhuma camada ainda.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
