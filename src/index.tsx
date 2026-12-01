import { definePlugin } from "@tau/plugins";
import "./styles.css";
import { defineElement, defineWhiteboardExtension, IPluginStorage } from "@tau/plugins/whiteboard";
import { Tag as TagIcon } from "lucide-react";
import { elementType, toolId } from "./constants";
import { createTagCommands } from "./commands";
import { markPendingEdit, schematic, Tag, type TagElement } from "./element";
import { captureTranslator, messages, t } from "./i18n";
import {
  estimateWidth,
  isTagShape,
  isTagTint,
  MAX_TILT,
  randomTilt,
  TAG_HEIGHT,
  type TagData,
} from "./model";
import { createStyleWriter, readStyle } from "./preferences";
import { Inspector } from "./components/Inspector";

declare const __PLUGIN_META__: { id: string; name: string; version: string };

export const extension = defineWhiteboardExtension({
  id: __PLUGIN_META__.id,
  get name() {
    return t("extension.name");
  },
  elements: [
    defineElement<TagData>({
      type: elementType,
      dataVersion: 1,
      collaboration: { textFields: ["text"] },
      resources: [],
      render: Tag,
      schema: {
        "~standard": {
          version: 1,
          vendor: __PLUGIN_META__.id,
          validate(value: unknown) {
            if (
              value &&
              typeof value === "object" &&
              "text" in value &&
              typeof value.text === "string" &&
              "shape" in value &&
              isTagShape(value.shape) &&
              "tint" in value &&
              isTagTint(value.tint)
            )
              return { value: { ...value, text: value.text, shape: value.shape, tint: value.tint } };
            return { issues: [{ message: "标签的文字、形状或配色字段无效" }] };
          },
        },
      },
      presentation: {
        get label() {
          return t("tool.tag");
        },
        icon: TagIcon,
        getName: (element) => element.data.text,
      },
      interaction: {
        resize: { handles: "corners", preserveAspectRatio: true },
        tilt: { max: MAX_TILT },
      },
      sketch: true,
      schematic,
      create: {
        gesture: "click",
        defaultSize: [96, TAG_HEIGHT],
        after: "select",
        hint: () => [t("hint.place")],
        async build({ rect, api }) {
          const style = await readStyle(api.getService(IPluginStorage));
          const text = t("default.text");
          const width = estimateWidth(style.shape, TAG_HEIGHT, text);
          const id = crypto.randomUUID();
          markPendingEdit(api, id);
          return {
            id,
            type: elementType,
            x: rect.x + rect.width / 2 - width / 2,
            y: rect.y + rect.height / 2 - TAG_HEIGHT / 2,
            width,
            height: TAG_HEIGHT,
            rotation: randomTilt(),
            data: { text, ...style },
          };
        },
      },
    }),
  ],
  create: (api) => {
    const remember = createStyleWriter(api.getService(IPluginStorage));
    const commands = createTagCommands(api);
    return {
      tools: [
        {
          id: toolId,
          element: elementType,
          get label() {
            return t("tool.tag");
          },
          icon: TagIcon,
          order: 16,
          group: "drawing",
        },
      ],
      inspectors: {
        [elementType]: ({ element }: { element: TagElement }) => (
          <Inspector element={element} commands={commands} remember={remember} />
        ),
      },
    };
  },
});

export default definePlugin({
  ...__PLUGIN_META__,
  i18n: messages,
  create: () => ({
    activate(context) {
      captureTranslator(context.i18n.t);
    },
  }),
  whiteboardExtensions: [extension],
});
