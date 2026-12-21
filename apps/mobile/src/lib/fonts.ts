import { loadAsync } from "expo-font";

/**
 * Geist is the brand UI face (docs/03-brand-direction.md § Typography): a
 * geometric sans with slightly squared terminals, echoing fence posts and
 * rails. React Native matches fonts by family name, not by weight axis, so
 * every weight the type scale uses is registered as its own family.
 */
const WEIGHT_FAMILIES: Record<string, string> = {
  "400": "Geist",
  "500": "Geist-Medium",
  "600": "Geist-SemiBold",
  "700": "Geist-Bold",
};

/** The family that carries `weight`; unknown weights fall back to the system font. */
export function geistFamily(weight?: string): string | undefined {
  return WEIGHT_FAMILIES[weight ?? "400"];
}

/**
 * Loads every Geist weight. The root layout awaits this inside the hydration
 * gate, so the splash covers the async load and the first paint already
 * renders in Geist on both platforms.
 */
export function loadFonts(): Promise<void> {
  return loadAsync({
    Geist: require("../../assets/fonts/Geist-Regular.ttf"),
    "Geist-Medium": require("../../assets/fonts/Geist-Medium.ttf"),
    "Geist-SemiBold": require("../../assets/fonts/Geist-SemiBold.ttf"),
    "Geist-Bold": require("../../assets/fonts/Geist-Bold.ttf"),
  });
}