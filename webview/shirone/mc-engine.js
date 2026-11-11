/**
 * Material 3 dynamic color engine — ported from Shirone src/utils/mc-utils.ts
 * (thin wrapper over @material/material-color-utilities, HCT color space).
 * The official site runs hue 315 / tonalSpot / spec 2025 by default; the same
 * defaults are baked in here. Scheme values are written as --mc-* custom
 * properties onto any scope element so tokens.css picks them up via its
 * var(--mc-*, oklch fallback) chains.
 */

import {
  Hct,
  SchemeContent,
  SchemeExpressive,
  SchemeFidelity,
  SchemeFruitSalad,
  SchemeMonochrome,
  SchemeNeutral,
  SchemeRainbow,
  SchemeTonalSpot,
  SchemeVibrant,
} from "@material/material-color-utilities";

export const MC_STYLES = ["tonalSpot", "vibrant", "content", "expressive", "rainbow", "fruitSalad", "monochrome", "neutral", "fidelity"];
export const MC_SPECS = ["2021", "2025"];

const SEED_CHROMA = 60;
const SEED_TONE = 50;

const ROLE_NAMES = [
  "primary", "onPrimary", "primaryContainer", "onPrimaryContainer", "inversePrimary",
  "primaryFixed", "primaryFixedDim", "onPrimaryFixed", "onPrimaryFixedVariant",
  "secondary", "onSecondary", "secondaryContainer", "onSecondaryContainer",
  "secondaryFixed", "secondaryFixedDim", "onSecondaryFixed", "onSecondaryFixedVariant",
  "tertiary", "onTertiary", "tertiaryContainer", "onTertiaryContainer",
  "tertiaryFixed", "tertiaryFixedDim", "onTertiaryFixed", "onTertiaryFixedVariant",
  "error", "onError", "errorContainer", "onErrorContainer",
  "surface", "surfaceDim", "surfaceBright",
  "surfaceContainerLowest", "surfaceContainerLow", "surfaceContainer", "surfaceContainerHigh", "surfaceContainerHighest",
  "onSurface", "surfaceVariant", "onSurfaceVariant", "outline", "outlineVariant",
  "inverseSurface", "inverseOnSurface", "shadow", "scrim", "surfaceTint",
  "primaryDim", "secondaryDim", "tertiaryDim", "errorDim",
];

function seedFromHue(hue) {
  return Hct.from(hue, SEED_CHROMA, SEED_TONE).toInt();
}

function buildScheme(style, isDark, seed, spec) {
  const hct = Hct.fromInt(seed);
  switch (style) {
    case "content": return new SchemeContent(hct, isDark, 0, spec);
    case "expressive": return new SchemeExpressive(hct, isDark, 0, spec);
    case "fidelity": return new SchemeFidelity(hct, isDark, 0, spec);
    case "fruitSalad": return new SchemeFruitSalad(hct, isDark, 0, spec);
    case "monochrome": return new SchemeMonochrome(hct, isDark, 0, spec);
    case "neutral": return new SchemeNeutral(hct, isDark, 0, spec);
    case "rainbow": return new SchemeRainbow(hct, isDark, 0, spec);
    case "vibrant": return new SchemeVibrant(hct, isDark, 0, spec);
    case "tonalSpot":
    default: return new SchemeTonalSpot(hct, isDark, 0, spec);
  }
}

function argbToHex(argb) {
  return `#${[16, 8, 0].map((shift) => ((argb >> shift) & 0xff).toString(16).padStart(2, "0")).join("")}`;
}

function kebab(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/**
 * Resolve every M3/M3E role to hex for the given seed hue / mode, and write
 * them as --mc-* custom properties onto the target element (falls back to
 * document.documentElement).
 */
export function applyShironeScheme(target, { hue = 315, dark = false, style = "tonalSpot", spec = "2025" } = {}) {
  const scope = target ?? (typeof document !== "undefined" ? document.documentElement : null);
  if (!scope || typeof scope.style === "undefined") return;
  const scheme = buildScheme(style, dark, seedFromHue(hue), spec);
  const colors = scheme.colors;
  for (const role of ROLE_NAMES) {
    const dynamicColor = typeof colors[role] === "function" ? colors[role]() : colors[role];
    if (!dynamicColor || typeof dynamicColor.getArgb !== "function") continue;
    scope.style.setProperty(`--mc-${kebab(role)}`, argbToHex(dynamicColor.getArgb(scheme)));
  }
}

export function readHue(element) {
  if (typeof getComputedStyle === "undefined") return 315;
  const raw = getComputedStyle(element).getPropertyValue("--hue").trim();
  const hue = Number.parseInt(raw, 10);
  return Number.isInteger(hue) ? hue : 315;
}
