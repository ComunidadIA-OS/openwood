import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import PageHeader from "@/components/PageHeader";
import { useSaveTaller } from "@/hooks/taller";
import { useProfileStore } from "@/stores/profile-store";

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none";

const MAX_LOGO_BYTES = 1_500_000;

export default function Perfil() {
  const profile = useProfileStore((s) => s.profile);
  const saveTaller = useSaveTaller();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [userName, setUserName] = useState(profile?.userName ?? "");
  const [workshopName, setWorkshopName] = useState(profile?.workshopName ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [email, setEmail] = useState(profile?.email ?? "");
  const [address, setAddress] = useState(profile?.address ?? "");
  const [logo, setLogo] = useState(profile?.logo ?? "");

  useEffect(() => {
    if (!profile) return;
    setUserName(profile.userName);
    setWorkshopName(profile.workshopName);
    setPhone(profile.phone);
    setEmail(profile.email);
    setAddress(profile.address);
    setLogo(profile.logo);
  }, [profile]);

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      toast.error("El logo no puede pasar de 1,5 MB");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => setLogo(String(ev.target?.result ?? ""));
    reader.readAsDataURL(file);
  }

  function removeLogo() {
    setLogo("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await saveTaller.mutateAsync({
        nombre_personal: userName.trim(),
        nombre_empresa: workshopName.trim(),
        telefono: phone.trim(),
        email: email.trim(),
        direccion: address.trim(),
        logo,
      });
      toast.success("Cambios guardados");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se ha podido guardar el perfil");
    }
  }

  return (
    <>
      <PageHeader title="Mi taller" subtitle="Tus datos aparecerán en presupuestos y planos" />

      <section className="flex flex-1 items-center overflow-auto">
        <div className="mx-auto w-full max-w-6xl px-8 py-8">
          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2"
          >
            <div className="flex flex-col rounded-lg border border-border bg-card p-7">
              <h2 className="mb-1 text-lg font-semibold">Identidad</h2>
              <p className="mb-6 text-sm text-muted-foreground">
                Tu nombre, el del taller y tu logo.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                className="hidden"
                onChange={handleLogoUpload}
              />
              <div className="mb-6 flex items-center gap-5 border-b border-border pb-6">
                <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted p-2">
                  {logo ? (
                    <img src={logo} alt="Logo" className="h-full w-full object-contain" />
                  ) : (
                    <i className="ph-duotone ph-image-square text-5xl text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="mb-1 text-sm font-medium">Logo del taller</p>
                  <p className="mb-3 text-xs text-muted-foreground">
                    PNG, JPG o SVG · aparecerá en los documentos
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent"
                    >
                      <i className="ph ph-upload-simple" />
                      Subir logo
                    </button>
                    {logo && (
                      <button
                        type="button"
                        onClick={removeLogo}
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <i className="ph ph-trash" />
                        Quitar
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-4">
                <Field htmlFor="userName" label="Tu nombre">
                  <input
                    id="userName"
                    type="text"
                    required
                    placeholder="Ej. Paco García"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field htmlFor="workshopName" label="Nombre del taller">
                  <input
                    id="workshopName"
                    type="text"
                    required
                    placeholder="Ej. Carpintería García"
                    value={workshopName}
                    onChange={(e) => setWorkshopName(e.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>
            </div>

            <div className="flex flex-col rounded-lg border border-border bg-card p-7">
              <h2 className="mb-1 text-lg font-semibold">Contacto</h2>
              <p className="mb-6 text-sm text-muted-foreground">
                Para que tu cliente sepa cómo encontrarte.
              </p>

              <div className="flex flex-1 flex-col space-y-4">
                <Field htmlFor="phone" label="Teléfono" optional>
                  <input
                    id="phone"
                    type="tel"
                    placeholder="612 345 678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field htmlFor="email" label="Correo" optional>
                  <input
                    id="email"
                    type="email"
                    placeholder="paco@taller.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <div className="flex flex-1 flex-col space-y-1.5">
                  <label htmlFor="address" className="text-sm leading-none font-medium">
                    Dirección <span className="font-normal text-muted-foreground">(opcional)</span>
                  </label>
                  <textarea
                    id="address"
                    placeholder="Calle, número, código postal, ciudad"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={`flex min-h-20 w-full flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none`}
                  />
                </div>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between gap-4 lg:col-span-2">
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <i className="ph ph-info" />
                Se guardan solo en tu equipo. Aparecerán automáticamente en los presupuestos y
                planos.
              </p>
              <button
                type="submit"
                disabled={saveTaller.isPending}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saveTaller.isPending ? (
                  <>
                    <i className="ph-bold ph-circle-notch animate-spin" />
                    Guardando…
                  </>
                ) : (
                  <>
                    <i className="ph-bold ph-check" />
                    Guardar cambios
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </section>
    </>
  );
}

function Field({
  htmlFor,
  label,
  optional,
  children,
}: {
  htmlFor: string;
  label: string;
  optional?: boolean;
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
