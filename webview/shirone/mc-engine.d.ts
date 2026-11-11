export type ShironeSchemeOptions = {
  hue?: number;
  dark?: boolean;
  style?: string;
  spec?: string;
};

export function applyShironeScheme(target: HTMLElement | null, options?: ShironeSchemeOptions): void;
export function readHue(element: HTMLElement): number;
