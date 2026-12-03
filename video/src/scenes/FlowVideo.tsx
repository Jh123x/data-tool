import React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { COLORS, FONT, MONO } from "./consts";
import type { FlowCaption, FlowConfig } from "./flowConfigs";

const WIN = { x: 80, y: 176, w: 1440, h: 612 };
const PAD = 22;
const CHROME_H = 34;
const CONTENT_W = WIN.w - PAD * 2;
const LEFT_W = Math.round(CONTENT_W * (1.04 / 2.04));
const RIGHT_START = WIN.x + PAD + LEFT_W;
const INNER_TOP = WIN.y + CHROME_H + PAD;

const SWITCH_FRAME = 150;
const CLICK_FRAME = 300;
const OUTRO_FRAME = 390;

const TAB_CENTERS: Record<string, number> = {
  json: 1308,
  csv: 1380,
  tsv: 1452,
};
const ACTION_CENTER = {
  x: RIGHT_START + PAD + 56,
  y: WIN.y + WIN.h - PAD - 21,
};

const COPY_GLYPH = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </svg>
);

const DOWNLOAD_GLYPH = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="M7 10l5 5 5-5" />
    <path d="M12 15V3" />
  </svg>
);

const CHECK_GLYPH = (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

const LOCK_GLYPH = (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="10" width="16" height="10" rx="2.5" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
);

const TABLE_GLYPH = (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 9h18M3 14.5h18M12 9v11" />
  </svg>
);

const Arrow = () => (
  <span style={{ margin: "0 10px", color: COLORS.coral, fontWeight: 500 }}>→</span>
);

const getPillTone = (value: string) => {
  if (/(paid|active|complete|pro)/i.test(value)) {
    return { background: "#e3f1eb", color: "#27705f" };
  }
  if (/(pending|team|review|progress)/i.test(value)) {
    return { background: "#fdf1df", color: "#a26a1c" };
  }
  if (/(overdue|blocked|failed)/i.test(value)) {
    return { background: "#fbe6da", color: "#b1502f" };
  }
  if (/(free|draft)/i.test(value)) {
    return { background: "#f1ece4", color: "#877a6b" };
  }
  return { background: "#ece8fb", color: "#6b58c7" };
};

const StepBadge = ({ children }: { children: React.ReactNode }) => (
  <span
    style={{
      display: "grid",
      placeItems: "center",
      width: 25,
      height: 25,
      borderRadius: 8,
      background: "#fbe9de",
      border: "1px solid #f4d6c4",
      color: "#b54f30",
      fontSize: 11,
      fontWeight: 800,
      flex: "0 0 25px",
    }}
  >
    {children}
  </span>
);

const PaneTitle = ({ children }: { children: React.ReactNode }) => (
  <span
    style={{
      fontSize: 17,
      fontWeight: 700,
      letterSpacing: "-0.3px",
      color: COLORS.ink,
    }}
  >
    {children}
  </span>
);

const FormatTab = ({
  active,
  label,
  target,
  frame,
}: {
  active: boolean;
  label: string;
  target?: boolean;
  frame: number;
}) => {
  const targetPulse =
    target && frame > 118 && frame < SWITCH_FRAME + 12
      ? 1 - Math.abs(frame - 140) / 30
      : 0;

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 60,
        height: 27,
        padding: "0 9px",
        borderRadius: 6,
        background: active ? COLORS.white : "transparent",
        color: active ? COLORS.coralDeep : COLORS.muted2,
        fontSize: 10.5,
        fontWeight: 800,
        letterSpacing: "0.04em",
        boxShadow: active ? "0 2px 5px rgba(100, 60, 30, 0.12)" : "none",
        outline: targetPulse > 0 ? `2px solid rgba(222,92,60,${targetPulse})` : "none",
        outlineOffset: 1,
      }}
    >
      {label}
    </span>
  );
};

const InputLine = ({
  line,
  index,
  format,
  frame,
}: {
  line: string;
  index: number;
  format: FlowConfig["inputFormat"];
  frame: number;
}) => {
  const reveal = interpolate(
    frame,
    [34 + index * 4, 48 + index * 4],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const tokens: React.ReactNode[] = [];
  if (format === "json") {
    const regex = /("(?:[^"\\]|\\.)*")|(\b\d+(?:\.\d+)?\b)|([{}[\],:])/g;
    let last = 0;
    let match: RegExpExecArray | null;
    let keyIndex = 0;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > last) {
        tokens.push(line.slice(last, match.index));
      }
      if (match[1]) {
        const isKey = /^\s*:/.test(line.slice(match.index + match[0].length));
        tokens.push(
          <span key={`s${keyIndex++}`} style={{ color: isKey ? COLORS.key : COLORS.string }}>
            {match[1]}
          </span>,
        );
      } else if (match[2]) {
        tokens.push(
          <span key={`n${keyIndex++}`} style={{ color: COLORS.number }}>
            {match[2]}
          </span>,
        );
      } else {
        tokens.push(
          <span key={`p${keyIndex++}`} style={{ color: COLORS.punct }}>
            {match[0]}
          </span>,
        );
      }
      last = match.index + match[0].length;
    }
    if (last < line.length) tokens.push(line.slice(last));
  } else {
    const separator = format === "csv" ? "," : "\t";
    const parts = line.split(separator);
    parts.forEach((part, partIndex) => {
      tokens.push(part);
      if (partIndex < parts.length - 1) {
        tokens.push(
          <span
            key={`sep-${partIndex}`}
            style={{
              color: COLORS.punct,
              padding: format === "tsv" ? "0 9px" : undefined,
            }}
          >
            {format === "tsv" ? "│" : separator}
          </span>,
        );
      }
    });
  }

  return (
    <div
      style={{
        display: "flex",
        opacity: reveal,
        transform: `translateY(${(1 - reveal) * 5}px)`,
        height: 24,
        lineHeight: "24px",
      }}
    >
      <span
        style={{
          width: 32,
          flex: "0 0 32px",
          paddingRight: 10,
          textAlign: "right",
          color: "#cbbca9",
          fontSize: 10,
          userSelect: "none",
        }}
      >
        {index + 1}
      </span>
      <span
        style={{
          whiteSpace: "pre",
          color: COLORS.code,
          fontSize: 12.5,
          overflow: "hidden",
        }}
      >
        {tokens}
      </span>
    </div>
  );
};

const JsonCodeLine = ({
  line,
  index,
  frame,
  startFrame,
}: {
  line: string;
  index: number;
  frame: number;
  startFrame: number;
}) => {
  const reveal = interpolate(
    frame,
    [startFrame + index * 2, startFrame + 8 + index * 2],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const tokens: React.ReactNode[] = [];
  const regex = /("(?:[^"\\]|\\.)*")|(\b\d+(?:\.\d+)?\b)|(\btrue\b|\bfalse\b|\bnull\b)|([{}[\],:])/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let tokenIndex = 0;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > last) tokens.push(line.slice(last, match.index));
    if (match[1]) {
      const isKey = /^\s*:/.test(line.slice(match.index + match[0].length));
      tokens.push(
        <span key={`s${tokenIndex++}`} style={{ color: isKey ? COLORS.key : COLORS.string }}>
          {match[1]}
        </span>,
      );
    } else if (match[2]) {
      tokens.push(
        <span key={`n${tokenIndex++}`} style={{ color: COLORS.number }}>
          {match[2]}
        </span>,
      );
    } else if (match[3]) {
      tokens.push(
        <span key={`b${tokenIndex++}`} style={{ color: COLORS.bool }}>
          {match[3]}
        </span>,
      );
    } else {
      tokens.push(
        <span key={`p${tokenIndex++}`} style={{ color: COLORS.punct }}>
          {match[0]}
        </span>,
      );
    }
    last = match.index + match[0].length;
  }
  if (last < line.length) tokens.push(line.slice(last));

  return (
    <div
      style={{
        display: "flex",
        height: 21,
        lineHeight: "21px",
        opacity: reveal,
        transform: `translateY(${(1 - reveal) * 4}px)`,
      }}
    >
      <span
        style={{
          width: 28,
          flex: "0 0 28px",
          paddingRight: 9,
          textAlign: "right",
          color: "#cbbca9",
          fontSize: 9,
        }}
      >
        {index + 1}
      </span>
      <span style={{ whiteSpace: "pre", fontSize: 11.5, color: COLORS.code }}>
        {tokens}
      </span>
    </div>
  );
};

const pagerButtonStyle: React.CSSProperties = {
  display: "grid",
  placeItems: "center",
  width: 18,
  height: 18,
  border: "1px solid #e8d8c7",
  borderRadius: 3,
  background: "#fff",
  color: "#7a6a5a",
  fontSize: 10,
  lineHeight: 1,
};

const ResultTable = ({ flow, frame }: { flow: FlowConfig; frame: number }) => {
  if (!flow.columns || !flow.rows) return null;
  const grid = flow.columns.map((column) => column.width).join(" ");

  return (
    <div
      style={{
        marginTop: 12,
        border: `1px solid ${COLORS.line}`,
        borderRadius: 12,
        overflow: "hidden",
        background: COLORS.white,
        height: 400,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: grid,
          height: 34,
          alignItems: "center",
          padding: "0 10px",
          background: "#fff8f1",
          borderBottom: `1px solid ${COLORS.lineSoft}`,
          color: "#aa9581",
          fontSize: 8.5,
          fontWeight: 800,
          letterSpacing: "0.09em",
        }}
      >
        {flow.columns.map((column) => (
          <span
            key={column.key}
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              textAlign: column.kind === "number" ? "right" : "left",
            }}
          >
            {column.label}
          </span>
        ))}
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {flow.rows.map((row, rowIndex) => {
          const enter = spring({
            frame: Math.max(0, frame - 168 - rowIndex * 5),
            fps: 30,
            config: { damping: 200, stiffness: 120 },
          });
          return (
            <div
              key={rowIndex}
              style={{
                display: "grid",
                gridTemplateColumns: grid,
                flex: 1,
                minHeight: 42,
                alignItems: "center",
                padding: "0 10px",
                borderBottom:
                  rowIndex === flow.rows!.length - 1 ? "none" : "1px solid #f7eee4",
                background: rowIndex % 2 === 0 ? "#fffdfa" : "#fffbf7",
                opacity: enter,
                transform: `translateY(${(1 - enter) * 8}px)`,
                fontSize: 11.5,
                color: COLORS.code,
              }}
            >
              {flow.columns!.map((column) => {
                const value = row[column.key];
                const text = String(value ?? "");
                const isPill = column.kind === "pill";
                const tone = isPill ? getPillTone(text) : null;
                return (
                  <span
                    key={column.key}
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      textAlign: column.kind === "number" ? "right" : "left",
                      fontWeight: column.kind === "name" ? 600 : 400,
                      color:
                        column.kind === "name"
                          ? COLORS.ink
                          : column.kind === "id"
                            ? "#9b8b7a"
                            : COLORS.code,
                      fontFamily: column.kind === "id" ? MONO : FONT,
                      fontSize: column.kind === "id" ? 9.5 : 11.5,
                      paddingRight: 4,
                    }}
                  >
                    {isPill ? (
                      <span
                        style={{
                          display: "inline-flex",
                          padding: "2px 7px",
                          borderRadius: 999,
                          ...tone,
                          fontSize: 9,
                          fontWeight: 700,
                        }}
                      >
                        {text}
                      </span>
                    ) : (
                      text
                    )}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          padding: "7px 10px",
          borderTop: `1px solid #f5ebdf`,
          background: "#fffdfa",
          color: "#a08f7c",
          fontSize: 9,
        }}
      >
        <span>
          Showing{" "}
          <b style={{ color: "#6b5c4d" }}>1–{flow.rows.length}</b> of{" "}
          <b style={{ color: "#6b5c4d" }}>{flow.totalRows}</b> rows ·{" "}
          {flow.totalColumns} columns
        </span>
        <span>{flow.outputFormat.toUpperCase()} · UTF-8</span>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "6px 10px",
          borderTop: "1px solid #f5ebdf",
          background: "#fffdfa",
          color: "#8a7a69",
          fontSize: 9,
        }}
      >
        <span>
          Rows per page{" "}
          <span
            style={{
              display: "inline-block",
              padding: "1px 5px",
              border: "1px solid #e8d8c7",
              borderRadius: 4,
              background: "#fff",
              color: "#6b5c4d",
              fontFamily: MONO,
            }}
          >
            5
          </span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span style={{ ...pagerButtonStyle, opacity: 0.38 }}>«</span>
          <span style={{ ...pagerButtonStyle, opacity: 0.38 }}>‹</span>
          <span style={{ padding: "0 3px" }}>
            Page <b style={{ color: "#251f19" }}>1</b> of{" "}
            {Math.ceil(flow.totalRows / 5)}
          </span>
          <span style={pagerButtonStyle}>›</span>
          <span style={pagerButtonStyle}>»</span>
        </span>
      </div>
    </div>
  );
};

const JsonResult = ({ flow, frame }: { flow: FlowConfig; frame: number }) => {
  if (!flow.jsonLines) return null;

  return (
    <div
      style={{
        marginTop: 12,
        border: `1px solid ${COLORS.line}`,
        borderRadius: 12,
        overflow: "hidden",
        background: "#fffbf6",
        height: 400,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          height: 34,
          display: "flex",
          alignItems: "center",
          padding: "0 12px",
          borderBottom: `1px solid ${COLORS.lineSoft}`,
          background: "#fff8f1",
        }}
      >
        <span
          style={{
            fontSize: 9.5,
            fontWeight: 800,
            letterSpacing: "0.08em",
            color: "#9a8877",
          }}
        >
          FORMATTED JSON
        </span>
        <span
          style={{
            marginLeft: "auto",
            border: `1px solid #ecdccb`,
            borderRadius: 5,
            padding: "3px 7px",
            background: COLORS.white,
            color: "#8a7a69",
            fontSize: 9,
            fontWeight: 600,
          }}
        >
          Copy
        </span>
      </div>
      <div
        style={{
          position: "relative",
          padding: "10px 12px",
          overflow: "hidden",
          flex: 1,
        }}
      >
        {flow.jsonLines.slice(0, 15).map((line, index) => (
          <JsonCodeLine
            key={index}
            line={line}
            index={index}
            frame={frame}
            startFrame={170}
          />
        ))}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 32,
            background: "linear-gradient(rgba(255,251,246,0), #fffbf6)",
          }}
        />
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          padding: "6px 11px",
          borderTop: `1px solid #f5ebdf`,
          color: "#a08f7c",
          fontSize: 9,
        }}
      >
        <span>Showing 2 of {flow.totalRows} rows</span>
        <span>JSON · UTF-8</span>
      </div>
    </div>
  );
};

const OutputPlaceholder = ({ flow }: { flow: FlowConfig }) => (
  <div
    style={{
      marginTop: 12,
      height: 400,
      border: `1px dashed ${COLORS.line}`,
      borderRadius: 12,
      background: "#fffbf6",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      color: COLORS.muted,
      textAlign: "center",
    }}
  >
    <span
      style={{
        display: "grid",
        placeItems: "center",
        width: 44,
        height: 44,
        borderRadius: 13,
        border: `1px solid ${COLORS.line}`,
        background: COLORS.white,
        color: COLORS.coral,
      }}
    >
      {TABLE_GLYPH}
    </span>
    <span style={{ fontSize: 16, fontWeight: 600, color: COLORS.ink }}>
      Choose {flow.outputFormat.toUpperCase()}
    </span>
    <span style={{ fontSize: 11.5, color: COLORS.muted }}>
      The preview appears here.
    </span>
  </div>
);

const BrowserChrome = () => (
  <div
    style={{
      height: CHROME_H,
      display: "flex",
      alignItems: "center",
      gap: 6,
      padding: "0 14px",
      background: "#fff8f1",
      borderBottom: `1px solid ${COLORS.lineSoft}`,
    }}
  >
    <span style={{ display: "flex", gap: 4 }}>
      <i style={{ width: 7, height: 7, borderRadius: "50%", background: "#ee9077" }} />
      <i style={{ width: 7, height: 7, borderRadius: "50%", background: "#f1c172" }} />
      <i style={{ width: 7, height: 7, borderRadius: "50%", background: "#8cc8ae" }} />
    </span>
    <span
      style={{
        marginLeft: 8,
        fontFamily: MONO,
        fontSize: 9.5,
        color: "#91806f",
      }}
    >
      data.jh123x.com
    </span>
    <span
      style={{
        marginLeft: "auto",
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        color: COLORS.teal,
        fontSize: 9.5,
        fontWeight: 600,
      }}
    >
      {LOCK_GLYPH}
      Private by design
    </span>
  </div>
);

const Cursor = ({
  x,
  y,
  opacity,
}: {
  x: number;
  y: number;
  opacity: number;
}) => (
  <svg
    width="30"
    height="36"
    viewBox="0 0 30 36"
    style={{
      position: "absolute",
      left: x,
      top: y,
      opacity,
      zIndex: 40,
      filter: "drop-shadow(0 3px 5px rgba(37,31,25,0.3))",
      pointerEvents: "none",
    }}
  >
    <path
      d="M5 3L24 17.5 15.5 19.6 11.6 29.2Z"
      fill="#fff"
      stroke="#251f19"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);

const ClickRing = ({
  x,
  y,
  progress,
}: {
  x: number;
  y: number;
  progress: number;
}) => {
  if (progress < 0 || progress > 1) return null;
  return (
    <span
      style={{
        position: "absolute",
        left: x - 16,
        top: y - 16,
        width: 32,
        height: 32,
        borderRadius: "50%",
        border: `2px solid ${COLORS.coral}`,
        opacity: 0.5 * (1 - progress),
        transform: `scale(${0.5 + progress * 2.2})`,
        zIndex: 39,
        pointerEvents: "none",
      }}
    />
  );
};

const Caption = ({
  caption,
  index,
  frame,
}: {
  caption: FlowCaption;
  index: number;
  frame: number;
}) => {
  const opacity = interpolate(
    frame,
    [caption.from, caption.from + 10, caption.to - 10, caption.to],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const translate = interpolate(
    frame,
    [caption.from, caption.to],
    [10, -4],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 34,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        opacity,
        transform: `translateY(${translate}px)`,
        textAlign: "center",
        zIndex: 20,
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 7,
          color: COLORS.coralDeep,
          fontSize: 10,
          fontWeight: 800,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
        }}
      >
        <span
          style={{
            width: 18,
            height: 1,
            background: COLORS.coral,
            display: "inline-block",
          }}
        />
        Step {String(index + 1).padStart(2, "0")}
      </span>
      <span
        style={{
          color: COLORS.ink,
          fontSize: 21,
          fontWeight: 700,
          letterSpacing: "-0.4px",
        }}
      >
        {caption.title}
      </span>
      <span style={{ color: COLORS.muted, fontSize: 13.5 }}>
        {caption.detail}
      </span>
    </div>
  );
};

const Toast = ({ flow, frame }: { flow: FlowConfig; frame: number }) => {
  const opacity = interpolate(
    frame,
    [CLICK_FRAME + 6, CLICK_FRAME + 16, 380, 390],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const translate = interpolate(
    frame,
    [CLICK_FRAME + 6, CLICK_FRAME + 20],
    [10, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <div
      style={{
        position: "absolute",
        right: 78,
        top: 74,
        width: 332,
        padding: "13px 15px",
        borderRadius: 13,
        border: `1px solid ${COLORS.line}`,
        background: COLORS.card,
        boxShadow: "0 18px 34px -22px rgba(88,54,30,0.55)",
        display: "flex",
        gap: 10,
        opacity,
        transform: `translateY(${translate}px)`,
        zIndex: 50,
      }}
    >
      <span
        style={{
          display: "grid",
          placeItems: "center",
          width: 24,
          height: 24,
          flex: "0 0 24px",
          borderRadius: "50%",
          background: COLORS.mint,
          color: COLORS.mintInk,
        }}
      >
        {CHECK_GLYPH}
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <b style={{ color: COLORS.ink, fontSize: 12.5 }}>{flow.toastTitle}</b>
        <span style={{ color: COLORS.muted, fontSize: 10.5 }}>
          {flow.toastDetail}
        </span>
      </span>
    </div>
  );
};

export const FlowVideo = ({ flow }: { flow: FlowConfig }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 200, stiffness: 100, mass: 0.8 },
  });
  const titleOpacity = interpolate(frame, [0, 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const resultActive = frame >= SWITCH_FRAME;
  const actionDone = frame >= CLICK_FRAME + 5;
  const outro = interpolate(frame, [OUTRO_FRAME, 450], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const startX = 390;
  const startY = 508;
  const tabX = TAB_CENTERS[flow.outputFormat];
  const tabY = 246;
  const clickProgress = interpolate(
    frame,
    [SWITCH_FRAME, SWITCH_FRAME + 16],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const actionProgress = interpolate(
    frame,
    [CLICK_FRAME, CLICK_FRAME + 16],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const cursorX = interpolate(
    frame,
    [0, 112, 150, 245, 292, 332, 450],
    [startX, startX, tabX, tabX, ACTION_CENTER.x, ACTION_CENTER.x, ACTION_CENTER.x + 90],
    {
      easing: Easing.inOut(Easing.cubic),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const cursorY = interpolate(
    frame,
    [0, 112, 150, 245, 292, 332, 450],
    [startY, startY, tabY, tabY, ACTION_CENTER.y, ACTION_CENTER.y, ACTION_CENTER.y - 44],
    {
      easing: Easing.inOut(Easing.cubic),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const cursorOpacity = interpolate(
    frame,
    [0, 18, 420, 450],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const activeCaption =
    flow.captions.find((caption) => frame >= caption.from && frame < caption.to) ??
    flow.captions[flow.captions.length - 1];
  const activeCaptionIndex = flow.captions.indexOf(activeCaption);

  const outputActive = resultActive ? flow.outputFormat : flow.defaultOutput;

  return (
    <AbsoluteFill style={{ background: COLORS.bg, fontFamily: FONT, overflow: "hidden" }}>
      {/* ambient background */}
      <div
        style={{
          position: "absolute",
          width: 760,
          height: 600,
          right: -160,
          top: -250,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(255,209,186,0.65), rgba(255,225,208,0) 68%)",
          filter: "blur(8px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 640,
          height: 520,
          left: -220,
          bottom: -250,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(214,238,227,0.7), rgba(220,239,230,0) 68%)",
          filter: "blur(8px)",
        }}
      />

      {/* brand + documentation label */}
      <div
        style={{
          position: "absolute",
          left: 80,
          top: 28,
          display: "flex",
          alignItems: "center",
          gap: 11,
          opacity: titleOpacity,
        }}
      >
        <span
          style={{
            display: "grid",
            placeItems: "center",
            width: 36,
            height: 36,
            borderRadius: 11,
            background: COLORS.coral,
            color: COLORS.white,
            fontFamily: MONO,
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {"{ }"}
        </span>
        <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.3px" }}>
          Data Tool
        </span>
      </div>
      <div
        style={{
          position: "absolute",
          right: 80,
          top: 33,
          color: COLORS.muted2,
          fontSize: 10.5,
          fontWeight: 800,
          letterSpacing: "0.13em",
          textAlign: "right",
          opacity: titleOpacity,
        }}
      >
        Documentation · Flow {flow.index}
        <div style={{ marginTop: 4, fontSize: 9, fontWeight: 500, letterSpacing: "0.04em" }}>
          15 sec · silent walkthrough
        </div>
      </div>

      {/* title */}
      <div
        style={{
          position: "absolute",
          left: 80,
          top: 78,
          opacity: titleOpacity,
          transform: `translateY(${(1 - titleOpacity) * 10}px)`,
        }}
      >
        <div
          style={{
            fontSize: 46,
            lineHeight: 1.05,
            fontWeight: 700,
            letterSpacing: "-1.6px",
            color: COLORS.ink,
          }}
        >
          {flow.title}
        </div>
        <div
          style={{
            marginTop: 5,
            color: COLORS.muted,
            fontSize: 16,
            letterSpacing: "-0.1px",
          }}
        >
          {flow.subtitle}
        </div>
      </div>

      {/* app window */}
      <div
        style={{
          position: "absolute",
          left: WIN.x,
          top: WIN.y,
          width: WIN.w,
          height: WIN.h,
          borderRadius: 24,
          background: COLORS.card,
          border: `1px solid #eadccb`,
          boxShadow:
            "0 40px 80px -44px rgba(88,54,30,0.55), 0 2px 0 #fff inset",
          opacity: enter,
          transform: `translateY(${(1 - enter) * 26}px) scale(${0.97 + enter * 0.03 + outro * 0.008})`,
          transformOrigin: "center 60%",
          overflow: "hidden",
        }}
      >
        <BrowserChrome />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `${LEFT_W}px 1fr`,
            height: WIN.h - CHROME_H,
          }}
        >
          {/* left pane */}
          <div
            style={{
              padding: PAD,
              borderRight: `1px dashed #e8dac9`,
              display: "flex",
              flexDirection: "column",
              minWidth: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <StepBadge>1</StepBadge>
              <PaneTitle>Paste your data</PaneTitle>
              <span
                style={{
                  marginLeft: "auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  height: 24,
                  padding: "0 9px",
                  borderRadius: 7,
                  background: COLORS.mint,
                  border: "1px solid #d2eadf",
                  color: COLORS.mintInk,
                  fontSize: 10,
                  fontWeight: 700,
                  opacity: interpolate(frame, [82, 96], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  }),
                  transform: `scale(${interpolate(frame, [82, 100], [0.85, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })})`,
                }}
              >
                {CHECK_GLYPH}
                {flow.inputFormat.toUpperCase()} detected
              </span>
            </div>

            <div
              style={{
                marginTop: 12,
                border: `1px solid ${COLORS.line}`,
                borderRadius: 13,
                background: "#fffbf6",
                flex: 1,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: 38,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "0 11px 0 13px",
                  borderBottom: `1px solid ${COLORS.lineSoft}`,
                  background: "#fff8f1",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    color: "#91806f",
                    fontFamily: MONO,
                    fontSize: 10,
                  }}
                >
                  <span style={{ color: COLORS.muted2 }}>▤</span>
                  {flow.inputFile}
                </span>
                <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
                  <div
                    style={{
                      display: "flex",
                      gap: 3,
                      padding: 3,
                      borderRadius: 8,
                      background: "#f9f1e8",
                      border: "1px solid #f0e2d3",
                    }}
                  >
                    {["json", "csv", "tsv"].map((format) => (
                      <FormatTab
                        key={format}
                        label={format.toUpperCase()}
                        active={flow.inputFormat === format}
                        frame={frame}
                      />
                    ))}
                  </div>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      color: "#8a7a69",
                      fontSize: 10.5,
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 16,
                        borderRadius: 999,
                        background: COLORS.coral,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        padding: 2,
                      }}
                    >
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: COLORS.white,
                        }}
                      />
                    </span>
                    Auto-detect
                  </span>
                </div>
              </div>

              <div
                style={{
                  position: "relative",
                  flex: 1,
                  padding: "12px 16px 0 10px",
                  overflow: "hidden",
                }}
              >
                {flow.inputLines.map((line, index) => (
                  <InputLine
                    key={index}
                    line={line}
                    index={index}
                    format={flow.inputFormat}
                    frame={frame}
                  />
                ))}
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 42,
                    background: "linear-gradient(rgba(255,251,246,0), #fffbf6)",
                  }}
                />
              </div>

              <div
                style={{
                  height: 36,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0 13px",
                  borderTop: `1px solid ${COLORS.lineSoft}`,
                  background: "#fff8f1",
                  color: "#9a8877",
                  fontSize: 10,
                }}
              >
                <span>Upload a file</span>
                <span>
                  {flow.inputLines.length} lines · 1.2 KB
                </span>
              </div>
            </div>
          </div>

          {/* right pane */}
          <div
            style={{
              padding: PAD,
              display: "flex",
              flexDirection: "column",
              minWidth: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <StepBadge>2</StepBadge>
              <PaneTitle>Choose your output</PaneTitle>
              <div
                style={{
                  marginLeft: "auto",
                  display: "flex",
                  gap: 3,
                  padding: 3,
                  borderRadius: 8,
                  background: "#f9f1e8",
                  border: "1px solid #f0e2d3",
                }}
              >
                {["json", "csv", "tsv"].map((format) => (
                  <FormatTab
                    key={format}
                    label={format.toUpperCase()}
                    active={outputActive === format}
                    target={!resultActive && flow.outputFormat === format}
                    frame={frame}
                  />
                ))}
              </div>
            </div>

            <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
              {resultActive ? (
                flow.outputView === "json" ? (
                  <JsonResult flow={flow} frame={frame} />
                ) : (
                  <ResultTable flow={flow} frame={frame} />
                )
              ) : (
                <OutputPlaceholder flow={flow} />
              )}

              <div
                style={{
                  marginTop: "auto",
                  paddingTop: 13,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    height: 41,
                    padding: "0 15px",
                    borderRadius: 9,
                    background: actionDone ? "#e4f3ec" : COLORS.coral,
                    color: actionDone ? COLORS.mintInk : COLORS.white,
                    border: actionDone ? "1px solid #c4e3d4" : `1px solid ${COLORS.coral}`,
                    fontSize: 12,
                    fontWeight: 700,
                    boxShadow: actionDone
                      ? "none"
                      : "0 8px 16px -8px rgba(222,92,60,0.75), inset 0 -2px 0 rgba(0,0,0,0.12)",
                    opacity: resultActive ? 1 : 0.45,
                    transform: `scale(${
                      frame >= CLICK_FRAME && frame < CLICK_FRAME + 6 ? 0.96 : 1
                    })`,
                  }}
                >
                  {actionDone ? CHECK_GLYPH : flow.action === "copy" ? COPY_GLYPH : DOWNLOAD_GLYPH}
                  {actionDone ? flow.successLabel : flow.actionLabel}
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    height: 41,
                    padding: "0 14px",
                    borderRadius: 9,
                    background: COLORS.white,
                    border: `1px solid ${COLORS.line}`,
                    color: "#6c5f50",
                    fontSize: 12,
                    fontWeight: 600,
                    opacity: resultActive ? 1 : 0.45,
                  }}
                >
                  {flow.action === "copy" ? DOWNLOAD_GLYPH : COPY_GLYPH}
                  {flow.action === "copy" ? "Download" : "Copy"}
                </span>
                <span
                  style={{
                    marginLeft: "auto",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    color: "#9a8774",
                    fontSize: 11,
                    fontWeight: 600,
                    opacity: resultActive ? 1 : 0.45,
                  }}
                >
                  {"<>"} Formatted view ⌄
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* click feedback + cursor */}
      <ClickRing
        x={tabX}
        y={tabY}
        progress={
          frame >= SWITCH_FRAME && frame <= SWITCH_FRAME + 16
            ? clickProgress
            : -1
        }
      />
      <ClickRing
        x={ACTION_CENTER.x}
        y={ACTION_CENTER.y}
        progress={
          frame >= CLICK_FRAME && frame <= CLICK_FRAME + 16
            ? actionProgress
            : -1
        }
      />
      <Cursor x={cursorX} y={cursorY} opacity={cursorOpacity} />

      <Toast flow={flow} frame={frame} />
      <Caption caption={activeCaption} index={activeCaptionIndex} frame={frame} />

      {/* footer */}
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          bottom: 12,
          display: "flex",
          justifyContent: "space-between",
          color: COLORS.muted2,
          fontFamily: MONO,
          fontSize: 9.5,
          opacity: 0.8,
        }}
      >
        <span>Data Tool · documentation</span>
        <span>data.jh123x.com</span>
      </div>

      {/* outro glow / emphasis */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at 50% 40%, rgba(255,255,255,${outro * 0.12}), transparent 55%)`,
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};
