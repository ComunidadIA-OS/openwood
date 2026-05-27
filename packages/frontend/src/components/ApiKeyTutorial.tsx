import { useEffect, useRef, useState } from "react";

type Step = {
  num: number;
  title: string;
  description: string;
  /** Mock visual del paso. */
  visual: React.ReactNode;
};

const STEPS: Step[] = [
  {
    num: 1,
    title: "Entra en Google AI Studio",
    description: "Ve al sitio web oficial: aistudio.google.com",
    visual: <Step1Visual />,
  },
  {
    num: 2,
    title: "Inicia sesión",
    description: "Hazlo con tu cuenta habitual de Google (Gmail).",
    visual: <Step2Visual />,
  },
  {
    num: 3,
    title: 'Abre "Get API key"',
    description:
      'En el menú lateral izquierdo, abajo del todo, verás la opción "Get API key" con un icono de llave. Haz clic ahí.',
    visual: <Step3Visual />,
  },
  {
    num: 4,
    title: 'Pulsa "Create API key"',
    description:
      'Llegarás a la pantalla "API Keys". El botón "Create API key" está arriba a la derecha. Púlsalo.',
    visual: <Step4Visual />,
  },
  {
    num: 5,
    title: "Elige el proyecto",
    description:
      'Si es tu primera vez, selecciona "Create API key in new project" para que Google configure todo automáticamente.',
    visual: <Step5Visual />,
  },
  {
    num: 6,
    title: "Copia y guarda tu clave",
    description:
      "Se generará un código largo de letras y números. Cópialo inmediatamente — no podrás volver a verlo.",
    visual: <Step6Visual />,
  },
];

export default function ApiKeyTutorial({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);

  // Sincroniza el <dialog> nativo con la prop `open`
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      setStep(0);
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  // Atajos de teclado mientras está abierto
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight" && step < STEPS.length - 1) setStep(step + 1);
      else if (e.key === "ArrowLeft" && step > 0) setStep(step - 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step]);

  const current = STEPS[step];
  const isFirst = step === 0;
  const isLast = step === STEPS.length - 1;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="m-auto w-full max-w-2xl rounded-xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <header className="flex items-start justify-between gap-4 border-b border-border px-6 pt-5 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <i className="ph-duotone ph-key text-xl" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight">
              Cómo obtener tu API key de Gemini
            </h2>
            <p className="text-xs text-muted-foreground">
              Son sólo 6 pasos muy simples
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <i className="ph ph-x text-base" />
        </button>
      </header>

      <section className="px-6 py-6">
        <div className="grid items-center gap-5 sm:grid-cols-[1fr_1.1fr]">
          {/* Texto del paso */}
          <div>
            <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">
              {current.num}
            </div>
            <h3 className="mb-2 text-lg font-bold tracking-tight text-primary">
              {current.title}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {current.description}
            </p>
          </div>

          {/* Mock visual */}
          <div className="flex h-44 items-center justify-center rounded-lg border border-border bg-muted/30 p-4">
            {current.visual}
          </div>
        </div>
      </section>

      <footer className="flex items-center justify-between gap-3 border-t border-border bg-muted/30 px-6 py-4">
        {/* Indicador + flechas */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={isFirst}
            aria-label="Anterior"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input bg-background transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <i className="ph-bold ph-arrow-left text-sm" />
          </button>
          <div className="flex items-center gap-1.5">
            {STEPS.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setStep(i)}
                aria-label={`Paso ${i + 1}`}
                className={[
                  "h-2 rounded-full transition-all",
                  i === step
                    ? "w-6 bg-primary"
                    : "w-2 bg-muted-foreground/30 hover:bg-muted-foreground/60",
                ].join(" ")}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
            disabled={isLast}
            aria-label="Siguiente"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input bg-background transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <i className="ph-bold ph-arrow-right text-sm" />
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <i className="ph-bold ph-check" /> Ya tengo la API key
        </button>
      </footer>
    </dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Mocks visuales por paso. Estilo "captura de pantalla simplificada" con
// elementos HTML/CSS — más liviano que embeber imágenes externas y se
// adapta al sistema de tokens (border, muted, primary…)
// ─────────────────────────────────────────────────────────────────────────

function BrowserFrame({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <div className="w-full overflow-hidden rounded-md border border-border bg-background shadow-sm">
      <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-2.5 py-1.5">
        <span className="h-2 w-2 rounded-full bg-red-400/80" />
        <span className="h-2 w-2 rounded-full bg-amber-400/80" />
        <span className="h-2 w-2 rounded-full bg-green-400/80" />
        <div className="ml-2 flex h-4 flex-1 items-center rounded bg-background px-2 text-[9px] text-muted-foreground">
          <i className="ph ph-lock-key mr-1 text-[9px]" />
          {url}
        </div>
      </div>
      <div className="p-2">{children}</div>
    </div>
  );
}

function Step1Visual() {
  return (
    <BrowserFrame url="aistudio.google.com">
      <div className="rounded-md bg-[#1a1a1a] p-3 text-[10px] text-white">
        <div className="text-[8px] text-white/60">Google AI Studio</div>
        <div className="mt-1 leading-tight font-bold">
          Build with AI<br />models from Google
        </div>
        <div className="mt-2 inline-flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-[8px] font-semibold text-primary-foreground">
          Open Studio
        </div>
      </div>
    </BrowserFrame>
  );
}

function Step2Visual() {
  return (
    <div className="w-full max-w-[200px] rounded-md border border-border bg-background p-3 shadow-sm">
      <svg viewBox="0 0 60 20" className="mx-auto mb-2 h-3 w-auto" aria-hidden>
        <text
          x="0"
          y="14"
          fontSize="14"
          fontWeight="600"
          fontFamily="sans-serif"
        >
          <tspan fill="#4285F4">G</tspan>
          <tspan fill="#EA4335">o</tspan>
          <tspan fill="#FBBC05">o</tspan>
          <tspan fill="#4285F4">g</tspan>
          <tspan fill="#34A853">l</tspan>
          <tspan fill="#EA4335">e</tspan>
        </text>
      </svg>
      <div className="mb-2 text-center text-[10px] font-semibold">
        Iniciar sesión
      </div>
      <div className="mb-3 flex h-7 items-center gap-1.5 rounded border border-border bg-background px-2 text-[9px] text-muted-foreground">
        <i className="ph-fill ph-user-circle text-xs" />
        tucorreo@gmail.com
        <i className="ph ph-caret-down ml-auto text-[9px]" />
      </div>
      <div className="flex justify-end">
        <span className="rounded bg-primary px-2.5 py-0.5 text-[9px] font-semibold text-primary-foreground">
          Siguiente
        </span>
      </div>
    </div>
  );
}

function Step3Visual() {
  // Mock de la pantalla de Google AI Studio: sidebar oscuro a la izquierda
  // con "Get API key" destacado abajo (que es donde está realmente).
  return (
    <div className="flex w-full max-w-[260px] overflow-hidden rounded-md border border-border bg-[#0e0f12] text-white shadow-sm">
      {/* Sidebar */}
      <div className="flex w-[60%] shrink-0 flex-col gap-2 border-r border-white/10 p-2 text-[8px]">
        <div className="truncate text-[8.5px] font-semibold">
          Google AI Studio
        </div>
        <div className="space-y-0.5 text-white/70">
          <div className="flex items-center gap-1">
            <i className="ph ph-play-circle" /> Playground
          </div>
          <div className="flex items-center gap-1 rounded bg-white/10 px-1 py-0.5 text-white">
            <i className="ph ph-cube" /> Build
          </div>
          <div className="flex items-center gap-1">
            <i className="ph ph-chart-bar" /> Dashboard
          </div>
        </div>
        <div className="mt-auto space-y-0.5 border-t border-white/10 pt-1.5 text-white/70">
          <div className="flex items-center gap-1">
            <i className="ph ph-magnifying-glass" /> Search
          </div>
          <div className="flex items-center gap-1">
            <i className="ph ph-bell" /> What&apos;s new
          </div>
          {/* Botón destacado — esto es lo que el usuario debe pulsar */}
          <div className="flex items-center gap-1 rounded bg-primary px-1.5 py-1 font-semibold text-primary-foreground shadow ring-1 ring-primary/60">
            <i className="ph-fill ph-key" /> Get API key
          </div>
          <div className="flex items-center gap-1">
            <i className="ph ph-gear" /> Settings
          </div>
        </div>
      </div>
      {/* Main area */}
      <div className="relative flex min-w-0 flex-1 flex-col p-2">
        <div className="truncate text-[8px] text-white/60">Welcome</div>
        <div className="mt-0.5 truncate text-[9px] font-semibold">
          What will you build?
        </div>
        <div className="mt-1.5 h-3 rounded border border-dashed border-white/15 bg-white/5" />
        {/* Flecha apuntando al botón Get API key */}
        <i className="ph-bold ph-arrow-bend-down-left mt-auto text-[10px] text-primary" />
      </div>
    </div>
  );
}

function Step4Visual() {
  // Mock de la pantalla "API Keys": header con título a la izquierda y el
  // botón "Create API key" arriba a la derecha (que es donde está realmente).
  return (
    <div className="w-full overflow-hidden rounded-md border border-border bg-background shadow-sm">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-[11px] font-semibold">API Keys</span>
        <div className="flex items-center gap-1.5">
          <span className="text-[8px] text-muted-foreground">
            <i className="ph ph-file-text mr-0.5" /> API quickstart
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-primary px-2 py-1 text-[9px] font-semibold text-primary-foreground shadow ring-1 ring-primary/60">
            <i className="ph-fill ph-key" /> Create API key
          </span>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center px-3 py-4">
        <i className="ph-duotone ph-sparkle text-2xl text-muted-foreground/50" />
        <p className="mt-1 text-center text-[8px] text-muted-foreground">
          Can't find your API keys here?
        </p>
      </div>
    </div>
  );
}

function Step5Visual() {
  return (
    <div className="w-full max-w-[240px] rounded-md border border-border bg-background p-3 shadow-sm">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] font-semibold">Create API key</span>
        <i className="ph ph-x text-[10px] text-muted-foreground" />
      </div>
      <div className="mb-2 text-[8px] text-muted-foreground">Choose a project</div>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 rounded-md bg-primary/15 px-2 py-1.5 ring-1 ring-primary/40">
          <span className="flex h-3 w-3 items-center justify-center rounded-full border-2 border-primary">
            <span className="h-1 w-1 rounded-full bg-primary" />
          </span>
          <div className="min-w-0">
            <div className="text-[9px] font-semibold text-primary">
              Create in new project
            </div>
            <div className="text-[7px] text-primary/70">Recommended</div>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
          <span className="h-3 w-3 rounded-full border-2 border-muted-foreground/40" />
          <span className="text-[9px] text-muted-foreground">
            Use existing project
          </span>
        </div>
      </div>
      <div className="mt-2 flex justify-end gap-1">
        <span className="rounded px-2 py-0.5 text-[8px] text-muted-foreground">
          Cancel
        </span>
        <span className="rounded bg-foreground px-2 py-0.5 text-[8px] font-semibold text-background">
          Continue
        </span>
      </div>
    </div>
  );
}

function Step6Visual() {
  return (
    <div className="w-full max-w-[260px] rounded-md border border-border bg-background p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-semibold">Your API key</span>
        <i className="ph ph-x text-[10px] text-muted-foreground" />
      </div>
      <div className="flex items-center gap-1.5 rounded-md border border-green-400/50 bg-green-50 px-2 py-1.5 dark:bg-green-950/30">
        <code className="flex-1 truncate text-[9px] font-mono text-green-700 dark:text-green-300">
          AIzaSyC8Xyz1234abcd…
        </code>
        <button
          type="button"
          aria-label="Copiar"
          className="flex h-5 w-5 items-center justify-center rounded text-green-700 hover:bg-green-100 dark:text-green-300"
          tabIndex={-1}
        >
          <i className="ph ph-copy text-[10px]" />
        </button>
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-green-500 text-white">
          <i className="ph-bold ph-check text-[8px]" />
        </span>
      </div>
      <p className="mt-2 text-[8px] leading-tight text-muted-foreground">
        Guarda esta clave en un lugar seguro. No podrás volver a verla.
      </p>
    </div>
  );
}
