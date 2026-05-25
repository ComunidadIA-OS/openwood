import { type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { useClientes, useCreateCliente } from "@/hooks/clientes";
import { useCreateProyecto } from "@/hooks/proyectos";
import { useFlowStore } from "@/stores/flow-store";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function NewProjectDialog({ open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const successRef = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const setFlowProject = useFlowStore((s) => s.setProject);
  const { data: clientes = [] } = useClientes();
  const createCliente = useCreateCliente();
  const createProyecto = useCreateProyecto();
  const [clientId, setClientId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [newClientName, setNewClientName] = useState("");
  const [newClientContact, setNewClientContact] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  function reset() {
    setClientId("");
    setName("");
    setDescription("");
    setNewClientName("");
    setNewClientContact("");
    setSubmitting(false);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      let clienteId: number;
      if (clientId === "new") {
        const trimmedName = newClientName.trim();
        if (!trimmedName) {
          toast.error("Indica un nombre para el nuevo cliente");
          setSubmitting(false);
          return;
        }
        const contact = newClientContact.trim();
        const isEmail = contact.includes("@");
        const cliente = await createCliente.mutateAsync({
          nombre: trimmedName,
          email: isEmail ? contact : undefined,
          telefono: !isEmail ? contact || undefined : undefined,
        });
        clienteId = cliente.id;
      } else {
        clienteId = Number(clientId);
      }

      const proyecto = await createProyecto.mutateAsync({
        cliente_id: clienteId,
        nombre: name.trim(),
        descripcion: description.trim() || undefined,
      });

      setFlowProject({
        id: String(proyecto.id),
        name: proyecto.nombre,
        description: proyecto.descripcion ?? "",
        clientId: String(proyecto.cliente_id),
        clientName: proyecto.cliente_nombre,
      });

      dialogRef.current?.close();
      successRef.current?.showModal();
      setTimeout(() => {
        successRef.current?.close();
        reset();
        onClose();
        navigate(`/proyecto/${proyecto.id}/subir-foto`);
      }, 1600);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al crear el proyecto");
      setSubmitting(false);
    }
  }

  function handleCancel() {
    reset();
    onClose();
  }

  const showNewClient = clientId === "new";

  return (
    <>
      <dialog
        ref={dialogRef}
        onClose={handleCancel}
        className="m-auto w-full max-w-md rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="flex items-start justify-between px-6 pt-6 pb-2">
            <div>
              <h2 className="text-lg font-semibold">Nuevo proyecto</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Ponle nombre y elige a qué cliente pertenece.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Cerrar"
              className="-mt-1 -mr-1 inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent"
            >
              <i className="ph ph-x text-lg" />
            </button>
          </div>

          <div className="space-y-4 px-6 py-4">
            <div className="space-y-1.5">
              <label htmlFor="projectName" className="text-sm leading-none font-medium">
                Nombre del proyecto
              </label>
              <input
                id="projectName"
                type="text"
                required
                placeholder="Ej. Estantería de salón"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="projectDescription" className="text-sm leading-none font-medium">
                Descripción <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <textarea
                id="projectDescription"
                rows={2}
                placeholder="Ej. Estantería abierta con 4 baldas. El cliente la quiere en pino macizo barnizado mate."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={`${inputClass} resize-none`}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="clientSelect" className="text-sm leading-none font-medium">
                Cliente
              </label>
              <select
                id="clientSelect"
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className={inputClass}
              >
                <option value="" disabled>
                  {clientes.length === 0 ? "No hay clientes — crea uno" : "Selecciona un cliente"}
                </option>
                {clientes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.nombre}
                  </option>
                ))}
                <option value="new">＋ Crear nuevo cliente…</option>
              </select>
            </div>

            {showNewClient && (
              <div className="space-y-3 rounded-md border border-dashed border-input bg-muted/30 p-3">
                <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Nuevo cliente
                </p>
                <div className="space-y-1.5">
                  <label htmlFor="newClientName" className="text-sm leading-none font-medium">
                    Nombre
                  </label>
                  <input
                    id="newClientName"
                    type="text"
                    placeholder="Nombre y apellido"
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="newClientContact" className="text-sm leading-none font-medium">
                    Teléfono o email{" "}
                    <span className="font-normal text-muted-foreground">(opcional)</span>
                  </label>
                  <input
                    id="newClientContact"
                    type="text"
                    placeholder="612 345 678"
                    value={newClientContact}
                    onChange={(e) => setNewClientContact(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
            <button
              type="button"
              onClick={handleCancel}
              disabled={submitting}
              className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Creando…" : "Crear"}
              <i className="ph-bold ph-arrow-right" />
            </button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={successRef}
        className="m-auto w-full max-w-sm rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        <div className="flex flex-col items-center px-8 py-10 text-center">
          <div className="relative mb-6 h-24 w-24">
            <div className="success-check-bg absolute inset-0 rounded-full bg-success/10" />
            <svg
              className="absolute inset-0 h-full w-full"
              viewBox="0 0 80 80"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle cx="40" cy="40" r="38" stroke="oklch(94% 0 0)" strokeWidth="4" fill="none" />
              <circle
                className="spinner-arc"
                cx="40"
                cy="40"
                r="38"
                stroke="#00776f"
                strokeWidth="4"
                strokeLinecap="round"
                fill="none"
              />
              <path
                className="success-check-mark"
                d="M25 41 L36 52 L56 30"
                stroke="#00776f"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h2 className="success-modal-text text-xl font-semibold">Proyecto creado</h2>
        </div>
      </dialog>
    </>
  );
}

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none";
