import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { useApi } from "../lib/api";
import { useAuth } from "../lib/auth";

type BillingStatus = Awaited<ReturnType<ReturnType<typeof useApi>["billing"]["status"]["query"]>>;

/**
 * The account's plan. `needsPro` is true only once the server confirms Pro is
 * on sale to this person and they are on the free plan: offline, signed out,
 * under 18 or before launch, nothing is ever locked. Checkout is web-only, so
 * the native apps never lock a feature they cannot sell.
 */
export function useBilling() {
  const api = useApi();
  const { isLoaded, isSignedIn } = useAuth();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const refresh = useCallback(async () => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setStatus(null);
      setState("ready");
      return;
    }
    try {
      setStatus(await api.billing.status.query());
      setState("ready");
    } catch {
      setState("error");
    }
  }, [api, isLoaded, isSignedIn]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const needsPro = Platform.OS === "web" && !!status?.purchasable && status.planTier === "free";
  return { status, state, needsPro, refresh };
}
