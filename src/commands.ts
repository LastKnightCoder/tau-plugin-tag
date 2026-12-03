import type { ElementSketch, WhiteboardAPI, WhiteboardData } from "@tau/plugins/whiteboard";
import { elementType } from "./constants";
import { insetsOf, widthFor, type TagData } from "./model";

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
      if (patch.shape) {
        const element = api.getElement(id);
        if (element && element.type === elementType && element.data.shape !== patch.shape) {
          const prev = insetsOf(element.data.shape as TagData["shape"], element.geometry.height);
          const textWidth = Math.max(0, element.geometry.width - prev.left - prev.right);
          const width = widthFor(patch.shape, element.geometry.height, textWidth);
          if (Math.abs(width - element.geometry.width) >= 0.5) {
            const geometry = {
              ...element.geometry,
              x: element.geometry.x + (element.geometry.width - width) / 2,
              width,
            };
            api.submit([
              { type: "set_data", id, patch },
              { type: "set_node", id, patch: { geometry } },
            ]);
            return true;
          }
        }
      }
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
 * 按实测文字宽度绕中心收放外框，倾斜后位置不跳。
 * 传入 historyGroup 时与文本字段同组，撤销时文字与外框一起回退。
 */
export function resizeTagWidth(
  api: WhiteboardAPI,
  id: string,
  textWidth: number,
  historyGroup?: string,
) {
  const element = api.getElement(id);
  if (!element || element.type !== elementType || api.readonly || !api.captureSubmission(id)()) {
    return;
  }
  const geometry = element.geometry;
  const width = widthFor(element.data.shape as TagData["shape"], geometry.height, textWidth);
  if (Math.abs(width - geometry.width) < 0.5) return;
  const next = { ...geometry, x: geometry.x + (geometry.width - width) / 2, width };
  if (historyGroup !== undefined) {
    api.submit([{ type: "set_node", id, patch: { geometry: next } }], { historyGroup });
  } else {
    api.updateElement(id, { geometry: next });
  }
}

/**
 * 结束编辑：文字清空就删掉这张标签；否则按实测文字宽度收紧外框。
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
  resizeTagWidth(api, id, textWidth);
}
