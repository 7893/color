export interface PaletteConfig {
  readonly DESKTOP_COUNT: number;
  readonly TABLET_COUNT: number;
  readonly MOBILE_COUNT: number;
  readonly COVERAGE_RATIO: number;
  readonly MIN_SIZE: number;
  readonly MAX_SIZE: number;
  readonly FONT_SIZE_RATIO: number;
  readonly MIN_FONT_SIZE: number;
}

export const CONFIG: PaletteConfig = {
  DESKTOP_COUNT: 25,
  TABLET_COUNT: 16,
  MOBILE_COUNT: 12,
  COVERAGE_RATIO: 0.35,
  MIN_SIZE: 90,
  MAX_SIZE: 220,
  FONT_SIZE_RATIO: 0.1,
  MIN_FONT_SIZE: 10,
};
