import { Redirect } from "expo-router";
import { WelcomeStep } from "../../src/components/onboarding/WelcomeStep";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useAuth } from "../../src/lib/auth";

export default function HookScreen() {
  const { onboarding } = useOnboarding();
  const { isSignedIn } = useAuth();
  // The account's answers can arrive after this screen opened.
  if (isSignedIn && onboarding.completed) return <Redirect href="/(tabs)" />;
  return <WelcomeStep />;
}
