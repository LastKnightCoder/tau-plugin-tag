import type { SketchLevel, Vec } from "@tau/plugins/whiteboard";

export type TagShape = "pill" | "hang" | "tape";
export type TagTint = "ink" | "1" | "2" | "3" | "4" | "5";
export type TagData = { text: string; shape: TagShape; tint: TagTint };

export const TAG_SHAPES: readonly TagShape[] = ["pill", "hang", "tape"];
export const TAG_TINTS: readonly TagTint[] = ["ink", "1", "2", "3", "4", "5"];
export const DEFAULT_SHAPE: TagShape = "pill";
export const DEFAULT_TINT: TagTint = "2";
/** 新建标签的高度；字号与内边距都按高度等比，角点缩放时一起变大变小 */
export const TAG_HEIGHT = 36;
export const MAX_TILT = 12;

export const isTagShape = (value: unknown): value is TagShape =>
  TAG_SHAPES.includes(value as TagShape);
export const isTagTint = (value: unknown): value is TagTint =>
  TAG_TINTS.includes(value as TagTint);

/** 描边与文字用实色，底色用同一档的 soft；墨色是中性档，底取卡片面 */
export function tintColors(tint: TagTint): { ink: string; soft: string } {
  return tint === "ink"
    ? { ink: "var(--tau-ink-2)", soft: "var(--tau-bg-surface)" }
    : { ink: `var(--tau-tag-${tint})`, soft: `var(--tau-tag-${tint}-soft)` };
}

export const fontSizeOf = (height: number) => height * 0.42;

/** 文字左右留白：吊牌左侧多出尖角与穿孔的位置 */
export function insetsOf(shape: TagShape, height: number): { left: number; right: number } {
  return shape === "hang"
    ? { left: height * 0.95, right: height * 0.45 }
    : { left: height * 0.5, right: height * 0.5 };
}

export function widthFor(shape: TagShape, height: number, textWidth: number): number {
  const { left, right } = insetsOf(shape, height);
  return Math.max(height * 1.6, textWidth + left + right);
}

/** 新建时的初始宽度：还量不到文字，按每字约一个字号估算，结束编辑后再按实测收紧 */
export const estimateWidth = (shape: TagShape, height: number, text: string) =>
  widthFor(shape, height, [...text].length * fontSizeOf(height));

/** 「随手贴上」的初始角度：3°～6°，方向随机 */
export function randomTilt(random: () => number = Math.random): number {
  const magnitude = 3 + Math.floor(random() * 4);
  return random() < 0.5 ? -magnitude : magnitude;
}

function arc(cx: number, cy: number, r: number, from: number, to: number, steps = 10): Vec[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Vec;
  });
}

/** 标签轮廓（元素局部坐标，左上角为原点）；精确绘制、手绘描边和简略预览共用 */
export function outlineOf(shape: TagShape, width: number, height: number): Vec[] {
  const half = height / 2;
  if (shape === "pill") {
    const r = Math.min(half, width / 2);
    return [
      ...arc(width - r, half, r, -Math.PI / 2, Math.PI / 2),
      ...arc(r, half, r, Math.PI / 2, (Math.PI * 3) / 2),
    ];
  }
  if (shape === "hang") {
    const notch = height * 0.42,
      r = Math.min(6, height / 4);
    return [
      [notch, 0],
      ...arc(width - r, r, r, -Math.PI / 2, 0, 4),
      ...arc(width - r, height - r, r, 0, Math.PI / 2, 4),
      [notch, height],
      [0, half],
    ];
  }
  // 胶带：上下直边，左右两端撕口
  const steps = Math.max(3, Math.round(height / 8)),
    tooth = Math.min(5, height / 6);
  const right = Array.from({ length: steps }, (_, i): Vec => [
    width - (i % 2 ? 0 : tooth),
    (height * (i + 1)) / steps,
  ]);
  const left = Array.from({ length: steps }, (_, i): Vec => [
    i % 2 ? 0 : tooth,
    height - (height * (i + 1)) / steps,
  ]);
  return [[0, 0], [width, 0], ...right, [0, height], ...left];
}

/** 吊牌的穿孔圆心与半径 */
export const holeOf = (height: number) => ({ cx: height * 0.42 + 6, cy: height / 2, r: height * 0.11 });

export const outlineToD = (points: Vec[]) =>
  "M" + points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(" L") + " Z";

export const SKETCH_WOBBLE: Record<SketchLevel, number> = { neat: 0.6, natural: 1.1, loose: 1.8 };
