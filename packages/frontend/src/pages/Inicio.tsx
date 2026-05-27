import { useState } from "react";
import { Link } from "react-router";

import NewProjectDialog from "@/components/NewProjectDialog";
import PageHeader from "@/components/PageHeader";

export default function Inicio() {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <PageHeader
        title="Inicio"
        actions={
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            data-tour="nuevo-proyecto"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <i className="ph-bold ph-plus" />
            Nuevo proyecto
          </button>
        }
      />
      <section className="flex flex-1 items-center justify-center overflow-auto p-8">
        <div className="max-w-md text-center">
          <div className="mb-6 flex justify-center">
            <div className="flex size-20 items-center justify-center rounded-2xl bg-primary/10 p-4">
              <img src="/openwood-sierra.svg" alt="" className="h-full w-full object-contain" />
            </div>
          </div>
          <h2 className="mb-3 text-3xl font-bold tracking-tight text-balance">
            Empieza tu próximo presupuesto en minutos
          </h2>
          <p className="mb-8 text-base leading-relaxed text-balance text-muted-foreground">
            Sube la foto del mueble que te ha pedido tu cliente y OpenWood te devuelve la lista de
            piezas, materiales y precio.
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <i className="ph-bold ph-plus" />
              Crear nuevo proyecto
            </button>
            <Link
              to="/proyectos"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-input bg-background px-6 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <i className="ph ph-folders text-lg" />
              Ver mis proyectos
            </Link>
          </div>
        </div>
      </section>

      <NewProjectDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </>
  );
}
