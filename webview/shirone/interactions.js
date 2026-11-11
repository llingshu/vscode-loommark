/* Browser-only presentation interactions for Shirone M3 preview widgets.
   Markdown stays in the VS Code TextDocument; these handlers only enhance
   rendered preview widgets in the Webview DOM. */
import Panzoom from "@panzoom/panzoom";
import mermaid from "mermaid";

let interactionsInstalled = false;
let renderQueue = Promise.resolve();
let refreshTimer = 0;
let observer;
let interactionAbort;
let popoverLayer;
let presentationRoot = typeof document === "undefined" ? null : document.body;
let themeSource = null;
let currentThemeFingerprint = "";
const svgCache = new Map();
const ownersMap = new Map();
const pendingMermaid = new WeakSet();
const githubCards = new WeakSet();
const CACHE_LIMIT = 100;

const MERMAID_CONFIG = {
  theme: "base",
  look: "classic",
  securityLevel: "strict",
  startOnLoad: false,
  themeVariables: {
    background: "#eef0f8",
    primaryColor: "#dbe2f7",
    primaryTextColor: "#1a1f33",
    primaryBorderColor: "#3e56c9",
    lineColor: "#494e5e",
    secondaryColor: "#e9e4f7",
    secondaryTextColor: "#221a33",
    secondaryBorderColor: "#7350c4",
    tertiaryColor: "#e0ecf3",
    tertiaryTextColor: "#182430",
    tertiaryBorderColor: "#2b6f94",
    mainBkg: "#dbe2f7",
    nodeBkg: "#dbe2f7",
    nodeBorder: "#3e56c9",
    nodeTextColor: "#1a1f33",
    clusterBkg: "#f4f5fa",
    clusterBorder: "#b6bdd2",
    edgeLabelBackground: "#fbfbfd",
    fontFamily: "Outfit, sans-serif",
  },
};

const AUDIO_ICONS = {
  play: `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>`,
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function cssColorToHex(color, fallback = "#888888") {
  if (!color) return fallback;
  if (color.startsWith("#")) return color;
  const canvas = cssColorToHex.ctx ??= document.createElement("canvas").getContext("2d");
  canvas.fillStyle = "#000000";
  try { canvas.fillStyle = color; } catch { return fallback; }
  return canvas.fillStyle.startsWith("#") ? canvas.fillStyle : fallback;
}

function readColor(scope, name, fallback) {
  return cssColorToHex(getComputedStyle(scope).getPropertyValue(name).trim(), fallback);
}

/* The live M3 tokens drive both Mermaid's SVG colors and the per-diagram
   CSS roles; the fingerprint makes the SVG cache follow a theme change. */
function mermaidThemeRoles(scope) {
  const onSurface = readColor(scope, "--mc-on-surface", "#363039");
  const onSurfaceVariant = readColor(scope, "--mc-on-surface-variant", "#645d66");
  const primaryContainer = readColor(scope, "--mc-primary-container", "#ebc8ff");
  const onPrimaryContainer = readColor(scope, "--mc-on-primary-container", "#593e6c");
  const surface = readColor(scope, "--mc-surface", "#fff6fd");
  const surfaceLow = readColor(scope, "--mc-surface-container-low", "#faf1f9");
  const surfaceHigh = readColor(scope, "--mc-surface-container-high", "#f5ebf4");
  return {
    roles: {
      "--mermaid-canvas-text": onSurface,
      "--mermaid-canvas-line": onSurfaceVariant,
      "--mermaid-canvas-background": surface,
      "--mermaid-node-text": onPrimaryContainer,
      "--mermaid-node-background": primaryContainer,
      "--mermaid-journey-section-background": surfaceLow,
      "--mermaid-journey-section-text": onSurface,
      "--mermaid-journey-task-background": surfaceHigh,
      "--mermaid-journey-task-text": onSurface,
      "--mermaid-timeline-node-background": surfaceHigh,
      "--mermaid-timeline-node-text": onSurface,
      "--mermaid-git-label-background": surfaceLow,
      "--mermaid-git-label-text": onSurface,
      "--mermaid-kanban-column-background": surfaceLow,
      "--mermaid-kanban-column-text": onSurface,
      "--mermaid-kanban-card-background": surfaceHigh,
      "--mermaid-kanban-card-text": onSurface,
      "--mermaid-class-edge-label-background": primaryContainer,
      "--mermaid-class-edge-label-text": onPrimaryContainer,
    },
    variables: {
      background: readColor(scope, "--mermaid-canvas-background", readColor(scope, "--surface-container-lowest", "#fff7fd")),
      primaryColor: readColor(scope, "--primary-container", "#ebc8ff"),
      primaryTextColor: readColor(scope, "--on-primary-container", "#593e6c"),
      primaryBorderColor: readColor(scope, "--primary", "#715483"),
      lineColor: readColor(scope, "--on-surface-variant", "#645d66"),
      secondaryColor: readColor(scope, "--secondary-container", "#efdbf1"),
      secondaryTextColor: readColor(scope, "--on-secondary-container", "#49364b"),
      secondaryBorderColor: readColor(scope, "--secondary", "#715b72"),
      tertiaryColor: readColor(scope, "--tertiary-container", "#f8d8dd"),
      tertiaryTextColor: readColor(scope, "--on-tertiary-container", "#5e3e46"),
      tertiaryBorderColor: readColor(scope, "--tertiary", "#80565f"),
      mainBkg: readColor(scope, "--primary-container", "#ebc8ff"),
      nodeBkg: readColor(scope, "--primary-container", "#ebc8ff"),
      nodeBorder: readColor(scope, "--primary", "#715483"),
      nodeTextColor: readColor(scope, "--on-primary-container", "#593e6c"),
      clusterBkg: readColor(scope, "--surface-container", "#f5ebf4"),
      clusterBorder: readColor(scope, "--outline-variant", "#d2c2d1"),
      edgeLabelBackground: readColor(scope, "--surface-container-lowest", "#fff7fd"),
      fontFamily: "Outfit, sans-serif",
    },
    fingerprint: [
      scope.dataset.ecTheme ?? "light", readColor(scope, "--mc-primary", ""),
      primaryContainer, onPrimaryContainer, onSurfaceVariant, surface,
    ].join("|"),
  };
}

function applyMermaidThemeAttributes(figure, theme) {
  for (const [name, value] of Object.entries(theme.roles)) figure.style.setProperty(name, value);
  figure.setAttribute("data-mermaid-theme", theme.fingerprint);
}

function renderMermaidSvg(id, source, variables) {
  const pending = renderQueue.then(async () => {
    mermaid.initialize({ ...MERMAID_CONFIG, themeVariables: variables });
    return mermaid.render(id, source);
  });
  renderQueue = pending.catch(() => {});
  return pending;
}

function svgWithId(svg, id) {
  const previous = svg.match(/<svg\b[^>]*\bid="([^"]+)"/)?.[1];
  return previous ? svg.replaceAll(previous, id) : svg;
}

function mermaidSize(svg) {
  const viewBox = svg.getAttribute("viewBox")?.trim().split(/\s+/).map(Number);
  if (viewBox?.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) return { width: viewBox[2], height: viewBox[3] };
  const width = Number.parseFloat(svg.getAttribute("width") ?? "");
  const height = Number.parseFloat(svg.getAttribute("height") ?? "");
  return { width: width > 0 ? width : 640, height: height > 0 ? height : 360 };
}

function makeMermaidSession(diagram, svg, fullscreen = false) {
  const size = mermaidSize(svg);
  svg.style.width = `${size.width}px`;
  svg.style.height = `${size.height}px`;
  svg.style.maxWidth = "none";
  svg.style.margin = "0";
  const shell = document.createElement("div");
  shell.className = "shirone-mermaid-transform markdown-mermaid__transform";
  shell.style.width = `${size.width}px`;
  shell.style.height = `${size.height}px`;
  shell.style.marginLeft = `${-size.width / 2}px`;
  shell.style.marginTop = `${-size.height / 2}px`;
  shell.append(svg);
  diagram.replaceChildren(shell);
  const surface = diagram.closest(".markdown-mermaid__surface") ?? diagram;
  const measureFit = () => {
    if (fullscreen) {
      const rect = diagram.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return 1;
      return Math.min(rect.width / size.width, rect.height / size.height);
    }
    const style = getComputedStyle(surface);
    const available = surface.clientWidth - Number.parseFloat(style.paddingLeft || "0") - Number.parseFloat(style.paddingRight || "0");
    return available > 0 ? Math.min(1, available / size.width) : 1;
  };
  let fitScale = Math.max(0.01, measureFit());
  if (!fullscreen) diagram.style.height = `${Math.max(92, size.height * fitScale)}px`;
  const panzoom = Panzoom(shell, {
    animate: true,
    canvas: true,
    cursor: "default",
    disablePan: true,
    maxScale: fitScale * 8,
    minScale: fitScale * 0.5,
    startScale: fitScale,
    step: 0.25,
    touchAction: fullscreen ? "none" : "pan-y",
    excludeClass: "m3-toolbar",
    handleStartEvent: (event) => {
      if (!fullscreen && diagram.closest(".cm-editor") && panzoom.getScale() <= fitScale + 0.001) return;
      event.preventDefault();
      event.stopPropagation();
    },
  });
  panzoom.zoom(fitScale, { animate: false, force: true });
  const setPannable = () => {
    const scale = panzoom.getScale();
    panzoom.setOptions({
      disablePan: !(fullscreen || scale > fitScale + 0.001),
      cursor: fullscreen || scale > fitScale + 0.001 ? "grab" : "default",
      touchAction: fullscreen || scale > fitScale + 0.001 ? "none" : "pan-y",
    });
    diagram.setAttribute("data-mermaid-scale", scale.toFixed(4));
  };
  const zoomBy = factor => {
    panzoom.zoom(panzoom.getScale() * factor, { animate: true, force: true });
    window.requestAnimationFrame(setPannable);
  };
  const refit = () => {
    const userZoom = Math.min(8, Math.max(0.5, panzoom.getScale() / fitScale));
    const nextFit = Math.max(0.01, measureFit());
    if (!fullscreen) diagram.style.height = `${Math.max(92, size.height * nextFit)}px`;
    fitScale = nextFit;
    panzoom.setOptions({ minScale: nextFit * 0.5, maxScale: nextFit * 8, startScale: nextFit });
    panzoom.zoom(nextFit * userZoom, { animate: false, force: true });
    setPannable();
  };
  const resizeObserver = new ResizeObserver(refit);
  resizeObserver.observe(diagram);
  setPannable();
  return {
    zoomIn: () => zoomBy(1.25),
    zoomOut: () => zoomBy(0.8),
    reset: () => { panzoom.reset({ animate: true }); window.requestAnimationFrame(setPannable); },
    refit,
    getUserZoom: () => (fitScale > 0 ? panzoom.getScale() / fitScale : 1),
    applyUserZoom: zoom => { panzoom.zoom(fitScale * zoom, { animate: false, force: true }); setPannable(); },
    destroy: () => {
      resizeObserver.disconnect();
      panzoom.destroy();
      panzoom.resetStyle();
      diagram.removeAttribute("data-mermaid-scale");
      if (!fullscreen) diagram.style.removeProperty("height");
    },
  };
}

function attachMermaidControls(diagram) {
  const viewport = diagram.querySelector(".shirone-mermaid-diagram");
  const svg = viewport?.querySelector("svg");
  const toolbar = diagram.querySelector(".m3-toolbar");
  if (!viewport || !svg || !toolbar || ownersMap.has(diagram)) return;
  const inlineSession = makeMermaidSession(viewport, svg);
  const toggle = toolbar.querySelector(".m3-toolbar__toggle");
  const content = toolbar.querySelector(".m3-toolbar__content");
  const setExpanded = expanded => {
    toolbar.classList.toggle("m3-toolbar--expanded", expanded);
    toolbar.classList.toggle("m3-toolbar--collapsed", !expanded);
    toggle?.setAttribute("aria-expanded", String(expanded));
    if (content) content.hidden = !expanded;
  };
  let fullscreenSession;
  let fullscreenDialog;
  let dialogAbort;
  let previousOverflow;
  const closeFullscreen = () => {
    const zoom = fullscreenSession?.getUserZoom?.();
    fullscreenSession?.destroy();
    if (zoom !== undefined && zoom > 1.001) inlineSession.applyUserZoom(zoom);
    fullscreenSession = undefined;
    dialogAbort?.abort();
    dialogAbort = undefined;
    if (previousOverflow !== undefined) { document.body.style.overflow = previousOverflow; previousOverflow = undefined; }
    if (fullscreenDialog?.open) fullscreenDialog.close();
    fullscreenDialog?.remove();
    fullscreenDialog = undefined;
  };
  const openFullscreen = () => {
    closeFullscreen();
    const dialog = document.createElement("dialog");
    dialog.className = "m3-dialog mermaid-viewer__dialog shirone-mermaid-dialog";
    dialog.setAttribute("aria-label", "Mermaid diagram");
    dialog.innerHTML = `<div class="m3-dialog__header"><div class="m3-dialog__title">Mermaid diagram</div><button type="button" class="m3-dialog__close-btn m3-state-layer" data-mermaid-dialog-close aria-label="Close">×</button></div><div class="m3-dialog__content"><div class="mermaid-viewer__fullscreen-shell"><div class="mermaid-viewer__fullscreen-viewport" data-mermaid-fullscreen-viewport role="region" aria-label="Mermaid diagram" tabindex="0"></div><div class="mermaid-viewer__fullscreen-toolbar"><div class="m3-toolbar m3-toolbar--expanded" role="toolbar" aria-label="Diagram controls"><div class="m3-toolbar__content"><button type="button" class="m3-icon-button" data-mermaid-dialog-action="zoom-in" aria-label="Zoom in">+</button><button type="button" class="m3-icon-button" data-mermaid-dialog-action="zoom-out" aria-label="Zoom out">−</button><button type="button" class="m3-icon-button" data-mermaid-dialog-action="reset" aria-label="Reset view">↺</button><button type="button" class="m3-icon-button" data-mermaid-dialog-action="close" aria-label="Close fullscreen">×</button></div></div></div></div></div>`;
    document.body.append(dialog);
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const fullscreenViewport = dialog.querySelector("[data-mermaid-fullscreen-viewport]");
    const clone = svg.cloneNode(true);
    clone.removeAttribute("style");
    fullscreenViewport.append(clone);
    fullscreenDialog = dialog;
    fullscreenSession = makeMermaidSession(fullscreenViewport, clone, true);
    const carriedZoom = inlineSession.getUserZoom();
    if (carriedZoom > 1.001) fullscreenSession.applyUserZoom(carriedZoom);
    dialogAbort = new AbortController();
    const { signal } = dialogAbort;
    dialog.addEventListener("click", event => {
      const button = event.target instanceof Element ? event.target.closest("button") : null;
      if (button?.hasAttribute("data-mermaid-dialog-close") || event.target === dialog) {
        closeFullscreen();
        return;
      }
      const action = button?.getAttribute("data-mermaid-dialog-action");
      if (action === "zoom-in") fullscreenSession?.zoomIn();
      if (action === "zoom-out") fullscreenSession?.zoomOut();
      if (action === "reset") fullscreenSession?.reset();
      if (action === "close") closeFullscreen();
    }, { signal });
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      closeFullscreen();
    }, { signal });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => fullscreenSession?.refit()));
    dialog.showModal();
  };
  const abort = new AbortController();
  const { signal } = abort;
  toggle?.addEventListener("click", () => setExpanded(!toolbar.classList.contains("m3-toolbar--expanded")), { signal });
  toolbar.addEventListener("click", event => {
    const button = event.target.closest("button[data-mermaid-action]");
    const action = button?.getAttribute("data-mermaid-action");
    if (action === "zoom-in") inlineSession.zoomIn();
    if (action === "zoom-out") inlineSession.zoomOut();
    if (action === "reset") inlineSession.reset();
    if (action === "fullscreen") openFullscreen();
  }, { signal });
  document.addEventListener("pointerdown", event => {
    if (!toolbar.classList.contains("m3-toolbar--expanded")) return;
    if (event.target instanceof Node && (toolbar.contains(event.target) || viewport.contains(event.target))) return;
    setExpanded(false);
  }, { capture: true, signal });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !fullscreenDialog?.open) setExpanded(false);
  }, { signal });
  ownersMap.set(diagram, {
    destroy: () => {
      abort.abort();
      closeFullscreen();
      inlineSession.destroy();
      ownersMap.delete(diagram);
    },
  });
}

function ensurePopoverLayer() {
  if (popoverLayer?.isConnected) return popoverLayer;
  popoverLayer = document.createElement("div");
  popoverLayer.className = "extension-demo-popover-layer";
  document.body.append(popoverLayer);
  return popoverLayer;
}

let contentNoteCounter = 0;
function ensureContentNotePopover(trigger, layer) {
  const label = trigger.textContent.trim();
  const anchor = trigger.getAttribute("data-content-note-anchor") ?? "";
  const key = trigger.dataset.contentNotePopoverKey ??= `note-${anchor || label}-${++contentNoteCounter}`;
  let popover = layer.querySelector(`[data-content-note-popover="${CSS.escape(key)}"]`);
  if (!popover) {
    const definition = presentationRoot.querySelector(`[data-annotation-definition="${CSS.escape(label)}"]`);
    popover = document.createElement("div");
    popover.className = "m3-content-note__popover";
    popover.setAttribute("popover", "manual");
    popover.dataset.contentNotePopover = key;
    popover.innerHTML = `<p class="m3-content-note__label">${escapeHtml(label)}</p><div class="m3-content-note__body">${escapeHtml(definition?.getAttribute("data-annotation-value") ?? "No definition found in this document.")}</div>`;
    layer.append(popover);
  }
  popover.style.setProperty("--content-note-anchor", anchor);
  return popover;
}

function placeContentNotePopover(trigger, popover) {
  const rect = trigger.getBoundingClientRect();
  const margin = 16;
  const maxWidth = Math.min(352, window.innerWidth - margin * 2);
  const width = Math.min(popover.getBoundingClientRect().width || maxWidth, maxWidth);
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
  const top = Math.min(rect.bottom + 10, Math.max(margin, window.innerHeight - popover.getBoundingClientRect().height - margin));
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
  popover.style.maxWidth = `${maxWidth}px`;
}

let abbreviationCounter = 0;
function ensureAbbreviationPopover(abbr) {
  let popover = abbr.nextElementSibling;
  if (!popover?.matches(".m3-abbreviation__popover")) {
    popover = document.createElement("div");
    popover.className = "m3-abbreviation__popover";
    popover.setAttribute("popover", "manual");
    popover.textContent = abbr.getAttribute("data-abbr-expansion") ?? "";
    const expansion = abbr.getAttribute("data-abbr-expansion") ?? "";
    abbr.style.anchorName = `--lm-abbr-${expansion.length}-${++abbreviationCounter}`;
    popover.style.setProperty("--m3-abbr-anchor", abbr.style.anchorName);
    abbr.after(popover);
  }
  return popover;
}

function showIfClosed(element) { if (!element.matches(":popover-open")) element.showPopover(); }
function hideIfOpen(element) { if (element.matches(":popover-open")) element.hidePopover(); }
function closePopovers() {
  if (!popoverLayer) return;
  for (const popover of popoverLayer.querySelectorAll(":popover-open")) hideIfOpen(popover);
  for (const popover of presentationRoot.querySelectorAll(".m3-abbreviation__popover:popover-open")) hideIfOpen(popover);
}

function activateTab(tab) {
  const group = tab.closest(".m3-option-group, .lm-editor-tabs");
  const isLoomMark = group?.classList.contains("lm-editor-tabs");
  const tabSelector = isLoomMark ? ".lm-editor-tabs__tab" : ".m3-option-group__tab";
  const panelSelector = isLoomMark ? ".lm-editor-tabs__panel" : ".m3-option-group__panel";
  const activeClass = isLoomMark ? "is-active" : "m3-option-group__tab--active";
  const panelClass = isLoomMark ? "is-active" : "m3-option-group__panel--active";
  const value = tab.getAttribute("data-option-value");
  for (const item of group?.querySelectorAll(tabSelector) ?? []) {
    const active = item === tab;
    item.classList.toggle(activeClass, active);
    item.setAttribute("aria-selected", String(active));
    item.tabIndex = active ? 0 : -1;
  }
  for (const panel of group?.querySelectorAll(panelSelector) ?? []) {
    const active = panel.getAttribute("data-option-value") === value;
    panel.classList.toggle(panelClass, active);
    panel.hidden = !active;
  }
}

function handleInteraction(event) {
  const target = event.target?.closest?.("button, abbr, a.image-grid__link, [data-file-target]");
  if (!target || !(presentationRoot.contains(target) || target.closest(".m3-dialog"))) return;
  if (target.matches(".copy-btn")) {
    const host = target.closest("[data-expressive-code-code]");
    const code = host?.getAttribute("data-expressive-code-code") ?? target.closest(".expressive-code")?.querySelector("pre code")?.textContent;
    if (code == null) return;
    event.preventDefault();
    event.stopPropagation();
    void (async () => {
      try {
        await navigator.clipboard.writeText(code);
        target.classList.add("success");
        window.setTimeout(() => target.classList.remove("success"), 1200);
      } catch { /* Clipboard permission can be denied by the debug host. */ }
    })();
    return;
  }
  if (target.matches("[data-video-activate]")) {
    const stage = target.closest("[class*='__stage']");
    if (!stage || stage.querySelector("iframe")) return;
    const iframe = document.createElement("iframe");
    iframe.className = stage.className.replace("__stage", "__player");
    iframe.src = target.getAttribute("data-video-url") ?? "";
    iframe.allowFullscreen = true;
    iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture");
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation");
    stage.append(iframe);
    target.setAttribute("disabled", "true");
    return;
  }
  if (target.matches("[data-audio-src]")) {
    const holder = target.closest(".m3-audio-reader");
    const audio = holder?.querySelector("audio");
    const playing = target.classList.toggle("is-playing");
    target.setAttribute("aria-label", playing ? "Pause audio" : "Play audio");
    target.innerHTML = playing ? AUDIO_ICONS.pause : AUDIO_ICONS.play;
    for (const element of document.querySelectorAll(".m3-audio-reader audio")) if (element !== audio) element.pause();
    if (playing) audio?.play().catch(() => {}); else audio?.pause();
    return;
  }
  if (target.matches("a.image-grid__link")) {
    event.preventDefault();
    const layer = ensurePopoverLayer();
    const img = target.querySelector("img");
    let box = layer.querySelector(".m3-lightbox");
    if (!box) {
      box = document.createElement("dialog");
      box.className = "m3-lightbox";
      box.innerHTML = `<img alt="" /><p class="m3-lightbox__caption"></p>`;
      layer.append(box);
      box.addEventListener("click", () => box.close());
    }
    box.querySelector("img").src = target.getAttribute("href") ?? "";
    box.querySelector("img").alt = img?.alt ?? "";
    box.querySelector(".m3-lightbox__caption").textContent = target.getAttribute("data-caption") ?? "";
    if (!box.open) box.showModal();
    return;
  }
  if (target.matches(".m3-option-group__tab, .lm-editor-tabs__tab")) {
    activateTab(target);
    return;
  }
  if (target.matches("[data-file-target]")) {
    const tree = target.closest(".m3-code-tree");
    const path = target.getAttribute("data-file-target");
    for (const btn of tree?.querySelectorAll(".m3-code-tree__file-btn") ?? []) {
      const active = btn === target;
      btn.classList.toggle("m3-code-tree__file-btn--active", active);
      btn.setAttribute("aria-selected", String(active));
      btn.tabIndex = active ? 0 : -1;
    }
    for (const panel of tree?.querySelectorAll(".m3-code-tree__panel") ?? []) {
      const active = panel.getAttribute("data-file-path") === path;
      panel.classList.toggle("hidden", !active);
      panel.hidden = !active;
    }
    return;
  }
  if (target.matches("[data-spoiler]")) {
    const revealed = target.getAttribute("aria-expanded") === "true";
    target.setAttribute("aria-expanded", String(!revealed));
    return;
  }
  if (target.matches(".m3-content-note__trigger")) {
    const popover = ensureContentNotePopover(target, ensurePopoverLayer());
    placeContentNotePopover(target, popover);
    if (popover.matches(":popover-open")) hideIfOpen(popover); else showIfClosed(popover);
    return;
  }
  if (target.matches(".m3-abbreviation")) {
    const popover = ensureAbbreviationPopover(target);
    if (popover.matches(":popover-open")) hideIfOpen(popover); else showIfClosed(popover);
  }
}

function handleAbbreviationHover(event) {
  const abbr = event.target?.closest?.(".m3-abbreviation");
  if (!abbr || !presentationRoot.contains(abbr)) return;
  const popover = ensureAbbreviationPopover(abbr);
  if (event.type === "pointerenter" || event.type === "focusin") showIfClosed(popover);
  else if (event.type === "pointerleave" || event.type === "focusout") hideIfOpen(popover);
}

function handleTabKeys(event) {
  const tab = event.target instanceof Element ? event.target.closest(".m3-option-group__tab, .lm-editor-tabs__tab") : null;
  if (!tab || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
  const group = tab.closest(".m3-option-group, .lm-editor-tabs");
  const selector = group?.classList.contains("lm-editor-tabs") ? ".lm-editor-tabs__tab" : ".m3-option-group__tab";
  const tabs = [...(group?.querySelectorAll(selector) ?? [])];
  if (!tabs.length) return;
  const index = tabs.indexOf(tab);
  const next = event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length]
    : event.key === "ArrowLeft" ? tabs[(index - 1 + tabs.length) % tabs.length]
      : event.key === "Home" ? tabs[0] : tabs[tabs.length - 1];
  event.preventDefault();
  next?.focus();
  if (next) activateTab(next);
}

function handleOutsidePointer(event) {
  if (event.target instanceof Node && event.target.closest(".m3-content-note__trigger, .m3-content-note__popover, .m3-abbreviation, .m3-abbreviation__popover")) return;
  closePopovers();
}

function handleEscape(event) {
  if (event.key === "Escape") closePopovers();
}

async function fetchGithubCard(card) {
  if (githubCards.has(card)) return;
  githubCards.add(card);
  const repo = card.getAttribute("data-github-repo") ?? "";
  try {
    const response = await fetch(`https://api.github.com/repos/${encodeURI(repo)}`, { headers: { Accept: "application/vnd.github+json" } });
    if (!card.isConnected) return;
    if (!response.ok) throw new Error(`GitHub API ${response.status}`);
    const data = await response.json();
    card.classList.remove("fetch-waiting");
    card.querySelector(".gc-avatar")?.classList.remove("fetch-waiting");
    const avatar = card.querySelector(".gc-avatar");
    if (avatar && data.owner?.avatar_url) avatar.style.backgroundImage = `url("${String(data.owner.avatar_url).replaceAll('"', "%22")}")`;
    if (card.querySelector(".gc-description")) card.querySelector(".gc-description").textContent = data.description || "No description provided.";
    if (card.querySelector(".gc-language")) card.querySelector(".gc-language").textContent = data.language ?? "";
    if (card.querySelector(".gc-stars")) card.querySelector(".gc-stars").textContent = data.stargazers_count ?? 0;
    if (card.querySelector(".gc-forks")) card.querySelector(".gc-forks").textContent = data.forks_count ?? 0;
    if (card.querySelector(".gc-license")) card.querySelector(".gc-license").textContent = data.license?.spdx_id && data.license.spdx_id !== "NOASSERTION" ? data.license.spdx_id : "";
  } catch {
    githubCards.delete(card);
    if (!card.isConnected) return;
    card.classList.remove("fetch-waiting");
    card.classList.add("fetch-error");
    const description = card.querySelector(".gc-description");
    if (description) description.textContent = "Failed to load repository information.";
  }
}

function enhanceMermaid(root, theme) {
  for (const [owner, state] of [...ownersMap]) if (!owner.isConnected) state.destroy();
  for (const diagram of root.querySelectorAll("[data-mermaid-source]")) {
    const owner = diagram.closest(".shirone-mermaid") ?? diagram;
    if (diagram.querySelector("svg")) {
      applyMermaidThemeAttributes(owner, theme);
      attachMermaidControls(owner);
      continue;
    }
    if (ownersMap.has(owner) || pendingMermaid.has(diagram)) continue;
    pendingMermaid.add(diagram);
    const source = diagram.getAttribute("data-mermaid-source") ?? "";
    const key = `${theme.fingerprint}\0${source}`;
    const id = `editor-mermaid-${diagram.id || "widget"}-${Date.now()}`.replace(/[^A-Za-z0-9_-]/g, "-");
    void (async () => {
      try {
        let svg = svgCache.get(key);
        if (!svg) {
          svg = (await renderMermaidSvg(id, source, theme.variables)).svg;
          if (svgCache.size >= CACHE_LIMIT) svgCache.delete(svgCache.keys().next().value);
          svgCache.set(key, svg);
        }
        if (!diagram.isConnected) return;
        diagram.innerHTML = svgWithId(svg, id);
        owner.dataset.mermaidState = "ready";
        applyMermaidThemeAttributes(owner, theme);
        attachMermaidControls(owner);
      } catch (error) {
        if (!diagram.isConnected) return;
        owner.dataset.mermaidState = "error";
        diagram.dataset.mermaidError = "true";
        console.warn("[LoomMark] Mermaid diagram render failed", error);
      } finally {
        pendingMermaid.delete(diagram);
      }
    })();
  }
}

export function enhanceShironeWidgets(root, source) {
  if (typeof document === "undefined") return;
  const scope = root instanceof Element ? root : document.documentElement;
  // Core paints chapter rails on editable code lines, while its toolbar is a
  // separate sibling. Carry that line's backdrop through the toolbar so the
  // rails do not stop above an active code block.
  for (const toolbar of scope.querySelectorAll(".cm-loommark-code-toolbar")) {
    const line = toolbar.nextElementSibling;
    if (!line?.classList.contains("cm-loommark-card-contained-code")) {
      toolbar.removeAttribute("data-loommark-card-rails");
      continue;
    }
    const sourceStyle = getComputedStyle(line);
    const properties = [
      "--loommark-card-code-gutter-left", "--loommark-card-code-gutter-right",
      "--loommark-card-code-backdrop-image", "--loommark-card-code-backdrop-position",
      "--loommark-card-code-backdrop-size", "--loommark-heading-card-color",
    ];
    for (const name of properties) toolbar.style.setProperty(name, sourceStyle.getPropertyValue(name));
    toolbar.dataset.loommarkCardRails = "true";
  }
  const ownScope = scope.matches?.(".shirone-theme-scope") ? scope : scope.querySelector?.(".shirone-theme-scope");
  const theme = mermaidThemeRoles(ownScope ?? source ?? scope);
  if (currentThemeFingerprint !== theme.fingerprint) {
    svgCache.clear();
    currentThemeFingerprint = theme.fingerprint;
    for (const [owner, state] of [...ownersMap]) {
      state.destroy();
      const viewport = owner.querySelector(".shirone-mermaid-diagram");
      if (viewport) viewport.replaceChildren();
    }
  }
  enhanceMermaid(scope, theme);
  for (const card of scope.querySelectorAll("a.card-github.fetch-waiting[data-github-repo]")) void fetchGithubCard(card);
}

export function installShironeInteractions(root, source) {
  if (typeof document === "undefined") return;
  const scope = root ?? document;
  if (interactionsInstalled) return;
  interactionsInstalled = true;
  presentationRoot = document.body;
  themeSource = document.getElementById("loommark-root") ?? presentationRoot;
  if (source) themeSource = source;
  interactionAbort = new AbortController();
  scope.addEventListener("click", handleInteraction, { signal: interactionAbort.signal });
  scope.addEventListener("pointerenter", handleAbbreviationHover, { capture: true, signal: interactionAbort.signal });
  scope.addEventListener("pointerleave", handleAbbreviationHover, { capture: true, signal: interactionAbort.signal });
  scope.addEventListener("focusin", handleAbbreviationHover, { capture: true, signal: interactionAbort.signal });
  scope.addEventListener("focusout", handleAbbreviationHover, { capture: true, signal: interactionAbort.signal });
  scope.addEventListener("keydown", handleTabKeys, { signal: interactionAbort.signal });
  document.addEventListener("pointerdown", handleOutsidePointer, { capture: true, signal: interactionAbort.signal });
  document.addEventListener("keydown", handleEscape, { signal: interactionAbort.signal });
  let refreshing = false;
  const refreshWidgets = () => {
    if (refreshing) return;
    refreshing = true;
    window.requestAnimationFrame(() => {
      refreshing = false;
      if (presentationRoot?.isConnected) enhanceShironeWidgets(presentationRoot, themeSource);
    });
  };
  const scheduleRefresh = () => {
    if (refreshTimer) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(refreshWidgets, 50);
  };
  observer = new MutationObserver(scheduleRefresh);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-ec-theme", "data-loommark-presentation-theme"],
  });
  enhanceShironeWidgets(presentationRoot, themeSource);
}
