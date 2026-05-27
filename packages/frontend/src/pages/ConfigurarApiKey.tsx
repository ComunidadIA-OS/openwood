import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import ApiKeyTutorial from "@/components/ApiKeyTutorial";
import { useSettingsStore } from "@/stores/settings-store";

export default function ConfigurarApiKey() {
  const geminiApiKey = useSettingsStore((s) => s.geminiApiKey);
  const setGeminiApiKey = useSettingsStore((s) => s.setGeminiApiKey);
  const navigate = useNavigate();

  const [input, setInput] = useState(geminiApiKey);
  const [visible, setVisible] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const key = input.trim();
    if (!key) {
      toast.error("Introduce una API Key válida");
      return;
    }
    setGeminiApiKey(key);
    toast.success("API Key guardada");
    navigate("/");
  }

  function handleClear() {
    setGeminiApiKey("");
    setInput("");
    toast.info("API Key eliminada");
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
              <i className="ph-duotone ph-key text-3xl text-primary" />
            </div>
          </div>
          <h1 className="mb-3 text-2xl font-bold tracking-tight">API Key de Gemini</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Necesaria para analizar imágenes de muebles con IA. Obtén una en{" "}
            <span className="font-medium text-foreground">aistudio.google.com</span>.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-border bg-card p-6"
        >
          {geminiApiKey && (
            <div className="flex items-center gap-2 rounded-md bg-green-500/10 px-3 py-2 text-sm text-green-600 dark:text-green-400">
              <i className="ph-bold ph-check-circle" />
              API Key configurada
            </div>
          )}

          <div className="space-y-2.5">
            <label htmlFor="apiKey" className="text-sm font-medium leading-none">
              API Key
            </label>
            <div className="relative">
              <input
                id="apiKey"
                type={visible ? "text" : "password"}
                placeholder="AIza..."
                required
                autoComplete="off"
                autoFocus={!geminiApiKey}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
              <button
                type="button"
                onClick={() => setVisible((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                tabIndex={-1}
              >
                <i className={`ph ${visible ? "ph-eye-slash" : "ph-eye"} text-base`} />
              </button>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <i className="ph-bold ph-floppy-disk" />
              Guardar
            </button>
            {geminiApiKey && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <i className="ph ph-trash" />
                Borrar
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setTutorialOpen(true)}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 text-xs font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
          >
            <i className="ph-bold ph-question text-base" />
            ¿Cómo consigo mi API key?
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-muted-foreground">
          <i className="ph ph-info align-[-2px]" /> Se guarda{" "}
          <span className="font-medium text-foreground">solo en tu equipo</span>, nunca se envía a
          nuestros servidores.
        </p>
      </div>

      <ApiKeyTutorial open={tutorialOpen} onClose={() => setTutorialOpen(false)} />
    </main>
  );
}
