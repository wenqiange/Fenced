import { useEffect, useState } from "react";
import { canUseLlmUi } from "../lib/ai-access";
import { useApi } from "../lib/api";

let configured: Promise<boolean> | null = null;

/**
 * Whether to offer an AI feature: the age band allows it and the server really
 * has a provider. Starts false, so no button shows up only to fail.
 */
export function useAiUi(feature: Parameters<typeof canUseLlmUi>[0]): boolean {
  const api = useApi();
  const allowed = canUseLlmUi(feature);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let live = true;
    configured ??= api.ai.status.query().then((r) => r.enabled);
    configured.then(
      (on) => live && setReady(on),
      () => {
        configured = null; // offline: ask again on the next screen
      },
    );
    return () => {
      live = false;
    };
  }, [allowed, api]);

  return allowed && ready;
}
