type Step = "foto" | "piezas" | "presupuesto";

const steps: Array<{ key: Step; label: string }> = [
  { key: "foto", label: "Foto" },
  { key: "piezas", label: "Piezas" },
  { key: "presupuesto", label: "Presupuesto" },
];

export default function StepIndicator({ current }: { current: Step }) {
  const currentIndex = steps.findIndex((s) => s.key === current);
  return (
    <nav className="flex items-center gap-2 text-xs font-medium">
      {steps.map((s, i) => {
        const state = i < currentIndex ? "done" : i === currentIndex ? "active" : "pending";
        return (
          <span key={s.key} className="flex items-center gap-2">
            <span
              className={[
                "inline-flex items-center gap-1.5",
                state === "pending" ? "text-muted-foreground" : "text-foreground",
              ].join(" ")}
            >
              <span
                className={[
                  "inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold",
                  state === "active"
                    ? "bg-primary text-primary-foreground"
                    : state === "done"
                      ? "bg-success text-success-foreground"
                      : "border border-input bg-background",
                ].join(" ")}
              >
                {state === "done" ? <i className="ph-bold ph-check" /> : i + 1}
              </span>
              {s.label}
            </span>
            {i < steps.length - 1 && <i className="ph ph-caret-right text-muted-foreground" />}
          </span>
        );
      })}
    </nav>
  );
}
