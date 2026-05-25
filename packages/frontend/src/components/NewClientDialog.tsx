import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useCreateCliente } from "@/hooks/clientes";

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function NewClientDialog({ open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const createCliente = useCreateCliente();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [direccion, setDireccion] = useState("");

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  function reset() {
    setNombre("");
    setTelefono("");
    setEmail("");
    setDireccion("");
  }

  function handleClose() {
    reset();
    onClose();
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const cliente = await createCliente.mutateAsync({
        nombre: nombre.trim(),
        email: email.trim() || undefined,
        telefono: telefono.trim() || undefined,
        direccion: direccion.trim() || undefined,
      });
      toast.success(`Cliente "${cliente.nombre}" guardado`);
      handleClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar");
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClose}
      className="m-auto w-full max-w-md rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <form onSubmit={handleSubmit} className="flex flex-col">
        <div className="flex items-start justify-between px-6 pt-6 pb-2">
          <div>
            <h2 className="text-lg font-semibold">Nuevo cliente</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Solo el nombre es obligatorio. El resto, cuando lo tengas.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar"
            className="-mt-1 -mr-1 inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent"
          >
            <i className="ph ph-x text-lg" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-4">
          <Field label="Nombre" htmlFor="clientName">
            <input
              id="clientName"
              type="text"
              required
              placeholder="Nombre y apellido"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Teléfono" optional htmlFor="clientPhone">
            <input
              id="clientPhone"
              type="tel"
              placeholder="612 345 678"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Email" optional htmlFor="clientEmail">
            <input
              id="clientEmail"
              type="email"
              placeholder="cliente@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Dirección" optional htmlFor="clientAddress">
            <textarea
              id="clientAddress"
              rows={2}
              placeholder="Calle, número, código postal, ciudad"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              className={`${inputClass} resize-none`}
            />
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={createCliente.isPending}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {createCliente.isPending ? "Guardando…" : "Guardar cliente"}
            <i className="ph-bold ph-check" />
          </button>
        </div>
      </form>
    </dialog>
  );
}

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none";

function Field({
  label,
  optional,
  htmlFor,
  children,
}: {
  label: string;
  optional?: boolean;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm leading-none font-medium">
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (opcional)</span>}
      </label>
      {children}
    </div>
  );
}
