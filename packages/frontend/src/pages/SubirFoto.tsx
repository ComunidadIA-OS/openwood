import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";

import StepIndicator from "@/components/StepIndicator";
import { useUploadImagen } from "@/hooks/imagen";
import { useFlowStore } from "@/stores/flow-store";

const ACCEPT = "image/jpeg,image/png,image/webp";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function SubirFoto() {
  const { id } = useParams();
  const navigate = useNavigate();
  const project = useFlowStore((s) => s.project);
  const photo = useFlowStore((s) => s.photo);
  const setPhoto = useFlowStore((s) => s.setPhoto);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const uploadImagen = useUploadImagen();

  function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Solo se admiten imágenes JPG, PNG o WebP");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("La imagen supera los 10 MB");
      return;
    }
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (e) => {
      setPhoto({
        dataUrl: String(e.target?.result ?? ""),
        name: file.name,
        size: file.size,
      });
    };
    reader.readAsDataURL(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  function resetUpload() {
    setPhoto(null);
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleExit() {
    if (confirm("¿Salir del proyecto sin guardar?")) {
      toast.info("Proyecto descartado");
      navigate("/proyectos");
    }
  }

  async function goToProcessing() {
    if (!selectedFile || !photo) return;
    const proyectoId = Number(id);
    if (!Number.isFinite(proyectoId)) {
      toast.error("Proyecto inválido");
      return;
    }
    try {
      const imagen = await uploadImagen.mutateAsync({
        proyectoId,
        file: selectedFile,
      });
      setPhoto({ ...photo, imagenId: imagen.id });
      navigate(`/proyecto/${id}/procesando`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al subir la foto");
    }
  }

  const projectName = project?.name || "Nuevo proyecto";

  return (
    <>
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-background px-8">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link to="/proyectos" className="hover:text-foreground">
            Proyectos
          </Link>
          <i className="ph ph-caret-right text-xs" />
          <span className="font-medium text-foreground">{projectName}</span>
        </div>
        <button
          type="button"
          onClick={handleExit}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <i className="ph ph-sign-out" />
          Salir
        </button>
      </header>

      <section className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <div className="mb-8">
            <StepIndicator current="foto" />
          </div>

          <div className="mb-8">
            <h1 className="mb-2 text-3xl font-bold tracking-tight">Sube la foto del mueble</h1>
            <p className="text-base leading-relaxed text-muted-foreground">
              Una imagen clara del mueble que ha enviado tu cliente. La IA la analizará para
              detectar las piezas, materiales y medidas aproximadas.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />

          {photo ? (
            <div className="mb-6 flex items-center gap-4 rounded-lg border border-border bg-card p-4">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md bg-muted">
                <img
                  src={photo.dataUrl}
                  alt="Vista previa"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{photo.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatSize(photo.size)} ·{" "}
                  <span className="font-medium text-success">
                    <i className="ph-fill ph-check-circle align-[-2px]" /> Subida correctamente
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={resetUpload}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium transition-colors hover:bg-accent"
              >
                <i className="ph ph-arrow-clockwise" />
                Cambiar
              </button>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={[
                "mb-6 cursor-pointer rounded-lg border-2 border-dashed bg-card transition-colors",
                dragging ? "border-primary bg-primary/5" : "border-input hover:bg-accent/40",
              ].join(" ")}
            >
              <div className="flex flex-col items-center justify-center px-6 py-16">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                  <i className="ph-duotone ph-image-square text-3xl text-primary" />
                </div>
                <p className="mb-1 text-base font-semibold">
                  Arrastra una foto aquí o{" "}
                  <span className="text-primary underline-offset-4 hover:underline">
                    elige un archivo
                  </span>
                </p>
                <p className="text-sm text-muted-foreground">JPG, PNG o WebP · máximo 10 MB</p>
              </div>
            </div>
          )}

          <div className="mb-6 rounded-lg border border-border bg-card p-5">
            <div className="flex items-start gap-3">
              <i className="ph ph-lightbulb mt-0.5 shrink-0 text-xl text-foreground" />
              <div className="flex-1">
                <h3 className="mb-2 text-sm font-semibold">
                  El análisis es más preciso cuando la foto:
                </h3>
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  {[
                    "Muestra un único mueble, sin otros alrededor que puedan confundir la detección",
                    "Recoge el mueble completo, sin recortes ni objetos delante",
                    "Tiene iluminación uniforme, sin sombras fuertes",
                    "Incluye algún objeto cotidiano de tamaño conocido (un libro, una taza, una fruta) que sirva como referencia de escala",
                  ].map((tip) => (
                    <li key={tip} className="flex items-start gap-2">
                      <i className="ph ph-check mt-0.5 shrink-0 text-success" />
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <i className="ph ph-info mt-0.5 shrink-0 text-base" />
              <p>
                Para detectar las piezas, OpenWood{" "}
                <span className="font-medium text-foreground">envía la foto a Gemini (Google)</span>
                . La imagen sale de tu equipo durante el análisis. Los datos de tus clientes sí se
                guardan solo en tu equipo.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="flex shrink-0 items-center justify-between border-t border-border bg-background px-8 py-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <i className="ph-bold ph-arrow-left" />
          Volver
        </button>
        <button
          type="button"
          disabled={!photo || uploadImagen.isPending}
          onClick={goToProcessing}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploadImagen.isPending ? "Subiendo…" : "Continuar"}
          <i className="ph-bold ph-arrow-right" />
        </button>
      </footer>
    </>
  );
}
