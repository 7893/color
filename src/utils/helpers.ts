export const LIGHT_TEXT_HEX = '#FFFFFF' as const;
export const DARK_TEXT_HEX = '#111113' as const;

export type TextColorClass = 'text-light' | 'text-dark';
export type RgbTuple = readonly [number, number, number];

export function parseHexRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;

  return [
    Number.parseInt(expanded.slice(0, 2), 16),
    Number.parseInt(expanded.slice(2, 4), 16),
    Number.parseInt(expanded.slice(4, 6), 16),
  ];
}

function linearizeChannel(channel8Bit: number): number {
  const srgb = channel8Bit / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getTextColorClass(hex: string): TextColorClass {
  const lightContrast = getContrastRatio(hex, LIGHT_TEXT_HEX);
  const darkContrast = getContrastRatio(hex, DARK_TEXT_HEX);
  return darkContrast > lightContrast ? 'text-dark' : 'text-light';
}

export function pickRandomColors<T>(list: readonly T[], count: number): T[] {
  const pool = [...list];
  const limit = Math.min(count, pool.length);

  for (let i = pool.length - 1; i > 0; i--) {
    const swapIndex = Math.floor(Math.random() * (i + 1));
    const current = pool[i];
    const target = pool[swapIndex];
    if (current !== undefined && target !== undefined) {
      pool[i] = target;
      pool[swapIndex] = current;
    }
  }

  return pool.slice(0, limit);
}
