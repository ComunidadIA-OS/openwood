import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { useSaveTaller } from "@/hooks/taller";

export default function Bienvenida() {
  const navigate = useNavigate();
  const saveTaller = useSaveTaller();
  const [userName, setUserName] = useState("");
  const [workshopName, setWorkshopName] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const nombre_personal = userName.trim();
    const nombre_empresa = workshopName.trim();
    if (!nombre_personal || !nombre_empresa) return;
    try {
      await saveTaller.mutateAsync({
        nombre_personal,
        nombre_empresa,
        telefono: "",
        email: "",
        direccion: "",
        logo: "",
      });
      toast.success(`¡Hola ${nombre_personal.split(" ")[0]}!`);
      navigate("/", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar el perfil");
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-10 text-foreground antialiased">
      <div className="mb-10">
        <img src="/openwood-logo.svg" alt="OpenWood" className="h-7 w-auto" />
      </div>

      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-5 flex justify-center">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10">
              <i className="ph-duotone ph-hand-waving text-3xl text-primary" />
            </div>
          </div>
          <h1 className="mb-3 text-3xl font-bold tracking-tight text-balance">
            Bienvenido a OpenWood
          </h1>
          <p className="text-base leading-relaxed text-balance text-muted-foreground">
            Antes de empezar, queremos saber tu nombre y el de tu taller. Aparecerán en los
            presupuestos y planos que generes.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-border bg-card p-6"
        >
          <div className="space-y-1.5">
            <label htmlFor="userName" className="text-sm leading-none font-medium">
              Tu nombre
            </label>
            <input
              id="userName"
              type="text"
              placeholder="Ej. Paco García"
              required
              autoComplete="name"
              autoFocus
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="workshopName" className="text-sm leading-none font-medium">
              Nombre del taller
            </label>
            <input
              id="workshopName"
              type="text"
              placeholder="Ej. Carpintería García"
              required
              autoComplete="organization"
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saveTaller.isPending}
            className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saveTaller.isPending ? (
              <>
                Guardando…
                <i className="ph-bold ph-circle-notch animate-spin" />
              </>
            ) : (
              <>
                Empezar
                <i className="ph-bold ph-arrow-right" />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-muted-foreground">
          <i className="ph ph-info align-[-2px]" /> Logo, teléfono y dirección los podrás añadir más
          tarde desde <span className="font-medium text-foreground">Mi taller</span>.
        </p>

        <p className="mt-2 text-center text-xs text-muted-foreground">
          Estos datos se guardan{" "}
          <span className="font-medium text-foreground">solo en tu equipo</span>.
        </p>
      </div>
    </main>
  );
}
