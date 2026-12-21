/**
 * Explicit global font stack for the web build. react-native-web gives most
 * nodes a sans stack, but anything that falls through to browser defaults
 * renders as Times New Roman on Windows; pinning one stack at document level
 * removes that ambiguity. Geist leads: it loads at boot as an @font-face
 * (src/lib/fonts.ts), and the rest of the chain is the safety net for
 * browsers where the font file fails to load.
 */
export const WEB_FONT_STACK =
  "Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

/** Everything after the brand face — per-weight web stacks append it. */
export const WEB_FONT_FALLBACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";