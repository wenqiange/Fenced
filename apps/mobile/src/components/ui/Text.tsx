import { Platform, StyleSheet, Text as RNText, type TextProps } from "react-native";
import { geistFamily } from "../../lib/fonts";
import { WEB_FONT_FALLBACK } from "../../lib/web-font";

/** React Native's Text in the brand font, for screens that set their own sizes. New code: use Txt. */
export function Text({ style, ...rest }: TextProps) {
  const family = geistFamily(String(StyleSheet.flatten(style)?.fontWeight ?? "400"));
  const fontFamily = family && (Platform.OS === "web" ? `${family}, ${WEB_FONT_FALLBACK}` : family);
  return <RNText style={[fontFamily ? { fontFamily } : null, style]} {...rest} />;
}
