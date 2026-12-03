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
import { finishEditing, readTagSketch, resizeTagWidth } from "./commands";
import { t } from "./i18n";
import {
  fontSizeOf,
  holeOf,
  insetsOf,
  outlineOf,
  outlineToD,
  SKETCH_WOBBLE,
  tintColors,
  widthFor,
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
  // 组合输入期间文字尚未提交到文档，先用草稿量宽展开轮廓，提交后再同步写回几何
  const [draft, setDraft] = useState<string | null>(null);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const [measureTick, setMeasureTick] = useState(0);
  const textRef = useRef<SVGTextElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const composeStartTextRef = useRef(element.data.text);
  const dirtyTextRef = useRef<string | null>(null);
  const fitPending = useRef(false);
  const { x, y, width, height } = element;
  const { text, shape, tint } = element.data;
  const colors = tintColors(tint);
  const fontSize = fontSizeOf(height);
  const { left, right } = insetsOf(shape, height);
  const displayText = editing && draft !== null ? draft : text;
  const renderWidth = editing && liveWidth !== null ? liveWidth : width;
  const renderX = x + (width - renderWidth) / 2;
  const innerWidth = Math.max(0, renderWidth - left - right);
  const textX = left + innerWidth / 2;
  const inputWidth = innerWidth + Math.min(left, right);
  const paths = useMemo(
    () => (sketch.enabled ? sketchPaths(shape, renderWidth, height, colors, sketch) : null),
    // colors 由 tint 决定
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shape, renderWidth, height, tint, sketch.enabled, sketch.level, sketch.seed],
  );

  // 编辑期间实时跟随文字宽度撑开与收缩容器
  useLayoutEffect(() => {
    if (!editing) return;
    const textEl = textRef.current;
    if (!textEl) return;
    const measured = textEl.getComputedTextLength();
    const targetWidth = widthFor(shape, height, measured);

    if (composingRef.current || draft !== null) {
      setLiveWidth((prev) =>
        prev !== null && Math.abs(prev - targetWidth) < 0.5 ? prev : targetWidth,
      );
    } else {
      setLiveWidth((prev) => (prev === null ? prev : null));
      if (dirtyTextRef.current === text) {
        dirtyTextRef.current = null;
        resizeTagWidth(api, element.id, measured, `field:${element.id}:text`);
      }
    }

    const inputEl = editorRef.current?.querySelector("input");
    if (inputEl && inputEl.scrollWidth <= inputEl.clientWidth && inputEl.scrollLeft !== 0) {
      inputEl.scrollLeft = 0;
    }
  }, [api, draft, editing, element.id, height, measureTick, shape, sketch.enabled, text, width]);

  // 结束编辑后文字已换成新内容，量一次宽度再收紧外框
  useLayoutEffect(() => {
    if (editing || !fitPending.current) return;
    fitPending.current = false;
    const measured = textRef.current?.getComputedTextLength();
    finishEditing(api, element.id, measured === undefined ? null : measured);
  }, [api, editing, element.id]);

  const commitInput = (value: string, shouldResize: boolean) => {
    const committed = api.getElement(element.id)?.data.text;
    if (committed === value) {
      setDraft(null);
      if (shouldResize) dirtyTextRef.current = value;
      setMeasureTick((tick) => tick + 1);
    } else {
      setDraft(value);
    }
  };

  const hole = holeOf(height);
  return (
    <g
      transform={`translate(${renderX} ${y})`}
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
        <path
          d={outlineToD(outlineOf(shape, renderWidth, height))}
          fill={colors.ink}
          fillOpacity={0.22}
        />
      ) : (
        <path
          d={outlineToD(outlineOf(shape, renderWidth, height))}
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
        style={{ userSelect: "none", whiteSpace: "pre" }}
      >
        {displayText}
      </text>
      {editing && (
        <foreignObject
          x={textX - inputWidth / 2}
          y={0}
          width={inputWidth}
          height={height}
          style={{ overflow: "visible", pointerEvents: "none" }}
        >
          <div
            ref={editorRef}
            className="tau-tag-editor"
            onCompositionStart={() => {
              composingRef.current = true;
              composeStartTextRef.current = text;
            }}
            onCompositionEnd={(event) => {
              composingRef.current = false;
              if (!(event.target instanceof HTMLInputElement)) return;
              const value = event.target.value;
              commitInput(value, value !== composeStartTextRef.current);
            }}
            onInput={(event) => {
              if (!(event.target instanceof HTMLInputElement)) return;
              const value = event.target.value;
              const composing =
                composingRef.current || (event.nativeEvent as InputEvent).isComposing === true;
              if (composing) {
                setDraft(value);
                return;
              }
              commitInput(value, true);
            }}
          >
            <ElementTextField
              elementId={element.id}
              field="text"
              autoFocus
              aria-label={t("inspector.edit")}
              className={sketchTools.handTextClass(sketch)}
              style={{ color: colors.ink, fontSize, fontWeight: 600 }}
              onDone={() => {
                composingRef.current = false;
                dirtyTextRef.current = null;
                setDraft(null);
                setLiveWidth(null);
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
