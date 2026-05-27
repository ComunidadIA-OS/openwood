import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { useTourStore } from "@/stores/tour-store";

type Placement = "right" | "left" | "top" | "bottom" | "center";

type TourStep = {
  /** Ruta a la que navegar antes de mostrar el paso. */
  path?: string;
  /** Selector CSS del elemento que se destaca. Si no se indica, el tooltip va centrado. */
  target?: string;
  placement?: Placement;
  title: string;
  body: string;
  /** Phosphor icon (sin el prefijo "ph"). */
  icon?: string;
};

const STEPS: TourStep[] = [
  {
    path: "/",
    placement: "center",
    icon: "ph-hand-waving",
    title: "Bienvenido a OpenWood",
    body: "Te enseño cómo funciona en menos de un minuto. Puedes saltar el tour cuando quieras, lo tienes siempre disponible en el menú de la izquierda.",
  },
  {
    path: "/",
    target: '[data-tour="proyectos"]',
    placement: "right",
    icon: "ph-folders",
    title: "Proyectos",
    body: "Aquí viven tus presupuestos. Cada proyecto es un mueble: subes una foto, OpenWood lo analiza con IA y te devuelve la lista de piezas, las medidas y el precio estimado.",
  },
  {
    path: "/",
    target: '[data-tour="clientes"]',
    placement: "right",
    icon: "ph-users",
    title: "Clientes",
    body: "Tu agenda de clientes. Guarda nombre, teléfono, email y dirección una sola vez y vincúlalos a cada proyecto. Sus datos aparecen automáticamente en el PDF del presupuesto.",
  },
  {
    path: "/",
    target: '[data-tour="perfil"]',
    placement: "right",
    icon: "ph-storefront",
    title: "Mi taller",
    body: "Tus datos profesionales: logo, dirección, teléfono y email. Es la información que va impresa en cada presupuesto que envías al cliente.",
  },
  {
    path: "/",
    target: '[data-tour="nuevo-proyecto"]',
    placement: "bottom",
    icon: "ph-plus",
    title: "Crea tu primer proyecto",
    body: "Pulsa aquí, le pones nombre, eliges el cliente (o lo creas en el momento), subes una foto del mueble y dejas que la IA haga el resto.",
  },
  {
    path: "/",
    placement: "center",
    icon: "ph-check-circle",
    title: "¡Todo listo!",
    body: "Ya tienes lo básico. Si en algún momento necesitas repasarlo, vuelve a pulsar «Tour guiado» en la parte inferior del menú.",
  },
];

const PAD = 8; // padding del spotlight alrededor del target
const GAP = 16; // separación entre target y tooltip
const EDGE = 16; // margen mínimo respecto a los bordes del viewport
const TOOLTIP_W = 360; // ancho deseado del tooltip
const TOOLTIP_W_MAX_PCT = 0.92; // % máximo del viewport

type Rect = { top: number; left: number; width: number; height: number };
type Size = { width: number; height: number };

export default function Tour() {
  const running = useTourStore((s) => s.running);
  const step = useTourStore((s) => s.step);
  const next = useTourStore((s) => s.next);
  const prev = useTourStore((s) => s.prev);
  const finish = useTourStore((s) => s.finish);

  const navigate = useNavigate();
  const location = useLocation();
  const [rect, setRect] = useState<Rect | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  // Tamaño real del tooltip — medido en cada cambio de paso para que el
  // clamping al viewport sea correcto y nunca se desborde.
  const [tooltipSize, setTooltipSize] = useState<Size>({
    width: TOOLTIP_W,
    height: 260,
  });

  const current = STEPS[step];
  const total = STEPS.length;
  const isFirst = step === 0;
  const isLast = step === total - 1;

  // Navegar a la ruta del paso si toca
  useEffect(() => {
    if (!running || !current) return;
    if (current.path && current.path !== location.pathname) {
      navigate(current.path);
    }
  }, [running, current, location.pathname, navigate]);

  // Localizar el target y actualizar la posición en scroll/resize
  useEffect(() => {
    if (!running || !current) {
      setRect(null);
      return;
    }
    if (!current.target) {
      setRect(null);
      return;
    }

    let frame = 0;
    function measure() {
      const el = document.querySelector(current.target!);
      if (!el) {
        // El elemento puede aún no estar montado (acabamos de navegar);
        // reintentamos en el siguiente frame hasta que aparezca.
        frame = requestAnimationFrame(measure);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    }
    measure();

    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [running, current]);

  // Medir el tamaño real del tooltip cada vez que cambia el paso (el texto
  // varía y por tanto la altura). Sin esto, el clamping al viewport asume
  // un alto estimado y el tooltip puede salirse.
  useLayoutEffect(() => {
    if (!running) return;
    const el = tooltipRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setTooltipSize((prev) => {
      if (
        Math.abs(prev.width - r.width) < 0.5 &&
        Math.abs(prev.height - r.height) < 0.5
      )
        return prev;
      return { width: r.width, height: r.height };
    });
  }, [running, step, rect]);

  // ESC cierra
  useEffect(() => {
    if (!running) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight") {
        if (isLast) finish();
        else next();
      } else if (e.key === "ArrowLeft" && !isFirst) prev();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running, isFirst, isLast, finish, next, prev]);

  if (!running || !current) return null;

  // Calcular spotlight (con padding) y posición del tooltip
  const spot = rect
    ? {
        top: rect.top - PAD,
        left: rect.left - PAD,
        width: rect.width + PAD * 2,
        height: rect.height + PAD * 2,
      }
    : null;

  const tooltipPos = computeTooltipPosition(
    spot,
    current.placement ?? "center",
    tooltipSize,
  );

  return (
    <div className="fixed inset-0 z-[100]">
      {/* Capa de oscurecimiento con "hueco" rectangular para el target */}
      {spot ? (
        <>
          {/* arriba */}
          <div
            className="absolute bg-black/55 backdrop-blur-[1px] transition-all"
            style={{ left: 0, top: 0, right: 0, height: spot.top }}
          />
          {/* abajo */}
          <div
            className="absolute bg-black/55 backdrop-blur-[1px] transition-all"
            style={{ left: 0, top: spot.top + spot.height, right: 0, bottom: 0 }}
          />
          {/* izquierda */}
          <div
            className="absolute bg-black/55 backdrop-blur-[1px] transition-all"
            style={{
              left: 0,
              top: spot.top,
              width: spot.left,
              height: spot.height,
            }}
          />
          {/* derecha */}
          <div
            className="absolute bg-black/55 backdrop-blur-[1px] transition-all"
            style={{
              left: spot.left + spot.width,
              top: spot.top,
              right: 0,
              height: spot.height,
            }}
          />
          {/* Anillo + sombra alrededor del target */}
          <div
            className="pointer-events-none absolute rounded-lg ring-2 ring-primary ring-offset-2 ring-offset-background/40 transition-all"
            style={{
              top: spot.top,
              left: spot.left,
              width: spot.width,
              height: spot.height,
              boxShadow: "0 0 0 9999px rgba(0,0,0,0.0)",
            }}
          />
        </>
      ) : (
        <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px]" />
      )}

      {/* Tooltip */}
      <div
        ref={tooltipRef}
        className="absolute w-[360px] max-w-[92vw] rounded-xl border border-border bg-card p-5 text-card-foreground shadow-2xl"
        style={tooltipPos}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
      >
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
            <i className={`ph-duotone ${current.icon ?? "ph-info"} text-xl`} />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="tour-title"
              className="text-base font-semibold tracking-tight"
            >
              {current.title}
            </h3>
            <p className="text-xs text-muted-foreground">
              Paso {step + 1} de {total}
            </p>
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Saltar tour"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <i className="ph ph-x text-base" />
          </button>
        </div>

        <p className="mb-5 text-sm leading-relaxed text-muted-foreground">
          {current.body}
        </p>

        {/* Indicador de pasos */}
        <div className="mb-4 flex items-center justify-center gap-1.5">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={[
                "h-1.5 rounded-full transition-all",
                i === step ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/30",
              ].join(" ")}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          {isLast ? (
            <span />
          ) : (
            <button
              type="button"
              onClick={finish}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-md px-2 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
            >
              Saltar tour
            </button>
          )}
          <div className="flex gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={prev}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium whitespace-nowrap transition-colors hover:bg-accent"
              >
                <i className="ph-bold ph-arrow-left" /> Anterior
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? finish() : next())}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {isLast ? (
                <>
                  Empezar
                  <i className="ph-bold ph-check" />
                </>
              ) : (
                <>
                  Siguiente
                  <i className="ph-bold ph-arrow-right" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Calcula `top`/`left` absolutos para el tooltip, garantizando que su rect
 * completo (top..top+height, left..left+width) entre dentro del viewport con
 * un margen `EDGE`. Nunca se desborda por ningún borde.
 *
 * Estrategia: intenta colocar el tooltip en la `placement` deseada relativa
 * al spot. Después clampa al viewport. Si la `placement` original no cabe,
 * prueba el lado opuesto antes del clamping.
 */
function computeTooltipPosition(
  spot: Rect | null,
  placement: Placement,
  size: Size,
): React.CSSProperties {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;

  // Ancho efectivo del tooltip: respeta la regla CSS `w-[360px] max-w-[92vw]`
  const tw = Math.min(size.width, TOOLTIP_W, vw * TOOLTIP_W_MAX_PCT);
  const th = size.height;

  // Sin target o centrado → centramos en viewport (con margen seguro)
  if (!spot || placement === "center") {
    return {
      top: clamp((vh - th) / 2, EDGE, Math.max(EDGE, vh - th - EDGE)),
      left: clamp((vw - tw) / 2, EDGE, Math.max(EDGE, vw - tw - EDGE)),
    };
  }

  // Espacio disponible en cada lado del spot
  const spaceRight = vw - (spot.left + spot.width) - GAP - EDGE;
  const spaceLeft = spot.left - GAP - EDGE;
  const spaceBottom = vh - (spot.top + spot.height) - GAP - EDGE;
  const spaceTop = spot.top - GAP - EDGE;

  // Si el placement preferido no tiene sitio, prueba el lado opuesto
  let effective: Placement = placement;
  if (placement === "right" && spaceRight < tw && spaceLeft >= tw)
    effective = "left";
  else if (placement === "left" && spaceLeft < tw && spaceRight >= tw)
    effective = "right";
  else if (placement === "bottom" && spaceBottom < th && spaceTop >= th)
    effective = "top";
  else if (placement === "top" && spaceTop < th && spaceBottom >= th)
    effective = "bottom";

  let top = 0;
  let left = 0;
  switch (effective) {
    case "right":
      left = spot.left + spot.width + GAP;
      top = spot.top + spot.height / 2 - th / 2;
      break;
    case "left":
      left = spot.left - tw - GAP;
      top = spot.top + spot.height / 2 - th / 2;
      break;
    case "top":
      top = spot.top - th - GAP;
      left = spot.left + spot.width / 2 - tw / 2;
      break;
    case "bottom":
    default:
      top = spot.top + spot.height + GAP;
      left = spot.left + spot.width / 2 - tw / 2;
      break;
  }

  // Clamping final al viewport — garantía dura de que nunca se desborda
  left = clamp(left, EDGE, Math.max(EDGE, vw - tw - EDGE));
  top = clamp(top, EDGE, Math.max(EDGE, vh - th - EDGE));

  return { top, left };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
