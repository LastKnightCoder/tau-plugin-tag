import type { PluginStorage } from "@tau/plugins";
import { DEFAULT_SHAPE, DEFAULT_TINT, isTagShape, isTagTint, type TagShape, type TagTint } from "./model";

export type Style = { shape: TagShape; tint: TagTint };

export async function readStyle(storage: PluginStorage): Promise<Style> {
  const value = await storage.get("style");
  const saved = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    shape: isTagShape(saved.shape) ? saved.shape : DEFAULT_SHAPE,
    tint: isTagTint(saved.tint) ? saved.tint : DEFAULT_TINT,
  };
}

/** 同一画布快速连续修改时按顺序合并，只写本次选择的字段。 */
export function createStyleWriter(storage: PluginStorage) {
  let pending: Promise<void> = Promise.resolve();
  return (patch: Partial<Style>) => {
    const task = pending
      .catch(() => undefined)
      .then(async () => {
        await storage.set("style", { ...(await readStyle(storage)), ...patch });
      });
    pending = task;
    return task;
  };
}
