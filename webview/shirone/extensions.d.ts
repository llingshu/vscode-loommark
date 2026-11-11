import type { HtmlNodeBehavior, SyntaxRegistry } from '@llingshu/loommark-core';

export type ShironeTheme = 'light' | 'dark';

export function registerShironeExtensions(registry: SyntaxRegistry): SyntaxRegistry;
export function createShironeBehaviors(): Record<string, HtmlNodeBehavior>;
export function getExpressiveCodeCachedHtml(
  code: string,
  language: string,
  meta: string,
  theme?: ShironeTheme,
): string | undefined;
export function ensureExpressiveCodeCachedHtml(
  code: string,
  language: string,
  meta: string,
  theme?: ShironeTheme,
): Promise<string | undefined>;
export function renderExpressiveCodeHost(host: HTMLElement): Promise<unknown>;
export function restoreExpressiveCodeFromCache(host: HTMLElement): boolean;
export function ensureExpressiveCodeStyles(root?: ParentNode): Promise<void>;
export function installExpressiveCodeInteractions(root?: ParentNode): void;
export function refreshExpressiveCodeInteractions(): void;
export function promoteLongTextMarkerLabels(root: ParentNode): void;
