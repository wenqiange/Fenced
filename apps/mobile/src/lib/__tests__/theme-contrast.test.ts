import assert from "node:assert/strict";
import { test } from "node:test";
import { lightTheme, darkTheme, type ThemeColors } from "@fenced/ui";

/**
 * WCAG 2.x contrast audit of the two brand palettes (docs/03-brand-direction.md
 * § Color: "all body text meets WCAG AA (4.5:1); large text and UI elements
 * meet 3:1"). Decorative roles — hairlines, tracks, scrims, glows, grain —
 * are exempt; every pair a user reads or identifies a component by is not.
 */

function hexChannels(color: string): [number, number, number] | null {
  const m = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (!m) return null;
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function luminance(color: string): number {
  const channels = hexChannels(color);
  assert.ok(channels, `not a solid hex color: ${color}`);
  const [r, g, b] = channels.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Pairs that carry text: WCAG 1.4.3 AA needs 4.5:1. */
const TEXT_PAIRS: Array<[keyof ThemeColors, keyof ThemeColors, string]> = [
  ["text", "bg", "body text on screen background"],
  ["text", "surface", "body text on cards"],
  ["text", "surfaceAlt", "body text on inset panels"],
  ["textMuted", "bg", "muted text on screen background"],
  ["textMuted", "surface", "muted text on cards"],
  ["onPrimary", "primary", "ink on filled CTA"],
  ["onPrimaryMuted", "primary", "secondary ink on filled CTA"],
  ["onAccentSoft", "accentSoft", "ink on tinted chips"],
  ["success", "bg", "success text on background"],
  ["success", "surface", "success text on cards"],
  ["error", "bg", "error text on background"],
  ["error", "surface", "error text on cards"],
  ["breachInk", "bg", "breach text on background"],
  ["timberInk", "bg", "timber text on background"],
];

/** Pairs that identify a UI element or large mark: WCAG 1.4.11 / 1.4.3 large needs 3:1. */
const UI_PAIRS: Array<[keyof ThemeColors, keyof ThemeColors, string]> = [
  ["accent", "bg", "accent icons and links on background"],
  ["accent", "surface", "accent icons on cards"],
  ["accentAlt", "bg", "timber marks on background"],
  ["controlBorder", "bg", "control borders against the background"],
  ["warning", "bg", "warning fills and text-large on background"],
  ["info", "bg", "info fills on background"],
];

for (const [name, theme] of [["paper (light)", lightTheme], ["slate (dark)", darkTheme]] as const) {
  test(`${name}: text pairs meet WCAG AA 4.5:1`, () => {
    for (const [fg, bg, label] of TEXT_PAIRS) {
      const ratio = contrast(theme[fg] as string, theme[bg] as string);
      assert.ok(ratio >= 4.5, `${label}: ${theme[fg]} on ${theme[bg]} is ${ratio.toFixed(2)}:1, needs 4.5:1`);
    }
  });

  test(`${name}: UI and large-text pairs meet 3:1`, () => {
    for (const [fg, bg, label] of UI_PAIRS) {
      const ratio = contrast(theme[fg] as string, theme[bg] as string);
      assert.ok(ratio >= 3, `${label}: ${theme[fg]} on ${theme[bg]} is ${ratio.toFixed(2)}:1, needs 3:1`);
    }
  });
}