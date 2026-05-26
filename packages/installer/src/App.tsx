import { useState, useEffect } from 'react';
import logo from './assets/logo.svg';

type State = 'loading' | 'setup' | 'ready';

export default function App() {
  const [state, setState] = useState<State>('loading');
  const [key, setKey] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/gemini-key')
      .then(r => r.json())
      .then(({ hasKey }) => setState(hasKey ? 'ready' : 'setup'))
      .catch(() => setState('setup'));
  }, []);

  async function handleSave() {
    const trimmed = key.trim();
    if (!trimmed) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/gemini-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: trimmed }),
      });
      if (!res.ok) throw new Error();
      setState('ready');
    } catch {
      setError('No se pudo guardar la clave. Inténtalo de nuevo.');
      setSaving(false);
    }
  }

  if (state === 'loading') return null;

  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-6">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-3 mb-8">
          <img src={logo} alt="OpenWood" className="w-10 h-10 rounded-xl" />
          <span className="font-bold text-xl text-ink-900">OpenWood</span>
        </div>

        {state === 'ready' ? (
          <div>
            <div className="flex items-center gap-2 text-green-600 font-semibold mb-2">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              API key configurada
            </div>
            <p className="text-ink-500 text-sm mb-6">
              OpenWood está listo para analizar muebles con IA.
            </p>
            <button
              onClick={() => { setState('setup'); setKey(''); }}
              className="text-sm text-brand-500 hover:underline font-medium"
            >
              Cambiar API key
            </button>
          </div>
        ) : (
          <div>
            <h1 className="text-2xl font-bold text-ink-900 mb-2">
              Configura tu API key de Gemini
            </h1>
            <p className="text-ink-500 text-sm mb-1">
              OpenWood usa Gemini para analizar fotos de muebles y generar presupuestos.
              Necesitas una API key gratuita de Google AI Studio.
            </p>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-block text-brand-500 font-semibold text-sm mb-6 hover:underline"
            >
              Obtener API key gratuita →
            </a>

            <div className="relative mb-3">
              <input
                type={visible ? 'text' : 'password'}
                placeholder="AIzaSy..."
                value={key}
                onChange={e => setKey(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSave()}
                autoFocus
                className="w-full border border-ink-900/15 rounded-xl px-4 py-3 pr-12 text-sm text-ink-900 placeholder:text-ink-400 outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
              />
              <button
                type="button"
                onClick={() => setVisible(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-700"
                tabIndex={-1}
              >
                {visible ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.5 10.5A3 3 0 0013.5 13.5M12 5c4.418 0 8 3.582 8 7a8.9 8.9 0 01-1.032 4.14M4 12a8.9 8.9 0 011.252-4.596" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.477 0 8.268 2.943 9.542 7-1.274 4.057-5.065 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                )}
              </button>
            </div>

            {error && <p className="text-red-500 text-sm mb-3">{error}</p>}

            <button
              onClick={handleSave}
              disabled={!key.trim() || saving}
              className="w-full bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white font-semibold py-3 rounded-full transition"
            >
              {saving ? 'Guardando…' : 'Guardar y continuar'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
