// Highlight colours, as RGB triplets so the same colour works as a wash and as an edge.
export const HL_COLORS = {
  yellow: "255 214 64",
  orange: "255 158 44",
  red: "255 94 50",
  pink: "245 92 181",
  green: "110 220 140",
  blue: "120 190 235",
} as const;

export type HlColor = keyof typeof HL_COLORS;
export const HL_ORDER = Object.keys(HL_COLORS) as HlColor[];

export const hlWash = (c?: string) => `rgb(${HL_COLORS[(c as HlColor) ?? "yellow"] ?? HL_COLORS.yellow} / var(--hl-a))`;
export const hlEdge = (c?: string) => `rgb(${HL_COLORS[(c as HlColor) ?? "yellow"] ?? HL_COLORS.yellow})`;
