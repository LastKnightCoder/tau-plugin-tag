import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ElementTextField,
  sketch as sketchTools,
  SketchPaths,
  useSketch,
  useWhiteboardAPI,
  type ResolvedSketch,
  type SchematicShape,
  type SketchPath,
  type TypedBoardElement,
  type WhiteboardAPI,
} from "@tau/plugins/whiteboard";
import { finishEditing, readTagSketch } from "./commands";
import { t } from "./i18n";
import {
  fontSizeOf,
  holeOf,
  insetsOf,
  outlineOf,
  outlineToD,
  SKETCH_WOBBLE,
  tintColors,
  type TagData,
  type TagShape,
} from "./model";

export type TagElement = TypedBoardElement<TagData>;

// 本画布刚创建的标签：挂载后直接进入输入。按画布的 API 分开，不跨画布共享
const pendingEdits = new WeakMap<WhiteboardAPI, Set<string>>();
export function markPendingEdit(api: WhiteboardAPI, id: string) {
  const ids = pendingEdits.get(api) ?? new Set<string>();
  ids.add(id);
  pendingEdits.set(api, ids);
}
const takePendingEdit = (api: WhiteboardAPI, id: string) =>
  pendingEdits.get(api)?.delete(id) ?? false;

function sketchPaths(
  shape: TagShape,
  width: number,
  height: number,
  colors: { ink: string; soft: string },
  sketch: ResolvedSketch,
): SketchPath[] {
  const { createRandom, resample, wobble, loopStroke, inkOutline, inkSize, polylineToD } =
    sketchTools;
  const random = createRandom(sketch.seed);
  const amplitude = SKETCH_WOBBLE[sketch.level];
  const outline = outlineOf(shape, width, height);
  const ring = resample([...outline, outline[0]], 2.5);
  const wash: SketchPath = {
    role: "wash",
    d: polylineToD(wobble(ring, amplitude * 0.6, random), true),
    color: shape === "tape" ? colors.ink : colors.soft,
    ...(shape === "tape" ? { opacity: 0.22 } : {}),
  };
  if (shape === "tape") return [wash];
  return [
    wash,
    {
      role: "ink",
      d: inkOutline(loopStroke(outline, amplitude, random), inkSize(1.4), random),
      color: colors.ink,
    },
  ];
}

export function Tag({ element }: { element: TagElement }) {
  const api = useWhiteboardAPI();
  const sketch = useSketch({ ...element, sketch: readTagSketch(element) });
  const [editing, setEditing] = useState(() => takePendingEdit(api, element.id) && !api.readonly);
  const textRef = useRef<SVGTextElement>(null);
  const fitPending = useRef(false);
  const { x, y, width, height } = element;
  const { text, shape, tint } = element.data;
  const colors = tintColors(tint);
  const fontSize = fontSizeOf(height);
  const { left, right } = insetsOf(shape, height);
  const textX = left + (width - left - right) / 2;
  const paths = useMemo(
    () => (sketch.enabled ? sketchPaths(shape, width, height, colors, sketch) : null),
    // colors 由 tint 决定
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shape, width, height, tint, sketch.enabled, sketch.level, sketch.seed],
  );

  // 结束编辑后文字已换成新内容，量一次宽度再收紧外框
  useLayoutEffect(() => {
    if (editing || !fitPending.current) return;
    fitPending.current = false;
    const measured = textRef.current?.getComputedTextLength();
    finishEditing(api, element.id, measured === undefined ? null : measured);
  }, [api, editing, element.id]);

  const hole = holeOf(height);
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-tau-tag={element.id}
      onDoubleClick={(event) => {
        if (api.readonly) return;
        event.stopPropagation();
        setEditing(true);
      }}
    >
      {paths ? (
        <SketchPaths paths={paths} />
      ) : shape === "tape" ? (
        <path d={outlineToD(outlineOf(shape, width, height))} fill={colors.ink} fillOpacity={0.22} />
      ) : (
        <path
          d={outlineToD(outlineOf(shape, width, height))}
          fill={colors.soft}
          stroke={colors.ink}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      )}
      {shape === "hang" && (
        <>
          <circle cx={hole.cx} cy={hole.cy} r={hole.r} fill="var(--tau-bg-page)" stroke={colors.ink} strokeWidth={1.3} />
          <path
            d={`M${hole.cx} ${hole.cy} C${hole.cx - height * 0.5} ${hole.cy - height * 0.15} ${hole.cx - height * 0.8} ${hole.cy - height * 0.6} ${hole.cx - height * 1.2} ${hole.cy - height * 0.8}`}
            fill="none"
            stroke="var(--tau-ink-3)"
            strokeWidth={1.2}
            strokeLinecap="round"
          />
        </>
      )}
      <text
        ref={textRef}
        x={textX}
        y={height / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fill={colors.ink}
        fontSize={fontSize}
        fontWeight={600}
        className={sketchTools.handTextClass(sketch)}
        visibility={editing ? "hidden" : undefined}
        style={{ userSelect: "none" }}
      >
        {text}
      </text>
      {editing && (
        // 输入框比标签宽，字多时向两侧长出；结束编辑后外框按实测宽度收紧
        <foreignObject x={textX - 600} y={0} width={1200} height={height} style={{ overflow: "visible", pointerEvents: "none" }}>
          <div className="tau-tag-editor">
            <ElementTextField
              elementId={element.id}
              field="text"
              autoFocus
              aria-label={t("inspector.edit")}
              className={sketchTools.handTextClass(sketch)}
              style={{ color: colors.ink, fontSize, fontWeight: 600 }}
              onDone={() => {
                fitPending.current = true;
                setEditing(false);
              }}
            />
          </div>
        </foreignObject>
      )}
    </g>
  );
}

/** 列表与导出弹窗里的简略预览：只画轮廓，不画倾斜与文字 */
export function schematic(element: TagElement): SchematicShape[] {
  const { width, height } = element;
  if (!(width > 0 && height > 0)) return [];
  const { ink, soft } = tintColors(element.data.tint);
  const shape = element.data.shape;
  const points = outlineOf(shape, width, height).map(
    ([px, py]) => `${(px / width).toFixed(4)} ${(py / height).toFixed(4)}`,
  );
  return [
    {
      kind: "path",
      d: `M${points.join(" L")} Z`,
      fill: shape === "tape" ? ink : soft,
      fillOpacity: shape === "tape" ? 0.22 : undefined,
      stroke: shape === "tape" ? undefined : ink,
      strokeWidth: 1,
      box: { x: element.x, y: element.y, w: width, h: height },
    },
  ];
}
