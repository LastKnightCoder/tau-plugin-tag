import type { ElementSketch, WhiteboardAPI, WhiteboardData } from "@tau/plugins/whiteboard";
import { elementType } from "./constants";
import { widthFor, type TagData } from "./model";

const sketchFields = { mode: "sketchMode", level: "sketchLevel", seed: "sketchSeed" } as const;

/** 手绘覆盖存在 style 的三个字段里，只写用户实际改动的项 */
export function readTagSketch(element: {
  id: string;
  style?: Readonly<Record<string, unknown>>;
}): ElementSketch {
  const style = element.style ?? {};
  return {
    ...(style.sketchMode === "normal" || style.sketchMode === "sketch"
      ? { mode: style.sketchMode }
      : {}),
    ...(["neat", "natural", "loose"].includes(String(style.sketchLevel))
      ? { level: style.sketchLevel as ElementSketch["level"] }
      : {}),
    ...(typeof style.sketchSeed === "number" && Number.isSafeInteger(style.sketchSeed)
      ? { seed: style.sketchSeed }
      : {}),
  };
}

export function createTagCommands(api: WhiteboardAPI) {
  return {
    data(id: string, patch: Partial<Pick<TagData, "shape" | "tint">>) {
      return api.updateElementData(id, patch);
    },
    sketch(id: string, before: ElementSketch, after: ElementSketch = {}) {
      const patch: Record<string, WhiteboardData[string]> = {};
      for (const key of Object.keys(sketchFields) as (keyof ElementSketch)[]) {
        if (before[key] !== after[key]) patch[sketchFields[key]] = after[key] ?? null;
      }
      return Object.keys(patch).length > 0 && api.updateElement(id, { style: patch });
    },
  };
}

export type TagCommands = ReturnType<typeof createTagCommands>;

/**
 * 结束编辑：文字清空就删掉这张标签；否则按实测文字宽度收紧外框，绕中心收放，倾斜后位置不跳。
 * 只在本机结束编辑时调用，不在渲染时自动改几何，避免各端字体差异互相改写。
 */
export function finishEditing(api: WhiteboardAPI, id: string, textWidth: number | null) {
  const element = api.getElement(id);
  if (!element || element.type !== elementType || api.readonly) return;
  const text = typeof element.data.text === "string" ? element.data.text : "";
  if (!text.trim()) {
    api.submit([{ type: "remove_nodes", ids: [id] }]);
    return;
  }
  if (textWidth === null) return;
  const geometry = element.geometry;
  const width = widthFor(element.data.shape as TagData["shape"], geometry.height, textWidth);
  if (Math.abs(width - geometry.width) < 0.5) return;
  api.updateElement(id, {
    geometry: { ...geometry, x: geometry.x + (geometry.width - width) / 2, width },
  });
}
