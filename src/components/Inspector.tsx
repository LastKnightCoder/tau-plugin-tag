import { useEffect, useRef, useState } from "react";
import { useI18n } from "@tau/plugins";
import { AttrPopover, OptionGrid, SketchPopover } from "@tau/plugins/whiteboard";
import { Tag as TagIcon } from "lucide-react";
import { readTagSketch, type TagCommands } from "../commands";
import type { TagElement } from "../element";
import { messages } from "../i18n";
import { outlineOf, outlineToD, TAG_SHAPES, TAG_TINTS, tintColors, type TagShape, type TagTint } from "../model";
import type { Style } from "../preferences";

function ShapeGlyph({ shape }: { shape: TagShape }) {
  return (
    <svg viewBox="-1 -1 44 20" width={44} height={20} aria-hidden>
      <path
        d={outlineToD(outlineOf(shape, 42, 18))}
        fill={shape === "tape" ? "currentColor" : "none"}
        fillOpacity={shape === "tape" ? 0.25 : undefined}
        stroke={shape === "tape" ? "none" : "currentColor"}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Inspector({
  element,
  commands,
  remember,
}: {
  element: TagElement;
  commands: TagCommands;
  remember: (style: Partial<Style>) => Promise<void>;
}) {
  const { t } = useI18n(messages);
  const [error, setError] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { shape, tint } = element.data;
  const save = (style: Partial<Style>) => {
    if (!commands.data(element.id, style)) return;
    void remember(style).then(
      () => mounted.current && setError(""),
      (reason) =>
        mounted.current &&
        setError(
          t("inspector.rememberFailed", {
            message: reason instanceof Error ? reason.message : String(reason),
          }),
        ),
    );
  };
  const current = tintColors(tint);
  return (
    <>
      <AttrPopover label={t("inspector.shape")} icon={<TagIcon strokeWidth={1.75} />} width={252}>
        <OptionGrid<TagShape>
          cols={3}
          tall
          value={shape}
          onChange={(value) => save({ shape: value })}
          options={TAG_SHAPES.map((value) => ({
            value,
            label: t(`shape.${value}`),
            glyph: <ShapeGlyph shape={value} />,
          }))}
        />
      </AttrPopover>
      <AttrPopover
        label={t("inspector.tint")}
        swatch={{ fill: current.soft, stroke: current.ink }}
        width={252}
      >
        <OptionGrid<TagTint>
          cols={3}
          tall
          value={tint}
          onChange={(value) => save({ tint: value })}
          options={TAG_TINTS.map((value) => {
            const colors = tintColors(value);
            return {
              value,
              label: t(`tint.${value}`),
              glyph: (
                <span
                  className="tau-tag-swatch"
                  style={{ background: colors.soft, borderColor: colors.ink }}
                />
              ),
            };
          })}
        />
      </AttrPopover>
      <SketchPopover
        target={{ ...element, sketch: readTagSketch(element) }}
        onChange={(next) => commands.sketch(element.id, readTagSketch(element), next.sketch)}
      />
      {error && <span role="alert">{error}</span>}
    </>
  );
}
