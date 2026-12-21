import { WelcomeStep } from "../../src/components/onboarding/WelcomeStep";

/**
 * Post-sign-in entry route. `auth.tsx` and `sso-callback.tsx` navigate new
 * users to `/(onboarding)/intent`; rendering `WelcomeStep` here keeps the
 * quick-start flow (welcome -> first task -> duration -> first session) intact
 * without touching the sign-in files.
 */
export default function IntentEntryScreen() {
  return <WelcomeStep />;
}
