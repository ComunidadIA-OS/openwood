import type { AppType } from "backend/app";
import { hc } from "hono/client";

import { useSettingsStore } from "@/stores/settings-store";

export function getApi() {
  const key = useSettingsStore.getState().geminiApiKey;
  return hc<AppType>("/api", {
    headers: key ? { "x-gemini-key": key } : {},
  });
}

export const api = new Proxy({} as ReturnType<typeof getApi>, {
  get(_t, prop) {
    return (getApi() as Record<string | symbol, unknown>)[prop];
  },
});
