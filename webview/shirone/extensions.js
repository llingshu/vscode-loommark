import {
  annotationNodeDefinition,
  createAnnotationConverter,
  createAnnotationRule,
  createDirectiveContainerRule,
  createLeafDirectiveRule,
  createMarkRule,
  createTextDirectiveRule,
  parseDirectiveAttributes
} from "@llingshu/loommark-core";
import { ExpressiveCode, loadShikiTheme } from "expressive-code";
import { toHtml } from "expressive-code/hast";
import { definePlugin } from "@expressive-code/core";
import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
// The published preset also imports Astro and Node-only adapters. Import the
// same browser-capable feature modules that the 5173 demo selects instead.
import { pluginAnnotations } from "../../node_modules/starlight-codeblocks/src/expressive-code/annotations.ts";
import { pluginBrackets } from "../../node_modules/starlight-codeblocks/src/expressive-code/brackets.ts";
import { pluginCallouts } from "../../node_modules/starlight-codeblocks/src/expressive-code/callouts.ts";
import { pluginCodeLinks } from "../../node_modules/starlight-codeblocks/src/expressive-code/code-links.ts";
import { pluginCore } from "../../node_modules/starlight-codeblocks/src/expressive-code/core.ts";
import { pluginExpandable } from "../../node_modules/starlight-codeblocks/src/expressive-code/expandable.ts";
import { pluginFocus } from "../../node_modules/starlight-codeblocks/src/expressive-code/focus.ts";
import { pluginFootnotes } from "../../node_modules/starlight-codeblocks/src/expressive-code/footnotes.ts";
import { pluginHiddenLines } from "../../node_modules/starlight-codeblocks/src/expressive-code/hidden-lines.ts";
import { pluginLineStates } from "../../node_modules/starlight-codeblocks/src/expressive-code/line-states.ts";
import { pluginMentions } from "../../node_modules/starlight-codeblocks/src/expressive-code/mentions.ts";
import { pluginNotation } from "../../node_modules/starlight-codeblocks/src/expressive-code/notation.ts";
import { pluginPermalinks } from "../../node_modules/starlight-codeblocks/src/expressive-code/permalinks.ts";
import { pluginPlaceholders } from "../../node_modules/starlight-codeblocks/src/expressive-code/placeholders.ts";
import { pluginPlayground } from "../../node_modules/starlight-codeblocks/src/expressive-code/playground.ts";
import { pluginRunnable } from "../../node_modules/starlight-codeblocks/src/expressive-code/runnable.ts";
import { pluginShellCopy } from "../../node_modules/starlight-codeblocks/src/expressive-code/shell-copy.ts";
import { pluginSquiggles } from "../../node_modules/starlight-codeblocks/src/expressive-code/squiggles.ts";
import { pluginSwatches } from "../../node_modules/starlight-codeblocks/src/expressive-code/swatches.ts";
import { pluginWalkthrough } from "../../node_modules/starlight-codeblocks/src/expressive-code/walkthrough.ts";
import { pluginWhitespace } from "../../node_modules/starlight-codeblocks/src/expressive-code/whitespace.ts";
import { pluginWordDiff } from "../../node_modules/starlight-codeblocks/src/expressive-code/word-diff.ts";
import { refreshStarlightClients } from "starlight-client-modules";
import javascriptRuntimeSource from "starlight-javascript-runtime";
import katex from "katex";

/* ------------------------------------------------------------------ *
 * Expressive Code engine — Shirone configuration:
 * night-owl-light / night-owl follow each block's explicit light/dark scope via
 * [data-ec-theme], M3 tokens override the palette, and the copy button
 * plus language badge are ported from Shirone's EC plugins.
 * ------------------------------------------------------------------ */

function pluginLanguageBadge() {
  return definePlugin({
    name: "Language Badge",
    baseStyles: () => `
      [data-language]::before {
        position: absolute;
        z-index: 2;
        right: 0.5rem;
        top: 0.5rem;
        padding: 0.1rem 0.5rem;
        content: attr(data-language);
        font-family: "JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
        font-size: 0.75rem;
        font-weight: bold;
        text-transform: uppercase;
        color: var(--btn-content, oklch(0.75 0.1 var(--hue)));
        background: var(--btn-regular-bg, oklch(0.33 0.035 var(--hue)));
        border-radius: 0.5rem;
        pointer-events: none;
        transition: opacity 0.3s;
        opacity: 0;
      }
      .frame:not(.has-title):not(.is-terminal) {
        @media (hover: none) {
          & [data-language]::before {
            opacity: 1;
            margin-right: 3rem;
          }
          & [data-language]:active::before {
            opacity: 0;
          }
        }
        @media (hover: hover) {
          & [data-language]::before {
            opacity: 1;
          }
          &:hover [data-language]::before {
            opacity: 0;
          }
        }
      }
    `,
  });
}

const COPY_ICON_PATH = "M368.37-237.37q-34.48 0-58.74-24.26-24.26-24.26-24.26-58.74v-474.26q0-34.48 24.26-58.74 24.26-24.26 58.74-24.26h378.26q34.48 0 58.74 24.26 24.26 24.26 24.26 58.74v474.26q0 34.48-24.26 58.74-24.26 24.26-58.74 24.26H368.37Zm0-83h378.26v-474.26H368.37v474.26Zm-155 238q-34.48 0-58.74-24.26-24.26-24.26-24.26-58.74v-515.76q0-17.45 11.96-29.48 11.97-12.02 29.33-12.02t29.54 12.02q12.17 12.03 12.17 29.48v515.76h419.76q17.45 0 29.48 11.96 12.02 11.97 12.02 29.33t-12.02 29.54q-12.03 12.17-29.48 12.17H213.37Zm155-238v-474.26 474.26Z";
const SUCCESS_ICON_PATH = "m389-377.13 294.7-294.7q12.58-12.67 29.52-12.67 16.93 0 29.61 12.67 12.67 12.68 12.67 29.53 0 16.86-12.28 29.14L419.07-288.41q-12.59 12.67-29.52 12.67-16.94 0-29.62-12.67L217.41-430.93q-12.67-12.68-12.79-29.45-.12-16.77 12.55-29.45 12.68-12.67 29.62-12.67 16.93 0 29.28 12.67L389-377.13Z";

function pluginCustomCopyButton() {
  return definePlugin({
    name: "Custom Copy Button",
    hooks: {
      postprocessRenderedBlock: (context) => {
        function findPreParent(node) {
          for (const child of node.children ?? []) {
            if (child.type !== "element") continue;
            if (child.tagName === "pre") return node;
            const parent = findPreParent(child);
            if (parent) return parent;
          }
          return null;
        }

        function processCodeBlock(node) {
          const copyButton = {
            type: "element",
            tagName: "button",
            properties: {
              className: ["copy-btn"],
              "aria-label": "Copy code",
            },
            children: [
              {
                type: "element",
                tagName: "div",
                properties: { className: ["copy-btn-icon"] },
                children: [
                  {
                    type: "element",
                    tagName: "svg",
                    properties: {
                      viewBox: "0 -960 960 960",
                      xmlns: "http://www.w3.org/2000/svg",
                      className: ["copy-btn-icon", "copy-icon"],
                    },
                    children: [
                      { type: "element", tagName: "path", properties: { d: COPY_ICON_PATH }, children: [] },
                    ],
                  },
                  {
                    type: "element",
                    tagName: "svg",
                    properties: {
                      viewBox: "0 -960 960 960",
                      xmlns: "http://www.w3.org/2000/svg",
                      className: ["copy-btn-icon", "success-icon"],
                    },
                    children: [
                      { type: "element", tagName: "path", properties: { d: SUCCESS_ICON_PATH }, children: [] },
                    ],
                  },
                ],
              },
            ],
          };
          if (!node.children) node.children = [];
          node.children.push(copyButton);
        }

        const frame = findPreParent(context.renderData.blockAst);
        if (frame) processCodeBlock(frame);
      },
    },
  });
}

let expressiveCodeEnginePromise;
let expressiveCodeStylesPromise;

/* Instant-rendering support: the host container's innerHTML gets rewritten by
   React on re-renders, wiping rendered code blocks. A fingerprint cache lets
   the consumer restore finished blocks synchronously instead of re-rendering
   (and flashing) every code block after each keystroke. */
const ecRenderCache = new Map();
const ecEditorHtmlCache = new Map();
const ecPendingRenders = new Map();
const EC_CACHE_LIMIT = 120;

function expressiveCodeFingerprint(host) {
  return JSON.stringify([
    host.getAttribute("data-expressive-code-code") ?? "",
    host.getAttribute("data-expressive-code-language") ?? "",
    host.getAttribute("data-expressive-code-meta") ?? "",
  ]);
}

export function restoreExpressiveCodeFromCache(host) {
  const cached = ecRenderCache.get(expressiveCodeFingerprint(host));
  if (!cached) return false;
  host.innerHTML = applyFrameFlavor(cached, host.getAttribute("data-expressive-code-meta") ?? "");
  host.dataset.expressiveCodeReady = "true";
  return true;
}

export function getExpressiveCodeCachedHtml(code, language, meta, theme = "light") {
  const frameMeta = meta ?? "";
  const fingerprint = JSON.stringify([code ?? "", language ?? "", frameMeta]);
  const cached = ecRenderCache.get(fingerprint);
  if (!cached || typeof document === "undefined") return undefined;
  const blockTheme = frameMeta.match(/(?:^|\s)color-scheme=(?:["']?)(dark|light)(?:["']?)(?:\s|$)/i)?.[1]?.toLowerCase() ?? theme;
  const variantKey = JSON.stringify([fingerprint, blockTheme]);
  const variant = ecEditorHtmlCache.get(variantKey);
  // Selection/viewport updates ask for every fenced block again. Cache the
  // final themed HTML too, avoiding DOM parses on each animation's input path.
  // Compare the renderer result so async refreshes cannot reuse stale markup.
  if (variant?.source === cached) return variant.html;
  const template = document.createElement("template");
  template.innerHTML = applyFrameFlavor(cached, frameMeta);
  for (const node of template.content.querySelectorAll("code")) node.dataset.ecTheme = blockTheme;
  const html = template.innerHTML;
  ecEditorHtmlCache.set(variantKey, { source: cached, html });
  if (ecEditorHtmlCache.size > EC_CACHE_LIMIT * 2) ecEditorHtmlCache.delete(ecEditorHtmlCache.keys().next().value);
  return html;
}

export async function ensureExpressiveCodeCachedHtml(code, language, meta, theme = "light") {
  const cached = getExpressiveCodeCachedHtml(code, language, meta, theme);
  if (cached) return cached;
  const fingerprint = JSON.stringify([code ?? "", language ?? "", meta ?? ""]);
  let pending = ecPendingRenders.get(fingerprint);
  if (!pending) {
    const host = document.createElement("div");
    host.setAttribute("data-expressive-code-code", code ?? "");
    host.setAttribute("data-expressive-code-language", language ?? "");
    host.setAttribute("data-expressive-code-meta", meta ?? "");
    pending = ensureExpressiveCodeStyles(document)
      .then(() => renderExpressiveCodeHost(host))
      .finally(() => ecPendingRenders.delete(fingerprint));
    ecPendingRenders.set(fingerprint, pending);
  }
  await pending;
  return getExpressiveCodeCachedHtml(code, language, meta, theme);
}

function normalizeExpressiveCodeFrameMeta(meta = "") {
  return meta
    .replace(/(^|\s)theme=(?:"starlight"|'starlight'|starlight)(?=\s|$)/i, "$1")
    .replace(/(^|\s)color-scheme=(?:"(?:dark|light)"|'(?:dark|light)'|(?:dark|light))(?=\s|$)/i, "$1")
    .replace(/(\bframe\s*=\s*)(["'])?(macos|starlight|code|none)\2(?=\s|$)/i, (_match, prefix, _quote, frame) => {
      const mode = frame.toLowerCase();
      return mode === "macos" ? `${prefix}terminal` : mode === "starlight" ? `${prefix}code` : `${prefix}${mode}`;
    }).trim().replace(/\s{2,}/g, " ");
}

function applyFrameFlavor(html, meta = "") {
  const frame = meta.match(/(?:^|\s)frame=(?:["']?)(code|terminal|macos|none|starlight)(?:["']?)(?:\s|$)/i)?.[1]?.toLowerCase();
  const theme = meta.match(/(?:^|\s)theme=(?:["']?)(starlight)(?:["']?)(?:\s|$)/i)?.[1]?.toLowerCase()
    ?? (frame === "starlight" ? "starlight" : undefined);
  // The Starlight surface is dark unless the fence asks for light; without an explicit scheme
  // its tokens would otherwise follow the reader's light palette and vanish on that surface.
  const colorScheme = meta.match(/(?:^|\s)color-scheme=(?:["']?)(dark|light)(?:["']?)(?:\s|$)/i)?.[1]?.toLowerCase()
    ?? (theme === "starlight" ? "dark" : undefined);
  if (!frame && !theme && !colorScheme) return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const generatedFrame = template.content.querySelector(".expressive-code .frame, .frame");
  if (frame === "macos") generatedFrame?.classList.add("is-macos");
  if (frame === "none") generatedFrame?.classList.add("is-none");
  if (theme === "starlight") generatedFrame?.classList.add("theme-starlight");
  if (colorScheme) {
    generatedFrame?.classList.add(`scheme-${colorScheme}`);
    for (const code of template.content.querySelectorAll("code[data-ec-theme]")) code.dataset.ecTheme = colorScheme;
  }
  return template.innerHTML;
}

async function getExpressiveCodeEngine() {
  if (!expressiveCodeEnginePromise) {
    expressiveCodeEnginePromise = Promise.all([
      loadShikiTheme("night-owl-light"),
      loadShikiTheme("night-owl"),
    ]).then(([lightTheme, darkTheme]) => new ExpressiveCode({
      themes: [lightTheme, darkTheme],
      themeCssSelector: (theme) => [`[data-ec-theme="${theme.type}"]`],
      plugins: [
        pluginCollapsibleSections(),
        pluginLineNumbers(),
        pluginCore(),
        pluginNotation(),
        pluginFocus(),
        pluginLineStates(),
        pluginWordDiff(),
        pluginWhitespace(),
        pluginBrackets(),
        pluginSwatches({
          languages: "all",
          formats: ["hex", "rgb", "hsl", "hwb", "lab", "lch", "oklab", "oklch", "named"],
          shape: "rounded",
          size: "0.8em",
          hover: true,
          copy: true,
          prose: false,
          match: "value",
          delimiters: {},
          byLanguage: {},
        }),
        pluginShellCopy(),
        pluginCodeLinks(),
        pluginPlaceholders({ storage: "session" }),
        pluginPlayground(),
        pluginRunnable({ runtimes: { javascript: URL.createObjectURL(new Blob([javascriptRuntimeSource], { type: "text/javascript" })) } }),
        pluginMentions(),
        pluginPermalinks(),
        pluginHiddenLines(),
        pluginExpandable(),
        pluginWalkthrough(),
        pluginCallouts(),
        pluginAnnotations(),
        pluginFootnotes(),
        pluginSquiggles(),
        pluginLanguageBadge(),
        pluginCustomCopyButton(),
      ],
      defaultProps: {
        wrap: true,
        overridesByLang: {
          shellsession: {
            showLineNumbers: false,
          },
        },
      },
      styleOverrides: {
        codeBackground: "var(--codeblock-bg)",
        borderRadius: "0.75rem",
        borderColor: "none",
        codeFontSize: "0.875rem",
        codeFontFamily: "var(--m3e-font-mono-family)",
        codeLineHeight: "1.5rem",
        frames: {
          editorBackground: "var(--codeblock-bg)",
          terminalBackground: "var(--codeblock-bg)",
          terminalTitlebarBackground: "var(--codeblock-topbar-bg)",
          editorTabBarBackground: "var(--codeblock-topbar-bg)",
          editorActiveTabBackground: "none",
          editorActiveTabIndicatorBottomColor: "var(--primary)",
          editorActiveTabIndicatorTopColor: "none",
          editorTabBarBorderBottomColor: "var(--codeblock-topbar-bg)",
          terminalTitlebarBorderBottomColor: "none",
        },
        textMarkers: { delHue: 0, insHue: 180, markHue: 250 },
      },
      frames: {
        showCopyToClipboardButton: false,
      },
    }));
  }
  return expressiveCodeEnginePromise;
}

export async function ensureExpressiveCodeStyles(root) {
  if (typeof document === "undefined") return;
  const queryRoot = root ?? document;
  if (!expressiveCodeStylesPromise) {
    expressiveCodeStylesPromise = getExpressiveCodeEngine().then(async (engine) => `${await engine.getBaseStyles()}\n${await engine.getThemeStyles()}`);
  }
  if (queryRoot.querySelector("style[data-expressive-code-styles]")) return;
  const style = document.createElement("style");
  style.dataset.expressiveCodeStyles = "true";
  style.textContent = await expressiveCodeStylesPromise;
  document.head.append(style);
}

let expressiveCodeInteractionsInstalled = false;

/* VS Code's Webview CSP blocks the module scripts that Starlight injects.
   Delegate copy-button clicks from the document instead, matching the 5173
   reader's success state without a second script source. */
export function installExpressiveCodeInteractions(root) {
  if (typeof document === "undefined" || expressiveCodeInteractionsInstalled) return;
  expressiveCodeInteractionsInstalled = true;
  const scope = root ?? document;
  scope.addEventListener("click", async (event) => {
    const button = event.target?.closest?.(".copy-btn");
    if (!button) return;
    const host = button.closest("[data-expressive-code-code]");
    const code = host?.getAttribute("data-expressive-code-code") ?? button.closest("pre")?.querySelector("code")?.textContent;
    if (code == null) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      button.classList.add("success");
      window.setTimeout(() => button.classList.remove("success"), 1200);
    } catch {
      // Clipboard permission can be denied by the debug host; leave the button unchanged.
    }
  });
}

export function refreshExpressiveCodeInteractions() {
  if (typeof document !== "undefined") refreshStarlightClients();
}

function appendExpressiveCodeBlockStyles(styles) {
  if (typeof document === "undefined" || !styles?.size) return;
  let style = document.head.querySelector("style[data-expressive-code-block-styles]");
  if (!style) {
    style = document.createElement("style");
    style.dataset.expressiveCodeBlockStyles = "true";
    document.head.append(style);
  }
  const existing = style.textContent ?? "";
  for (const css of styles) {
    if (!css || existing.includes(css)) continue;
    style.append(document.createTextNode(`\n${css}`));
  }
}


/* EC 0.44 renders line-marker labels as an absolutely-positioned ::before on
   the code, which overlaps long labels with the code text. The official
   documentation renders long labels on their own line: promote any label
   longer than a few characters into a dedicated badge line above the code. */
export function promoteLongTextMarkerLabels(root) {
  for (const line of root.querySelectorAll(".ec-line.tm-label")) {
    const raw = line.style.getPropertyValue("--tmLabel") || "";
    const label = raw.replace(/^'|'$/g, "").trim();
    if (!label || label.length <= 4) continue;
    const markerType = ["mark", "ins", "del"].find((type) => line.classList.contains(type)) ?? "";
    const labelLine = document.createElement("div");
    labelLine.className = `ec-line tm-label-line ${markerType}`.trim();
    labelLine.innerHTML = `<div class="gutter" aria-hidden="true"><div class="ln"></div></div><div class="code"><span class="tm-label-badge">${escapeHtml(label)}</span></div>`;
    line.style.removeProperty("--tmLabel");
    line.classList.remove("tm-label");
    line.before(labelLine);
  }
}

export async function renderExpressiveCodeHost(host) {
  const engine = await getExpressiveCodeEngine();
  const result = await engine.render({
    code: host.getAttribute("data-expressive-code-code") ?? "",
    language: host.getAttribute("data-expressive-code-language") ?? "",
    meta: normalizeExpressiveCodeFrameMeta(host.getAttribute("data-expressive-code-meta") ?? ""),
  });
  appendExpressiveCodeBlockStyles(result.styles);
  host.innerHTML = applyFrameFlavor(toHtml(result.renderedGroupAst), host.getAttribute("data-expressive-code-meta") ?? "");
  promoteLongTextMarkerLabels(host);
  host.dataset.expressiveCodeReady = "true";
  if (host.isConnected) refreshExpressiveCodeInteractions();
  if (ecRenderCache.size >= EC_CACHE_LIMIT) {
    ecRenderCache.delete(ecRenderCache.keys().next().value);
  }
  ecRenderCache.set(expressiveCodeFingerprint(host), host.innerHTML);
  return result;
}

/* ------------------------------------------------------------------ *
 * Syntax registration (unchanged contract with loommark-core)
 * ------------------------------------------------------------------ */

export const SHIRONE_FEATURES = [
  "abbreviation", "acfun", "admonition", "artplayer", "audio-reader", "bilibili",
  "code-tree", "collapse-panels", "content-annotation", "expressive-code", "fields",
  "file-tree", "github-card", "image-grid", "image-presentation", "include", "marker",
  "math", "mermaid", "option-groups", "spoiler", "steps", "youtube"
];

const CONTAINERS = ["panel", "note", "info", "tip", "important", "warning", "caution", "details", "grid", "steps", "collapse", "field-group", "field", "file-tree", "code-tree"];
const LEAF_DIRECTIVES = ["github", "youtube", "bilibili", "acfun", "artplayer"];

function registerDefinition(registry, type, category, container) {
  registry.registerNodeDefinition({ type, schema: { name: `shirone.${type}`, version: 1 }, category, container });
}

function createLineRule({ id, type = id, pattern, attrs = () => ({}) }) {
  return {
    id,
    category: "block",
    priority: 45,
    parse(context) {
      if (context.offset !== context.lineFrom) return null;
      const match = context.line.match(pattern);
      if (!match) return null;
      return { type, end: context.lineTo, attrs: attrs(match) };
    }
  };
}

function createContentAnnotationDefinitionRule() {
  const opening = /^ {0,3}\[\+([^\]\s]+)\]:\s*(.*)$/;
  return {
    id: "shirone.content-annotation-definition",
    category: "block",
    priority: 58,
    parse(context) {
      if (context.offset !== context.lineFrom) return null;
      const match = context.line.match(opening);
      if (!match) return null;
      let cursor = context.lineTo;
      const body = match[2] ? [match[2]] : [];
      while (cursor < context.end) {
        const nextFrom = cursor + 1;
        const nextEnd = context.source.indexOf("\n", nextFrom);
        const nextTo = nextEnd < 0 || nextEnd > context.end ? context.end : nextEnd;
        const line = context.source.slice(nextFrom, nextTo);
        if (!/^ {2,}\S/.test(line)) break;
        body.push(line.trim());
        cursor = nextTo;
      }
      return {
        type: "contentAnnotationDefinition",
        end: cursor,
        attrs: { label: match[1], value: body.join("\n") },
      };
    },
  };
}

function createAbbreviationReferenceRule() {
  return {
    id: "shirone.abbreviation-ref",
    category: "inline",
    priority: 36,
    parse(context) {
      const match = context.source.slice(context.offset, context.end).match(/^[A-Z][A-Z0-9+.-]{1,47}/);
      if (!match || (context.offset > 0 && /[A-Za-z0-9+.-]/.test(context.source[context.offset - 1]))) return null;
      const boundary = context.offset + match[0].length;
      if (boundary < context.end && /[A-Za-z0-9+.-]/.test(context.source[boundary])) return null;
      const definition = new RegExp(`^\\*\\[${match[0].replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\]:\\s*(.+)$`, "m").exec(context.source);
      if (!definition) return null;
      return { type: "abbreviation", end: boundary, attrs: { term: match[0], expansion: definition[1].trim() } };
    },
  };
}

function createCodeTreeReferenceRule() {
  const pattern = /^ {0,3}@\[code-tree(?:\s+([^\]]+))?\]\(([^)]+)\)\s*$/i;
  return {
    id: "shirone.code-tree-reference",
    category: "block",
    priority: 60,
    parse(context) {
      if (context.offset !== context.lineFrom) return null;
      const match = context.line.match(pattern);
      if (!match) return null;
      return {
        type: "codeTree",
        end: context.lineTo,
        attrs: { ...parseDirectiveAttributes(match[1]), dir: match[2].trim() },
      };
    },
  };
}

function createNamedFenceRule({ id, name, type = id }) {
  const opener = new RegExp("^ {0,3}([`~]{3,})" + name + "(.*)$", "i");
  return {
    id,
    category: "block",
    priority: 50,
    parse(context) {
      if (context.offset !== context.lineFrom) return null;
      const opening = context.line.match(opener);
      if (!opening) return null;
      const marker = opening[1][0];
      const length = opening[1].length;
      let cursor = context.lineTo < context.end ? context.lineTo + 1 : context.lineTo;
      let close;
      while (cursor < context.end) {
        const lineEnd = context.source.indexOf("\n", cursor);
        const to = lineEnd < 0 || lineEnd > context.end ? context.end : lineEnd;
        const line = context.source.slice(cursor, to);
        if (new RegExp(`^ {0,3}${marker}{${length},}\\s*$`).test(line)) {
          close = { from: cursor, to };
          break;
        }
        cursor = to < context.end ? to + 1 : to;
      }
      const contentFrom = context.lineTo < context.end ? context.lineTo + 1 : context.lineTo;
      const contentTo = close?.from ?? context.end;
      return {
        type,
        end: close?.to ?? context.end,
        attrs: { ...parseDirectiveAttributes(opening[2]), value: context.source.slice(contentFrom, contentTo).replace(/\n$/, ""), recovered: !close }
      };
    }
  };
}

function createOptionGroupsRule() {
  const opener = /^ {0,3}:{3,}\s*tabs(?:#([a-z0-9][a-z0-9._-]*))?(?:\{([^}]*)\})?\s*$/i;
  const closer = /^ {0,3}:{3,}\s*$/;
  const directive = /^ {0,3}:{3,}\s*[A-Za-z][\w-]*/;
  const tabMarker = /^ {0,3}@tab(?::active)?(?:\s+(.*?))?\s*$/i;

  return {
    id: "shirone.option-groups",
    category: "block",
    priority: 60,
    parse(context) {
      if (context.offset !== context.lineFrom) return null;
      const opening = context.line.match(opener);
      if (!opening) return null;
      let cursor = context.lineTo < context.end ? context.lineTo + 1 : context.lineTo;
      let depth = 1;
      let close;
      const markers = [];
      let fenceMarker;
      let fenceLength = 0;
      while (cursor < context.end) {
        const lineEnd = context.source.indexOf("\n", cursor);
        const lineTo = lineEnd < 0 || lineEnd > context.end ? context.end : lineEnd;
        const text = context.source.slice(cursor, lineTo);
        const fence = text.match(/^ {0,3}(`{3,}|~{3,})/);
        if (fenceMarker) {
          if (new RegExp(`^ {0,3}${fenceMarker}{${fenceLength},}\\s*$`).test(text)) fenceMarker = undefined;
        } else if (fence) {
          fenceMarker = fence[1][0];
          fenceLength = fence[1].length;
        } else if (closer.test(text)) {
          depth -= 1;
          if (depth === 0) {
            close = { from: cursor, to: lineTo };
            break;
          }
        } else if (directive.test(text)) {
          depth += 1;
        } else if (depth === 1) {
          const marker = text.match(tabMarker);
          if (marker) markers.push({ from: cursor, to: lineTo, active: /^ {0,3}@tab:active/i.test(text), tail: marker[1]?.trim() ?? "" });
        }
        cursor = lineTo < context.end ? lineTo + 1 : lineTo;
      }

      const bodyFrom = context.lineTo < context.end ? context.lineTo + 1 : context.lineTo;
      const bodyTo = close?.from ?? context.end;
      const sections = markers.map((marker, index) => {
        const sectionFrom = marker.to < bodyTo ? marker.to + 1 : marker.to;
        const sectionTo = markers[index + 1]?.from ?? bodyTo;
        const valueMatch = marker.tail.match(/^(.*?)(?:\s+#([a-z0-9][a-z0-9._-]*))$/i);
        return {
          title: (valueMatch?.[1] ?? marker.tail).trim() || `Option ${index + 1}`,
          value: valueMatch?.[2] ?? String(index + 1),
          active: marker.active,
          from: sectionFrom,
          to: sectionTo,
        };
      });
      const attrs = {
        ...parseDirectiveAttributes(opening[2]),
        ...(opening[1] ? { sync: opening[1] } : {}),
        tabs: sections.map(({ title, value, active }) => ({ title, value, active })),
        recovered: !close,
      };
      const slots = sections.length >= 2
        ? Object.fromEntries(sections.map((section, index) => [`tab-${index}`, context.parseBlocks(section.from, section.to)]))
        : { default: context.parseBlocks(bodyFrom, bodyTo) };
      return {
        type: "option-groups",
        end: close?.to ?? context.end,
        attrs,
        slots,
        ...(!close ? { recovered: true, diagnostics: [{ severity: "error", code: "syntax.unclosed", message: "Unclosed tabs option group", source: { from: context.offset, to: context.end } }] } : {}),
      };
    }
  };
}

function createInlinePatternRule({ id, type = id, pattern, attrs }) {
  return {
    id,
    category: "inline",
    priority: 35,
    parse(context) {
      const match = context.source.slice(context.offset, context.end).match(new RegExp(`^${pattern.source}`, pattern.flags.replace("g", "")));
      if (!match) return null;
      return { type, end: context.offset + match[0].length, attrs: attrs(match) };
    }
  };
}

function createMathRules(registry) {
  registry.registerRule(createLineRule({ id: "shirone.math.block", type: "mathBlock", pattern: /^ {0,3}\$\$(.*)\$\$\s*$/, attrs: (match) => ({ value: match[1] }) }));
  registry.registerRule(createInlinePatternRule({ id: "shirone.math.inline", type: "math", pattern: /^\$([^$\n]+)\$/, attrs: (match) => ({ value: match[1] }) }));
  registerDefinition(registry, "math", "inline", false);
  registerDefinition(registry, "mathBlock", "block", false);
}

function createImageRules(registry) {
  registry.registerRule(createInlinePatternRule({
    id: "shirone.image-presentation",
    type: "image",
    pattern: /^!\[([^\n]*)\]\(([^)\s]+)(?:\s+["']([^"']*)["'])?\)/,
    attrs: (match) => {
      const width = match[1].match(/(?:^|\s)w-(\d{1,3})%/i);
      const widthValue = width ? Number(width[1]) : undefined;
      const alt = match[1].replace(/(?:^|\s)w-\d{1,3}%/i, "").trim();
      return {
        alt,
        src: match[2],
        ...(match[3] ? { caption: match[3] } : {}),
        ...(widthValue && widthValue >= 1 && widthValue <= 100 ? { width: widthValue } : {}),
      };
    }
  }));
  registerDefinition(registry, "image", "inline", false);
}

/* Official spoiler/audio-reader labels accept inline Markdown
   (:spoiler[is hidden **ayyy**]), so their label content is parsed into
   inline slots instead of being kept as plain text. */
function createRichTextDirectiveRule({ id, name, type, priority = 36 }) {
  const opener = `:${name}[`;
  return {
    id,
    category: "inline",
    priority,
    parse(context) {
      const rest = context.source.slice(context.offset, context.end);
      if (!rest.toLowerCase().startsWith(opener)) return null;
      const closeIndex = rest.indexOf("]", opener.length);
      if (closeIndex < 0) return { type, end: context.end, attrs: {}, recovered: true };
      const labelFrom = context.offset + opener.length;
      const labelTo = context.offset + closeIndex;
      const slots = { default: context.parseInlines(labelFrom, labelTo) };
      const tail = rest.slice(closeIndex + 1);
      const attrMatch = tail.match(/^\{([^}]*)\}/);
      return {
        type,
        end: context.offset + closeIndex + 1 + (attrMatch ? attrMatch[0].length : 0),
        attrs: { label: rest.slice(opener.length, closeIndex), ...(attrMatch ? parseDirectiveAttributes(attrMatch[1]) : {}) },
        slots,
      };
    },
  };
}

/* GitHub-style alerts: a blockquote whose first line is [!TYPE] renders as
   the same M3 admonition as the :::directives. Body lines keep their
   original text (inline Markdown in alert bodies is plain text). */
function createGithubAlertRule() {
  const header = /^ {0,3}> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
  const bodyLine = /^ {0,3}>(?: (.*))?[ \t]*$/;
  return {
    id: "shirone.github-alert",
    category: "block",
    priority: 47,
    parse(context) {
      if (context.offset !== context.lineFrom) return null;
      const match = context.line.match(header);
      if (!match) return null;
      const type = match[1].toLowerCase();
      let cursor = context.lineTo < context.end ? context.lineTo + 1 : context.lineTo;
      const body = [];
      while (cursor < context.end) {
        const nl = context.source.indexOf("\n", cursor);
        const to = nl < 0 || nl > context.end ? context.end : nl;
        const line = context.source.slice(cursor, to);
        const m = line.match(bodyLine);
        if (!m) break;
        body.push(m[1] ?? "");
        cursor = to < context.end ? to + 1 : to;
      }
      return {
        type,
        end: cursor,
        attrs: { title: match[1].toUpperCase(), body: body.join("\n").trim() },
      };
    },
  };
}

export function registerShironeExtensions(registry) {
  registry.registerRule(createAnnotationRule());
  registry.registerConverter("annotation", createAnnotationConverter());
  registry.registerNodeDefinition(annotationNodeDefinition);
  registry.registerRule(createMarkRule());
  registerDefinition(registry, "mark", "inline", false);

  for (const name of CONTAINERS) {
    const type = name === "details" ? "admonition-details" : name;
    registry.registerRule(createDirectiveContainerRule({ id: `shirone.${name}`, name, type, priority: 32 }));
    registerDefinition(registry, type, "block", true);
  }
  registry.registerRule(createOptionGroupsRule());
  registerDefinition(registry, "option-groups", "block", true);
  for (const name of LEAF_DIRECTIVES) {
    registry.registerRule(createLeafDirectiveRule({ id: `shirone.${name}`, name, type: name }));
    registerDefinition(registry, name, "block", false);
  }

  registry.registerRule(createRichTextDirectiveRule({ id: "shirone.spoiler", name: "spoiler", type: "spoiler" }));
  registry.registerRule(createRichTextDirectiveRule({ id: "shirone.audio-reader", name: "audio-reader", type: "audioReader" }));
  registry.registerRule(createGithubAlertRule());
  registerDefinition(registry, "spoiler", "inline", false);
  registerDefinition(registry, "audioReader", "inline", false);

  registry.registerRule(createInlinePatternRule({ id: "shirone.content-annotation", type: "contentAnnotation", pattern: /^\[\+([^\s]+)\]/, attrs: (match) => ({ label: match[1] }) }));
  registry.registerRule(createContentAnnotationDefinitionRule());
  registry.registerRule(createLineRule({ id: "shirone.abbreviation", type: "abbreviationDefinition", pattern: /^\*\[([^\n]+)\]:\s*(.+)$/, attrs: (match) => ({ term: match[1], expansion: match[2] }) }));
  registry.registerRule(createAbbreviationReferenceRule());
  registry.registerRule(createLineRule({ id: "shirone.include", type: "include", pattern: /^ {0,3}<!--\s*@include:\s*([^\s]+?)(?:\{(\d*)-(\d*)\}|#([A-Za-z0-9._-]+))?\s*-->\s*$/, attrs: (match) => ({ path: match[1], ...(match[2] ? { start: Number(match[2]) } : {}), ...(match[3] ? { end: Number(match[3]) } : {}), ...(match[4] ? { region: match[4] } : {}) }) }));
  registry.registerRule(createInlinePatternRule({ id: "shirone.marker", type: "marker", pattern: /^==([^=\n]+)==(?:\{\.([A-Za-z][\w-]*)\})?/, attrs: (match) => ({ value: match[1], variant: match[2] ?? "primary" }) }));
  registerDefinition(registry, "contentAnnotation", "inline", false);
  registerDefinition(registry, "abbreviation", "inline", false);
  registerDefinition(registry, "abbreviationDefinition", "block", false);
  registerDefinition(registry, "include", "block", false);
  registerDefinition(registry, "marker", "inline", false);

  registry.registerRule({
    id: "shirone.hr",
    category: "block",
    priority: 40,
    parse(context) {
      if (context.offset !== context.lineFrom) return null;
      if (!/^ {0,3}(?:-[ -]*-|\*[ *]*\*|_[ _]*_)[ \t]*$/.test(context.line)) return null;
      return { type: "hr", end: context.lineTo, attrs: {} };
    },
  });
  registerDefinition(registry, "hr", "block", false);

  createMathRules(registry);
  createImageRules(registry);
  registry.registerRule(createNamedFenceRule({ id: "shirone.file-tree-fence", name: "file-tree", type: "fileTree" }));
  registerDefinition(registry, "fileTree", "block", true);
  registry.registerRule(createCodeTreeReferenceRule());
  registerDefinition(registry, "codeTree", "block", true);
  registerDefinition(registry, "contentAnnotationDefinition", "block", false);
  return registry;
}

/* ------------------------------------------------------------------ *
 * Presentation: behaviors emit the exact DOM contract of the Shirone
 * theme (m3-* classes), so the copied Shirone CSS applies 1:1.
 * ------------------------------------------------------------------ */

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character] ?? character));
}

function attr(value) {
  return escapeHtml(String(value ?? ""));
}

function safeUrl(value) {
  const url = String(value ?? "").trim();
  return /^(?:https:\/\/|http:\/\/|\/|\.\/|\.\.\/|#)/i.test(url) ? attr(url) : "#blocked";
}

function nodeText(node) {
  if (!node) return "";
  if (node.type === "text") return String(node.attrs.value ?? "");
  return Object.values(node.slots ?? {}).flat().map(nodeText).join("");
}

function renderInlineMath(value) {
  try {
    return katex.renderToString(String(value ?? ""), { throwOnError: false, output: "html" });
  } catch {
    return `<code>${escapeHtml(value)}</code>`;
  }
}

function renderMath(node) {
  if (node.type === "mathBlock") {
    return `<div class="katex-display-container">${renderInlineMath(node.attrs.value)}</div>`;
  }
  return renderInlineMath(node.attrs.value);
}

const MERMAID_TOOLBAR_ICONS = {
  toggle: "M6 14q-.825 0-1.412-.587T4 12t.588-1.412T6 10t1.413.588T8 12t-.587 1.413T6 14m6 0q-.825 0-1.412-.587T10 12t.588-1.412T12 10t1.413.588T14 12t-.587 1.413T12 14m6 0q-.825 0-1.412-.587T16 12t.588-1.412T18 10t1.413.588T20 12t-.587 1.413T18 14",
  zoomIn: "M8.5 10.5h-1q-.425 0-.712-.288T6.5 9.5t.288-.712T7.5 8.5h1v-1q0-.425.288-.712T9.5 6.5t.713.288t.287.712v1h1q.425 0 .713.288t.287.712t-.288.713t-.712.287h-1v1q0 .425-.288.713T9.5 12.5t-.712-.288T8.5 11.5zm1 5.5q-2.725 0-4.612-1.888T3 9.5t1.888-4.612T9.5 3t4.613 1.888T16 9.5q0 1.1-.35 2.075T14.7 13.3l5.6 5.6q.275.275.275.7t-.275.7t-.7.275t-.7-.275l-5.6-5.6q-.75.6-1.725.95T9.5 16m0-2q1.875 0 3.188-1.312T14 9.5t-1.312-3.187T9.5 5T6.313 6.313T5 9.5t1.313 3.188T9.5 14",
  zoomOut: "M8 10.5q-.425 0-.712-.288T7 9.5t.288-.712T8 8.5h3q.425 0 .713.288T12 9.5t-.288.713T11 10.5zM9.5 16q-2.725 0-4.612-1.888T3 9.5t1.888-4.612T9.5 3t4.613 1.888T16 9.5q0 1.1-.35 2.075T14.7 13.3l5.6 5.6q.275.275.275.7t-.275.7t-.7.275t-.7-.275l-5.6-5.6q-.75.6-1.725.95T9.5 16m0-2q1.875 0 3.188-1.312T14 9.5t-1.312-3.187T9.5 5T6.313 6.313T5 9.5t1.313 3.188T9.5 14",
  reset: "M20 8V6h-2q-.425 0-.712-.288T17 5t.288-.712T18 4h2q.825 0 1.413.588T22 6v2q0 .425-.288.713T21 9t-.712-.288T20 8M2 8V6q0-.825.588-1.412T4 4h2q.425 0 .713.288T7 5t-.288.713T6 6H4v2q0 .425-.288.713T3 9t-.712-.288T2 8m18 12h-2q-.425 0-.712-.288T17 19t.288-.712T18 18h2v-2q0-.425.288-.712T21 15t.713.288T22 16v2q0 .825-.587 1.413T20 20M4 20q-.825 0-1.412-.587T2 18v-2q0-.425.288-.712T3 15t.713.288T4 16v2h2q.425 0 .713.288T7 19t-.288.713T6 20zm2-6v-4q0-.825.588-1.412T8 8h8q.825 0 1.413.588T18 10v4q0 .825-.587 1.413T16 16H8q-.825 0-1.412-.587T6 14",
  fullscreen: "M5 19h2q.425 0 .713.288T8 20t-.288.713T7 21H4q-.425 0-.712-.288T3 20v-3q0-.425.288-.712T4 16t.713.288T5 17zm14 0v-2q0-.425.288-.712T20 16t.713.288T21 17v3q0 .425-.288.713T20 21h-3q-.425 0-.712-.288T16 20t.288-.712T17 19zM5 5v2q0 .425-.288.713T4 8t-.712-.288T3 7V4q0-.425.288-.712T4 3h3q.425 0 .713.288T8 4t-.288.713T7 5zm14 0h-2q-.425 0-.712-.288T16 4t.288-.712T17 3h3q.425 0 .713.288T21 4v3q0 .425-.288.713T20 8t-.712-.288T19 7z",
  close: "M8.4 17.6 6.4 15.6l3.6-3.6-3.6-3.6 2-2 3.6 3.6 3.6-3.6 2 2-3.6 3.6 3.6 3.6-2 2-3.6-3.6Z",
};

function mermaidToolbarButton(action, icon, label) {
  return `<button type="button" class="m3-icon-button m3-icon-button--standard m3-icon-button--xsmall m3-icon-button--round m3-state-layer" data-mermaid-action="${action}" aria-label="${label}" title="${label}"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" role="img" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="${icon}"></path></svg></button>`;
}

function renderCodeBlock(node) {
  const value = String(node.attrs.value ?? "");
  const language = String(node.attrs.fenceLanguage ?? node.attrs.language ?? "plaintext");
  if (language.toLowerCase() === "mermaid") {
    const diagramId = `shirone-mermaid-${node.source?.from ?? value.length}`;
    return `<figure class="markdown-mermaid shirone-mermaid" data-mermaid-state="pending"><div class="markdown-mermaid__surface"><pre class="markdown-mermaid__fallback"><code>${escapeHtml(value)}</code></pre><div class="markdown-mermaid__controls"><div class="mermaid-viewer__toolbar-row" data-mermaid-toolbar><div class="m3-toolbar m3-toolbar--collapsed mermaid-viewer__toolbar" role="toolbar" aria-label="Diagram controls"><button type="button" class="m3-toolbar__toggle" aria-label="Diagram controls" aria-expanded="false"><span class="mermaid-viewer__controls-icon" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="${MERMAID_TOOLBAR_ICONS.toggle}"></path></svg></span></button><div class="m3-toolbar__content" hidden>${mermaidToolbarButton("zoom-in", MERMAID_TOOLBAR_ICONS.zoomIn, "Zoom in")}${mermaidToolbarButton("zoom-out", MERMAID_TOOLBAR_ICONS.zoomOut, "Zoom out")}${mermaidToolbarButton("reset", MERMAID_TOOLBAR_ICONS.reset, "Reset view")}${mermaidToolbarButton("fullscreen", MERMAID_TOOLBAR_ICONS.fullscreen, "Open fullscreen")}</div></div></div></div><div id="${attr(diagramId)}" class="markdown-mermaid__diagram markdown-mermaid__viewport shirone-mermaid-diagram" data-mermaid-source="${attr(value)}" role="region" aria-label="Mermaid diagram" tabindex="0"></div></div></figure>`;
  }
  return `<div class="expressive-code expressive-code-host" data-expressive-code-host data-ec-theme="light" data-expressive-code-code="${attr(value)}" data-expressive-code-language="${attr(language)}" data-expressive-code-meta="${attr(node.attrs.meta ?? "")}"><pre><code>${escapeHtml(value)}</code></pre></div>`;
}

const ADMONITION_LABELS = { note: "Note", info: "Info", tip: "Tip", important: "Important", warning: "Warning", caution: "Caution", details: "Details" };

function renderAlertBody(text) {
  const escaped = escapeHtml(text);
  const linked = escaped.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  const bolded = linked.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return `<p>${bolded.replace(/\n/g, "<br />")}</p>`;
}

function renderAdmonition(node, children) {
  const type = node.type === "admonition-details" ? "details" : node.type;
  const title = String(node.attrs.title ?? node.attrs.label ?? ADMONITION_LABELS[type] ?? type.toUpperCase());
  const bodyContent = children || (node.attrs.body ? renderAlertBody(node.attrs.body) : "");
  const body = bodyContent ? `<div class="m3-admonition__body">${bodyContent}</div>` : "";
  const headerInner = `<span class="m3-admonition__indicator" aria-hidden="true"></span><span class="bdm-title m3-admonition__title">${escapeHtml(title)}</span>`;
  if (type === "details") {
    return `<details class="admonition bdm-details m3-admonition not-prose" data-admonition="details"><summary class="m3-admonition__header m3-state-layer">${headerInner}<span class="m3-admonition__chevron" aria-hidden="true"></span></summary>${body}</details>`;
  }
  return `<aside class="admonition bdm-${attr(type)} m3-admonition not-prose" data-admonition="${attr(type)}" role="note"><div class="m3-admonition__header">${headerInner}</div>${body}</aside>`;
}

const MARK_VARIANTS = new Set(["primary", "secondary", "tertiary", "error", "tip"]);

function renderMarker(node) {
  const candidate = String(node.attrs.variant ?? "primary");
  const variant = MARK_VARIANTS.has(candidate) ? candidate : "primary";
  return `<mark class="m3-marker m3-marker--${variant}" data-marker="${variant}">${escapeHtml(node.attrs.value ?? "")}</mark>`;
}

function renderMediaCard(kind, node) {
  const target = node.attrs.repo ?? node.attrs.src ?? node.attrs.id ?? node.attrs.bvid ?? node.attrs.acid ?? "";
  const title = String(node.attrs.title ?? "").trim() || String(target);
  const href = kind === "github" ? `https://github.com/${target}`
    : kind === "youtube" ? `https://www.youtube.com/watch?v=${target}`
      : kind === "bilibili" ? `https://www.bilibili.com/video/${target}${node.attrs.p ? `?p=${encodeURIComponent(node.attrs.p)}` : ""}`
        : kind === "acfun" ? `https://www.acfun.cn/v/${target}`
          : String(target);
  return { kind, target: String(target), title, href, attrs: node.attrs };
}

function renderGithubCard(node) {
  const { target, href } = renderMediaCard("github", node);
  const valid = /^[\w.-]+\/[\w.-]+$/.test(String(target));
  if (!valid) return `<p class="m3-media-invalid">Unsupported GitHub repository: ${escapeHtml(target)}</p>`;
  const [owner, repo = ""] = String(target).split("/");
  return `<a class="card-github fetch-waiting" href="${attr(href)}" target="_blank" rel="noreferrer" data-github-repo="${attr(target)}"><div class="gc-titlebar"><div class="gc-titlebar-left"><span class="gc-avatar fetch-waiting"></span><span class="gc-owner">${escapeHtml(owner)}/</span><span class="gc-repo">${escapeHtml(repo)}</span></div><span class="github-logo"></span></div><div class="gc-description">&nbsp;</div><div class="gc-infobar"><span class="gc-language"></span><span class="gc-stars"></span><span class="gc-forks"></span><span class="gc-license"></span></div></a>`;
}

function renderVideoFacade(kind, node) {
  const card = renderMediaCard(kind, node);
  let valid = true;
  let playerUrl = "";
  let poster = "";
  if (kind === "youtube") {
    valid = /^[A-Za-z0-9_-]{11}$/.test(card.target);
    playerUrl = valid ? `https://www.youtube-nocookie.com/embed/${card.target}?rel=0&modestbranding=1` : "";
    poster = valid ? `https://i.ytimg.com/vi/${card.target}/hqdefault.jpg` : "";
  } else if (kind === "bilibili") {
    valid = /^BV[1-9A-HJ-NP-Za-km-z]{10}$/.test(card.target);
    playerUrl = valid ? `https://player.bilibili.com/player.html?bvid=${card.target}${node.attrs.p ? `&page=${encodeURIComponent(node.attrs.p)}` : ""}&high_quality=1&danmaku=0&autoplay=0` : "";
  } else if (kind === "acfun") {
    valid = /^ac\d+$/.test(card.target);
    playerUrl = valid ? `https://www.acfun.cn/player/${card.target}` : "";
  }
  if (!valid) return `<p class="m3-media-invalid">Unsupported ${escapeHtml(kind)} source: ${escapeHtml(card.target)}</p>`;
  return `<figure class="m3-${attr(kind)} not-prose" data-video-provider="${attr(kind)}"><div class="m3-${attr(kind)}__stage"${poster ? ` style="background-image:url('${attr(poster)}');background-size:cover;background-position:center"` : ""}><button type="button" class="m3-${attr(kind)}__play" aria-label="Play ${escapeHtml(kind)} video" data-video-activate data-video-url="${attr(playerUrl)}"><span class="m3-${attr(kind)}__play-icon" aria-hidden="true"></span></button></div><figcaption class="m3-${attr(kind)}__caption"><span class="m3-${attr(kind)}__title">${escapeHtml(card.title)}</span><a class="m3-${attr(kind)}__source" href="${attr(card.href)}" target="_blank" rel="noreferrer">${escapeHtml(kind)}</a></figcaption></figure>`;
}

function renderArtPlayer(node) {
  const card = renderMediaCard("artplayer", node);
  const valid = /^(?:https:\/\/|http:\/\/|\/|\.\/|\.\.\/)/i.test(String(card.target));
  if (!valid) return `<p class="m3-media-invalid">Unsupported media source: ${escapeHtml(card.target)}</p>`;
  return `<figure class="m3-artplayer not-prose"><video class="m3-artplayer__video" src="${safeUrl(card.target)}" title="${attr(card.title)}" preload="metadata" controls></video><figcaption class="m3-artplayer__caption"><span class="m3-artplayer__title">${escapeHtml(card.title)}</span></figcaption></figure>`;
}

/* --- trees --------------------------------------------------------- */

const TREE_INDENT_PREFIXES = ["│   ", "|   ", "    ", "\t"];
const TREE_BRANCH_PREFIXES = ["├──", "└──", "+---", "\\---"];

function parseTreeEntry(rawSource) {
  let source = rawSource.trimEnd();
  let status = null;
  if (source.startsWith("++ ")) {
    status = "added";
    source = source.slice(3).trim();
  } else if (source.startsWith("-- ") || source.startsWith("— ") || source.startsWith("– ")) {
    status = "deleted";
    source = source.slice(source.startsWith("-- ") ? 3 : 2).trim();
  }
  const commentMatch = source.match(/^(.*?)\s+#\s+(.+)$/);
  const comment = commentMatch ? commentMatch[2].trim() : "";
  if (commentMatch) source = commentMatch[1].trim();
  const emphasized = /^\*\*.*\*\*$/.test(source);
  const name = emphasized ? source.slice(2, -2) : source;
  return {
    name,
    comment,
    status,
    emphasized,
    isDirectory: name.endsWith("/") || name.endsWith("\\"),
    isExplicitDirectory: name.endsWith("/") || name.endsWith("\\"),
  };
}

function parseUnicodeFileTree(value) {
  const roots = [];
  const stack = [];
  const parsedLines = String(value ?? "")
    .split(/\r?\n/)
    .map((line) => {
      const text = line.replace(/\t/g, "    ").trimEnd();
      if (!text.trim()) return null;
      let cursor = 0;
      let depth = 0;
      let matched = true;
      while (matched) {
        matched = false;
        for (const prefix of TREE_INDENT_PREFIXES) {
          if (text.startsWith(prefix, cursor)) {
            cursor += prefix.length;
            depth += 1;
            matched = true;
            break;
          }
        }
      }
      const branch = TREE_BRANCH_PREFIXES.find((prefix) => text.startsWith(prefix, cursor));
      if (branch) {
        cursor += branch.length;
        depth += 1;
      }
      const entrySource = text.slice(cursor).trim();
      return entrySource ? { depth, entry: parseTreeEntry(entrySource) } : null;
    })
    .filter(Boolean);
  if (!parsedLines.length) return roots;
  const minimumDepth = Math.min(...parsedLines.map((line) => line.depth));
  for (const parsed of parsedLines) {
    const depth = Math.min(parsed.depth - minimumDepth, stack.length);
    const entry = { ...parsed.entry, children: [] };
    if (depth === 0) roots.push(entry);
    else {
      const parent = stack[depth - 1];
      parent.children.push(entry);
      parent.isDirectory = true;
    }
    stack[depth] = entry;
    stack.length = depth + 1;
  }
  return roots;
}

const TREE_ICON_TONES = new Set(["primary", "secondary", "tertiary", "error"]);

function treeFileTone(name) {
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (["ts", "tsx", "mts", "cts", "css", "html", "htm", "py", "go"].includes(extension)) return "primary";
  if (["js", "jsx", "mjs", "cjs", "vue", "json", "json5"].includes(extension)) return "secondary";
  if (["styl", "stylus", "astro", "md", "mdx"].includes(extension)) return "tertiary";
  if (["svelte", "rs", "png", "jpg", "jpeg", "webp", "svg"].includes(extension)) return "error";
  return "";
}

function renderTreeIcon(entry) {
  if (entry.isDirectory) {
    return `<span class="m3-file-tree__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg></span>`;
  }
  const tone = treeFileTone(entry.name);
  return `<span class="m3-file-tree__icon${tone ? ` m3-file-tree__icon--${tone}` : ""}" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/></svg></span>`;
}

function renderFileTreeRow(entry, includeSpacer) {
  const diff = entry.status === "added" ? "+" : entry.status === "deleted" ? "-" : "";
  return `${includeSpacer ? `<span class="m3-disclosure__indicator m3-disclosure__indicator--spacer" aria-hidden="true"></span>` : ""}<span class="m3-file-tree__diff">${diff}</span>${renderTreeIcon(entry)}<span class="m3-file-tree__name">${escapeHtml(entry.name)}</span>${entry.comment ? `<span class="m3-file-tree__comment">${escapeHtml(entry.comment)}</span>` : ""}`;
}

function renderFileTreeList(entries, level, root, label) {
  const items = entries.map((entry) => {
    const className = ["m3-file-tree__node", entry.isDirectory ? "m3-file-tree__node--directory" : "m3-file-tree__node--file"];
    if (entry.status) className.push(`m3-file-tree__node--${entry.status}`);
    if (entry.emphasized) className.push("m3-file-tree__node--emphasized");
    const hasChildren = entry.children.length > 0;
    const row = renderFileTreeRow(entry, !hasChildren);
    const inner = hasChildren
      ? `<details class="m3-disclosure m3-file-tree__disclosure"${entry.isExplicitDirectory ? "" : " open"}><summary class="m3-disclosure__summary m3-file-tree__row m3-state-layer"><span class="m3-disclosure__indicator" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg></span>${row}</summary><div class="m3-disclosure__content m3-file-tree__branch">${renderFileTreeList(entry.children, level + 1, false, "")}</div></details>`
      : `<div class="m3-file-tree__row">${row}</div>`;
    return `<li class="${className.join(" ")}" role="treeitem" aria-level="${level}">${inner}</li>`;
  }).join("");
  return `<ul class="${root ? "m3-file-tree__root" : "m3-file-tree__children"}" role="${root ? "tree" : "group"}"${root && label ? ` aria-label="${attr(label)}"` : ""}>${items}</ul>`;
}

function renderFileTree(node) {
  const entries = parseUnicodeFileTree(node.attrs.value);
  if (!entries.length) return "";
  const title = String(node.attrs.title ?? "").trim();
  const header = title ? `<div class="m3-file-tree__header"><span class="m3-file-tree__title">${escapeHtml(title)}</span></div>` : "";
  return `<div class="m3-file-tree not-prose">${header}${renderFileTreeList(entries, 1, true, title)}</div>`;
}

function renderCodeTree(node, children, context) {
  const title = String(node.attrs.title ?? "").trim();
  const height = String(node.attrs.height ?? "").trim() || "20rem";
  let files = [];
  const codeBlocks = (node.slots?.default ?? []).filter((child) => child.type === "codeBlock");
  if (codeBlocks.length) {
    files = codeBlocks.map((block, index) => ({
      path: String(block.attrs.title ?? `file-${index + 1}`),
      block,
    }));
  } else if (node.attrs.dir) {
    files = [{ path: String(node.attrs.dir).replace(/\\/g, "/").replace(/^\.?\//, "") }];
  }
  if (!files.length) return children || "";

  const entry = String(node.attrs.entry ?? "").trim();
  let activePath = String(files[0].path).replace(/\\/g, "/").replace(/^\.?\//, "");
  if (entry) {
    const matched = files.find((file) => file.path === entry || file.path.endsWith(`/${entry}`) || file.path.split("/").pop() === entry);
    if (matched) activePath = matched.path;
  } else {
    const active = files.find((file) => file.active);
    if (active) activePath = active.path;
  }

  const dirIcon = `<span class="m3-code-tree__dir-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg></span>`;
  const fileIcon = (name) => {
    const tone = treeFileTone(name);
    return `<span class="m3-code-tree__file-icon m3-file-tree__icon${tone ? ` m3-file-tree__icon--${tone}` : ""}" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/></svg></span>`;
  };

  const buildTree = (paths, rootLabel) => {
    const rootNodes = [];
    for (const path of paths) {
      const parts = path.split("/").filter(Boolean);
      let bucket = rootNodes;
      let prefix = "";
      parts.forEach((part, level) => {
        const isFile = level === parts.length - 1;
        prefix = prefix ? `${prefix}/${part}` : part;
        let node = bucket.find((candidate) => candidate.name === part && candidate.isFile === isFile);
        if (!node) {
          node = { name: part, isFile, fullPath: prefix, children: [] };
          bucket.push(node);
        }
        bucket = node.children;
      });
    }
    const renderNodes = (nodes, level) => nodes.map((node) => {
      if (node.isFile) {
        const selected = node.fullPath === activePath;
        return `<li class="m3-code-tree__tree-node m3-code-tree__tree-node--file" role="treeitem" aria-level="${level}" aria-selected="${selected}"><button type="button" class="m3-code-tree__file-btn${selected ? " m3-code-tree__file-btn--active" : ""}" data-file-target="${attr(node.fullPath)}" tabindex="${selected ? 0 : -1}"><span class="m3-disclosure__indicator m3-disclosure__indicator--spacer" aria-hidden="true"></span>${fileIcon(node.name)}<span class="m3-code-tree__file-name">${escapeHtml(node.name)}</span></button></li>`;
      }
      return `<li class="m3-code-tree__tree-node m3-code-tree__tree-node--dir" role="treeitem" aria-level="${level}"><details class="m3-disclosure m3-code-tree__disclosure" open><summary class="m3-disclosure__summary m3-state-layer m3-code-tree__dir-label"><span class="m3-disclosure__indicator" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg></span><span class="m3-code-tree__dir-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg></span><span class="m3-code-tree__dir-name">${escapeHtml(node.name)}</span></summary><div class="m3-disclosure__content m3-code-tree__branch"><ul class="m3-code-tree__sub-tree" role="group">${renderNodes(node.children, level + 1)}</ul></div></details></li>`;
    }).join("");
    return `<nav class="m3-code-tree__nav" aria-label="${attr(rootLabel || "Code files")}"><ul class="m3-code-tree__tree-root" role="tree" aria-label="${attr(rootLabel || "Code files")}">${renderNodes(rootNodes, 1)}</ul></nav>`;
  };

  const panels = files.map((file) => {
    const selected = file.path === activePath;
    const content = file.block ? renderCodeBlock(file.block) : "";
    return `<div class="m3-code-tree__panel${selected ? "" : " hidden"}" data-file-path="${attr(file.path)}"${selected ? "" : " hidden"}>${content}</div>`;
  }).join("");

  const header = `<div class="m3-code-tree__header"><div class="m3-code-tree__header-start"><span class="m3-code-tree__header-icon" aria-hidden="true">${dirIcon}</span><span class="m3-code-tree__title">${escapeHtml(title || "Project")}</span></div><div class="m3-code-tree__header-actions"></div></div>`;
  return `<div class="m3-code-tree not-prose" style="--code-tree-height: ${attr(height)};"${title ? ` aria-label="${attr(title)}"` : ""}>${header}<div class="m3-code-tree__body">${buildTree(files.map((file) => file.path), title)}<main class="m3-code-tree__content">${panels}</main></div></div>`;
}

/* --- M3 structured containers -------------------------------------- */

function renderOptionGroups(node, children, context) {
  const tabs = Array.isArray(node.attrs.tabs) ? node.attrs.tabs : [];
  if (!tabs.length) return children || context.renderSlots(node);
  const groupId = `shirone-options-${node.source?.from ?? 0}`;
  const markedActive = tabs.some((tab) => tab?.active === true);
  const entries = tabs.map((tab, index) => {
    const active = tab.active === true || (!markedActive && index === 0);
    const content = node.slots[`tab-${index}`] ?? [];
    const panel = `<section id="${attr(groupId)}-panel-${index + 1}" class="m3-option-group__panel${active ? " m3-option-group__panel--active" : ""}" role="tabpanel" aria-labelledby="${attr(groupId)}-tab-${index + 1}" tabindex="0" data-option-value="${attr(tab.value ?? index + 1)}"${active ? "" : " hidden"}><div class="m3-option-group__panel-title">${escapeHtml(tab.title ?? `Option ${index + 1}`)}</div><div class="m3-option-group__panel-content">${content.map((child) => context.renderNode(child)).join("")}</div></section>`;
    const button = `<button type="button" id="${attr(groupId)}-tab-${index + 1}" class="m3-option-group__tab m3-state-layer${active ? " m3-option-group__tab--active" : ""}" role="tab" aria-controls="${attr(groupId)}-panel-${index + 1}" aria-selected="${active}" tabindex="${active ? 0 : -1}" data-option-value="${attr(tab.value ?? index + 1)}"><span class="m3-option-group__tab-label">${escapeHtml(tab.title ?? `Option ${index + 1}`)}</span></button>`;
    return { panel, button };
  });
  return `<div class="m3-option-group not-prose" data-option-group data-initial-index="0"${node.attrs.sync ? ` data-sync-key="${attr(node.attrs.sync)}"` : ""}><div class="m3-option-group__tablist" role="tablist" aria-orientation="horizontal">${entries.map((entry) => entry.button).join("")}</div><div class="m3-option-group__panels">${entries.map((entry) => entry.panel).join("")}</div></div>`;
}

const FIELD_TAG_LABELS = { required: "Required", optional: "Optional", deprecated: "Deprecated" };

function renderField(node, children, context) {
  const metadata = {
    name: String(node.attrs.name ?? node.attrs.label ?? "").trim(),
    type: node.attrs.type ?? node.attrs["@type"],
    default: node.attrs.default ?? node.attrs["@default"],
    required: node.attrs.required === true || String(node.attrs.required).toLowerCase() === "true",
    optional: node.attrs.optional === true || String(node.attrs.optional).toLowerCase() === "true",
    deprecated: node.attrs.deprecated === true || String(node.attrs.deprecated).toLowerCase() === "true",
  };
  const body = [];
  for (const child of node.slots?.default ?? []) {
    if (child.type !== "paragraph") {
      body.push(child);
      continue;
    }
    const lines = nodeText(child).split("\n").map((line) => line.trim()).filter(Boolean);
    if (!lines.length || lines.some((line) => !line.startsWith("@"))) {
      body.push(child);
      continue;
    }
    for (const line of lines) {
      const match = line.match(/^@([a-z]+)(?:\s+(.*))?$/i);
      if (!match) continue;
      const tag = match[1].toLowerCase();
      const value = (match[2] ?? "").trim().replace(/^`|`$/g, "");
      if (tag === "required" || tag === "optional" || tag === "deprecated") metadata[tag] = true;
      else if (value && !metadata[tag]) metadata[tag] = value;
    }
  }
  const status = metadata.required ? "required" : metadata.deprecated ? "deprecated" : metadata.optional ? "optional" : "";
  const meta = [`<span class="m3-field__name">${escapeHtml(metadata.name || "Field")}</span>`];
  if (status) meta.push(`<span class="m3-field__status m3-field__status--${status}">${escapeHtml(FIELD_TAG_LABELS[status])}</span>`);
  if (metadata.type) meta.push(`<code class="m3-field__type">${escapeHtml(metadata.type)}</code>`);
  const rendered = [`<div class="m3-field__meta">${meta.join("")}</div>`];
  if (metadata.default) rendered.push(`<code class="m3-field__default">${escapeHtml(metadata.default)}</code>`);
  const description = body.map((child) => context.renderNode(child)).join("");
  if (description) rendered.push(`<div class="m3-field__description">${description}</div>`);
  return `<div class="m3-field" data-field>${rendered.join("")}</div>`;
}

function renderFieldGroup(node, children, context) {
  const label = node.attrs.title ?? node.attrs.label;
  const heading = label ? `<div class="m3-field-group__title">${escapeHtml(String(label))}</div>` : "";
  return `<div class="m3-field-group not-prose" data-field-group>${heading}${children}</div>`;
}

function renderSteps(node, children, context) {
  let title = String(node.attrs.title ?? node.attrs.label ?? "").trim().slice(0, 200);
  const rawNodes = [...(node.slots?.default ?? [])];
  const listNode = rawNodes.find((child) => child.type === "list" && child.attrs.ordered === true);
  if (!listNode) return children;

  const startValue = node.attrs.start ?? listNode.attrs.start;
  const start = Number.parseInt(String(startValue ?? "1"), 10) > 0 ? Number.parseInt(String(startValue ?? "1"), 10) : 1;
  const items = (listNode.slots.default ?? []).map((item, index) => {
    const inner = Object.values(item.slots ?? {}).flat().map((child) => context.renderNode(child)).join("");
    return `<li class="m3-steps__item"><span class="m3-steps__index" aria-hidden="true">${start + index}</span><div class="m3-steps__content">${inner}</div></li>`;
  }).join("");
  const list = `<ol class="m3-steps__list" start="${start}">${items}</ol>`;
  const containerChildren = title ? `<p class="m3-steps__title">${escapeHtml(title)}</p>${list}` : list;
  return `<${title ? "section" : "div"} class="m3-steps not-prose"${title ? ` aria-label="${attr(title)}"` : ""}>${containerChildren}</${title ? "section" : "div"}>`;
}

function renderCollapse(node, children, context) {
  const accordion = node.attrs.accordion === true || String(node.attrs.accordion ?? "").toLowerCase() === "true";
  const expand = node.attrs.expand === true || String(node.attrs.expand ?? "").toLowerCase() === "true" || accordion;
  const rawNodes = [...(node.slots?.default ?? [])];
  const listNode = rawNodes.find((child) => child.type === "list");
  if (!listNode) return children;

  const groupName = accordion ? `shirone-collapse-${node.source?.from ?? 0}` : undefined;
  const items = (listNode.slots.default ?? []).map((item) => {
    const blocks = [...(item.slots?.default ?? [])];
    const first = blocks.shift();
    let marker = null;
    let titleText = "";
    if (first && first.type === "paragraph") {
      const firstChild = first.slots.default?.[0];
      if (firstChild?.type === "text") {
        const match = String(firstChild.attrs.value ?? "").match(/^:([+-])(?:[\t ]+|$)/);
        if (match) {
          marker = match[1];
          firstChild.attrs.value = String(firstChild.attrs.value).slice(match[0].length);
        }
      }
      titleText = nodeText(first);
    }
    const body = blocks.map((child) => context.renderNode(child)).join("");
    return { marker, titleText, body, hasTitle: Boolean(titleText) };
  }).filter((item) => item.hasTitle);

  const markedOpenIndex = items.findIndex((item) => item.marker === "+");
  const accordionOpenIndex = markedOpenIndex >= 0 ? markedOpenIndex : expand ? 0 : -1;
  const panels = items.map((item, index) => {
    const open = accordion ? index === accordionOpenIndex : item.marker === "+" || (expand && item.marker !== "-");
    return `<details class="m3-disclosure m3-collapse__item"${open ? " open" : ""}${groupName ? ` name="${attr(groupName)}"` : ""}><summary class="m3-disclosure__summary m3-state-layer m3-collapse__summary"><span class="m3-disclosure__indicator" aria-hidden="true"><span class="m3-collapse__chevron"></span></span><span class="m3-collapse__title">${escapeHtml(item.titleText)}</span></summary><div class="m3-disclosure__content m3-collapse__content">${item.body}</div></details>`;
  }).join("");
  return `<div class="m3-collapse not-prose" data-collapse-mode="${accordion ? "accordion" : "multiple"}">${panels}</div>`;
}

function collectImages(nodes, found = []) {
  for (const node of nodes ?? []) {
    if (node.type === "image") found.push(node);
    for (const children of Object.values(node.slots ?? {})) collectImages(children, found);
  }
  return found;
}

function renderGrid(node, children, context) {
  const columns = Math.min(6, Math.max(1, Number(node.attrs.columns ?? 3) || 3));
  const requestedAspect = String(node.attrs.aspect ?? "").trim();
  const aspect = /^\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?$/.test(requestedAspect) ? requestedAspect.replace(/\s+/g, "") : "16/10";
  const fit = node.attrs.fit === "contain" ? "contain" : "cover";
  const items = collectImages(node.slots?.default).map((child) => {
    const caption = String(child.attrs.caption ?? child.attrs.alt ?? "");
    return `<figure class="image-grid__item"><a class="image-grid__link no-styling" href="${safeUrl(child.attrs.src)}" data-caption="${attr(caption)}"><img src="${safeUrl(child.attrs.src)}" alt="${attr(child.attrs.alt)}" loading="lazy" decoding="async" onerror="this.hidden=true;this.parentElement.style.minHeight='9rem'" /></a>${caption ? `<figcaption class="image-grid__caption">${escapeHtml(caption)}</figcaption>` : ""}</figure>`;
  }).join("");
  return `<div class="image-grid not-prose" data-columns="${columns}" style="--image-grid-columns:${columns};--image-grid-aspect-ratio:${attr(aspect.replace("/", " / "))};--image-grid-fit:${fit};">${items}</div>`;
}

function renderImage(node) {
  const isPresented = node.attrs.width || node.attrs.caption;
  const style = node.attrs.width ? ` style="width:${attr(node.attrs.width)}%"` : "";
  const img = `<img src="${safeUrl(node.attrs.src)}" alt="${attr(node.attrs.alt)}" loading="lazy"${style} onerror="this.hidden=true;this.nextElementSibling.hidden=false" /><span class="shirone-image-placeholder" hidden>Image preview</span>`;
  if (!isPresented) return img;
  return `<figure class="markdown-image-figure not-prose">${img}${node.attrs.caption ? `<figcaption class="markdown-image-caption">${escapeHtml(node.attrs.caption)}</figcaption>` : ""}</figure>`;
}

/* --- inline components ---------------------------------------------- */

let contentNoteCounter = 0;

function renderSpoiler(node, children, context) {
  const content = children || context.renderSlots(node);
  return `<button type="button" class="m3-spoiler m3-state-layer" data-spoiler aria-expanded="false">${content}</button>`;
}

function renderAudioReader(node) {
  const source = String(node.attrs.src ?? "");
  const label = String(node.attrs.label ?? node.attrs.title ?? "Audio");
  return `<span class="m3-audio-reader"><audio class="m3-audio-reader__media" src="${safeUrl(source)}" preload="none"></audio><button type="button" class="m3-audio-reader__toggle" aria-label="Play audio" data-audio-src="${safeUrl(source)}"><svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button><span class="m3-audio-reader__source">${escapeHtml(label)}</span></span>`;
}

function renderContentAnnotation(node) {
  contentNoteCounter += 1;
  const anchor = `--lm-content-note-${node.source?.from ?? contentNoteCounter}`;
  return `<button type="button" class="m3-content-note__trigger" style="anchor-name:${attr(anchor)}" data-content-note-anchor="${attr(anchor)}" aria-haspopup="dialog">${escapeHtml(node.attrs.label ?? "")}</button>`;
}

function renderContentAnnotationDefinition(node) {
  return `<span class="m3-content-note__definition" data-annotation-definition="${attr(node.attrs.label)}" data-annotation-value="${attr(node.attrs.value ?? "")}" hidden></span>`;
}

function renderAbbreviation(node) {
  return `<abbr class="m3-abbreviation" data-abbr-expansion="${attr(node.attrs.expansion ?? node.attrs.term ?? "")}">${escapeHtml(node.attrs.term ?? "")}</abbr>`;
}

export function createShironeBehaviors() {
  const behaviors = {};

  behaviors.text = (node) => escapeHtml(node.attrs.value ?? "");
  behaviors.paragraph = (node, children) => `<p>${children}</p>`;
  behaviors.heading = (node, children) => {
    const level = Math.min(6, Math.max(1, Number(node.attrs.level ?? 1)));
    const text = nodeText(node).trim();
    const slug = text.toLowerCase().replace(/[^\w\s\u4e00-\u9fff-]/g, "").trim().replace(/\s+/g, "-") || `section-${node.source?.from ?? 0}`;
    return `<h${level} id="${attr(slug)}">${children}<a class="anchor" href="#${attr(slug)}" aria-label="Link to this section"><span class="anchor-icon" aria-hidden="true">#</span></a></h${level}>`;
  };
  behaviors.strong = (node, children) => `<strong>${children}</strong>`;
  behaviors.emphasis = (node, children) => `<em>${children}</em>`;
  behaviors.code = (node) => `<code>${escapeHtml(node.attrs.value ?? "")}</code>`;
  behaviors.codeBlock = renderCodeBlock;
  behaviors.list = (node, children) => {
    const tag = node.attrs.ordered ? "ol" : "ul";
    const start = node.attrs.ordered && node.attrs.start && Number(node.attrs.start) !== 1 ? ` start="${attr(String(node.attrs.start))}"` : "";
    return `<${tag}${start}>${children}</${tag}>`;
  };
  behaviors.listItem = (node, children) => `<li>${children}</li>`;
  behaviors.blockquote = (node, children) => `<blockquote>${children}</blockquote>`;
  behaviors.hr = () => "<hr />";

  behaviors.mark = (node, children) => `<mark class="lm-mark">${children}</mark>`;
  behaviors.annotation = (node, children) => `<aside class="lm-annotation" data-node-id="${attr(node.identity?.value ?? "annotation")}"><div class="lm-annotation__tag">${escapeHtml(node.attrs.side ?? "annotation")} annotation${node.identity ? `<span data-annotation-id>${attr(node.identity.value)}</span>` : ""}</div>${children}</aside>`;
  behaviors.panel = (node, children) => `<section class="lm-extension-panel" data-node-type="panel"><div class="lm-extension-panel__head"><span>Extension container</span><span${node.attrs.recovered ? " class=\"is-recovered\"" : ""}>${node.attrs.recovered ? "needs closing delimiter" : "panel"}</span></div>${children}</section>`;

  for (const type of ["note", "info", "tip", "important", "warning", "caution", "admonition-details"]) behaviors[type] = renderAdmonition;
  behaviors.marker = renderMarker;
  behaviors["option-groups"] = renderOptionGroups;
  behaviors.field = renderField;
  behaviors["field-group"] = renderFieldGroup;
  behaviors.steps = renderSteps;
  behaviors.collapse = renderCollapse;
  behaviors.grid = renderGrid;
  behaviors.fileTree = (node) => renderFileTree(node);
  behaviors.codeTree = (node, children, context) => renderCodeTree(node, children, context);
  behaviors["code-tree"] = (node, children, context) => renderCodeTree(node, children, context);
  behaviors.github = renderGithubCard;
  behaviors.youtube = (node) => renderVideoFacade("youtube", node);
  behaviors.bilibili = (node) => renderVideoFacade("bilibili", node);
  behaviors.acfun = (node) => renderVideoFacade("acfun", node);
  behaviors.artplayer = renderArtPlayer;
  behaviors.spoiler = renderSpoiler;
  behaviors.audioReader = renderAudioReader;
  behaviors.contentAnnotation = renderContentAnnotation;
  behaviors.contentAnnotationDefinition = renderContentAnnotationDefinition;
  behaviors.abbreviation = renderAbbreviation;
  behaviors.abbreviationDefinition = () => "";
  behaviors.include = (node) => `<span class="lm-include" data-include-path="${attr(node.attrs.path ?? "")}" hidden></span>`;
  behaviors.math = renderMath;
  behaviors.mathBlock = renderMath;
  behaviors.image = renderImage;
  return behaviors;
}
