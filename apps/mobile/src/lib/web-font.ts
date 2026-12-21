/**
 * Web builds inherit the browser default font — Times New Roman on Windows —
 * unless a stack is set. One global stack keeps every node (including raw
 * <Text> usages) on the app's sans serif; native platforms keep their system
 * font untouched.
 */
export const WEB_FONT_STACK =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";