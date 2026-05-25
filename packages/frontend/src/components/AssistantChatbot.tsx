import { type FormEvent, useEffect, useRef, useState } from "react";

import { chatSuggestions, getBotReply } from "@/mocks/pieces";

type Message = { id: number; role: "user" | "bot"; html: string };

const welcomeMessage: Message = {
  id: 0,
  role: "bot",
  html: `¡Hola! Soy tu asistente. Pregúntame cualquier duda sobre materiales, herrajes o técnicas de carpintería.
<p class="text-xs text-muted-foreground mt-1.5">Recuerda: doy sugerencias pero <span class="font-medium">no edito tus piezas</span> — eso lo haces tú desde la lista.</p>`,
};

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function AssistantChatbot({ open, onClose }: Props) {
  const [messages, setMessages] = useState<Message[]>([welcomeMessage]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, typing]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const userMsg: Message = { id: Date.now(), role: "user", html: trimmed };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setTyping(true);
    setTimeout(
      () => {
        setTyping(false);
        setMessages((m) => [...m, { id: Date.now() + 1, role: "bot", html: getBotReply(trimmed) }]);
      },
      900 + Math.random() * 600,
    );
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    send(input);
  }

  return (
    <aside
      className={[
        "fixed top-0 right-0 z-40 flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-2xl transition-transform duration-200",
        open ? "translate-x-0" : "translate-x-full",
      ].join(" ")}
      aria-hidden={!open}
    >
      <header className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10">
            <i className="ph-duotone ph-chat-circle-dots text-lg text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold">Asistente de carpintería</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              En línea · dudas de carpintería
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <i className="ph ph-x text-lg" />
        </button>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-auto bg-muted/20 px-4 py-4">
        {messages.map((m) =>
          m.role === "bot" ? (
            <div key={m.id} className="flex items-end gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
                <i className="ph-duotone ph-chat-circle-dots text-sm text-primary" />
              </div>
              <div
                className="max-w-[80%] rounded-2xl rounded-bl-sm border border-border bg-card px-3.5 py-2.5 text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: m.html }}
              />
            </div>
          ) : (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground">
                {m.html}
              </div>
            </div>
          ),
        )}

        {messages.length === 1 && !typing && (
          <div className="flex flex-wrap gap-1.5 pl-9">
            {chatSuggestions.map((s) => (
              <button
                key={s.q}
                type="button"
                onClick={() => send(s.q)}
                className="rounded-full border border-border bg-card px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent"
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {typing && (
          <div className="flex items-end gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <i className="ph-duotone ph-chat-circle-dots text-sm text-primary" />
            </div>
            <div className="rounded-2xl rounded-bl-sm border border-border bg-card px-3.5 py-2.5">
              <span className="inline-flex gap-1">
                <span className="dot h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                <span className="dot h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                <span className="dot h-1.5 w-1.5 rounded-full bg-muted-foreground" />
              </span>
            </div>
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-border bg-card">
        <form onSubmit={handleSubmit} className="flex items-center gap-2 px-3 py-3">
          <input
            ref={inputRef}
            type="text"
            placeholder="Pregúntame una duda…"
            autoComplete="off"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
          <button
            type="submit"
            aria-label="Enviar"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <i className="ph-bold ph-paper-plane-tilt" />
          </button>
        </form>
        <p className="px-3 pb-2 text-center text-[10px] leading-tight text-muted-foreground">
          Solo sugerencias. <span className="font-medium">No edita tus piezas</span> — eso lo haces
          tú.
        </p>
      </footer>
    </aside>
  );
}
