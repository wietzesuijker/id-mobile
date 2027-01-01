/** A colour as linear light, each part 0 to 1. */
type Linear = [number, number, number];

const lighten = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const darken = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export const parse = (hex: string) => [1, 3, 5].map((i) => lighten(parseInt(hex.slice(i, i + 2), 16) / 255)) as Linear;
const print = (c: Linear) =>
  `#${c.map((v) => Math.round(255 * darken(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, '0')).join('')}`;

const luminance = ([r, g, b]: Linear) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Mixed the way the eye sees steps, not in linear light. */
const mix = (a: string, b: string, share: number) =>
  print(parse(a).map((v, i) => lighten(darken(v) * (1 - share) + darken(parse(b)[i]!) * share)) as Linear);

/** WCAG contrast of two colours, 1 to 21. */
export const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(parse(a)), luminance(parse(b))].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
};

export type Palette = ReturnType<typeof palette>;

const READS = 7;
const VIVID = 1.3;

/**
 * Every colour of a screen, from the one colour it stands on. The ground keeps the hue and gives up brightness
 * until its ink reads, so a photo of a beach and one of a beetle both carry text.
 */
export function palette(colour: string, night: boolean) {
  const raw = parse(colour);
  const grey = luminance(raw);
  const hue = raw.map((v) => Math.max(0.0005, grey + (v - grey) * VIVID)) as Linear;
  const dark = night || grey < 0.2;
  const ink = dark ? mix('#ffffff', colour, 0.06) : mix('#120c10', colour, 0.06);
  const light = luminance(parse(ink)) + 0.05;
  const goal = dark ? Math.min(night ? 0.035 : 1, light / READS - 0.05) : READS * light - 0.05;
  const scale = dark ? Math.min(1, goal / luminance(hue)) : 1;
  const full = print(hue.map((v) => v * scale) as Linear);
  let page = full;
  for (let share = 0.04; !dark && luminance(parse(page)) < goal; share += 0.04) page = mix(full, '#ffffff', share);
  return {
    dark, page, ink,
    quiet: mix(ink, page, 0.17),
    line: mix(page, ink, 0.2),
    /** Cells to press, and the same cell while pressed. */
    tint: mix(page, ink, 0.1),
    press: mix(page, ink, 0.17),
    card: dark ? mix(page, '#000000', 0.25) : mix(page, '#ffffff', 0.45),
    accent: ink,
    onAccent: page,
  };
}

const toLab = ([r, g, b]: Linear) => {
  const [l, m, s] = [
    0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
    0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
    0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
  ].map(Math.cbrt) as Linear;
  return [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s] as const;
};
const fromLab = (light: number, a: number, b: number) => {
  const [l, m, s] = [
    light + 0.3963377774 * a + 0.2158037573 * b,
    light - 0.1055613458 * a - 0.0638541728 * b,
    light - 0.0894841775 * a - 1.291485548 * b,
  ].map((v) => v ** 3) as Linear;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ] as Linear;
};

/**
 * A deep, full colour in the hue of a photo. The mean of a photo is a mud of everything in it, and its hue is the
 * only part worth standing on. A photo without a hue, such as one in snow, keeps little of it.
 */
export function rich(mean: string) {
  const [a, b] = toLab(parse(mean));
  const found = Math.hypot(a, b);
  const wanted = Math.min(0.1, found * 2.2);
  const by = found ? wanted / found : 0;
  return print(fromLab(0.37, a * by, b * by));
}
