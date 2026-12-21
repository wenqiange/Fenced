/**
 * Explicit global font stack for the web build. react-native-web gives most
 * nodes a sans stack, but anything that falls through to browser defaults
 * renders as Times New Roman on Windows; pinning one stack at document level
 * removes that ambiguity. Native platforms keep their system font.
 */
export const WEB_FONT_STACK =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";