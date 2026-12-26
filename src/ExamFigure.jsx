import React from "react";

const size = (n) => Number.isInteger(n) && n >= 1 && n <= 32;
const list = (rows, limit) => Array.isArray(rows) && rows.length <= limit;
const text = (s) =>
  typeof s === "string" && s.trim().length > 0 && s.length <= 14;
const inside = (x, max) => Number.isFinite(x) && x >= 0 && x <= max;
const index = (x, max) => Number.isInteger(x) && inside(x, max);
const tuple = (a, count) => Array.isArray(a) && a.length === count;

export function validFigure(figure) {
  if (!figure || typeof figure !== "object") return false;
  const {
    kind,
    cols,
    rows,
    depth,
    values,
    points = [],
    segments = [],
    curves = [],
  } = figure;
  if (kind === "cards")
    return (
      list(values, 36) &&
      values.length > 0 &&
      values.every((value) => text(value) && value.length <= 6)
    );
  if (!list(points, 60)) return false;
  if (kind === "cube") {
    return (
      size(cols) &&
      size(rows) &&
      size(depth) &&
      points.every(
        (point) =>
          tuple(point, 4) &&
          text(point[0]) &&
          index(point[1], cols) &&
          index(point[2], rows) &&
          index(point[3], depth) &&
          (point[3] === 0 || point[1] === cols || point[2] === 0),
      )
    );
  }
  if (kind !== "roads" && kind !== "plot") return false;
  if (kind === "roads" && !(size(cols) && size(rows))) return false;
  const valid =
    kind === "roads"
      ? (x, y) => index(x, cols) && index(y, rows)
      : (x, y) => inside(x, 1000) && inside(y, 1000);
  if (
    !list(segments, 256) ||
    !segments.every(
      (s) => tuple(s, 4) && valid(s[0], s[1]) && valid(s[2], s[3]),
    ) ||
    !points.every((p) => tuple(p, 3) && text(p[0]) && valid(p[1], p[2]))
  )
    return false;
  if (kind === "roads") return segments.length > 0;
  return (
    list(curves, 24) &&
    segments.length + curves.length > 0 &&
    curves.every(
      (c) =>
        list(c, 128) &&
        c.length > 1 &&
        c.every((p) => tuple(p, 2) && valid(...p)),
    )
  );
}

function Cards({ values }) {
  const columns = Math.min(8, values.length);
  return (
    <Drawing
      width={columns * 52}
      height={Math.ceil(values.length / columns) * 104}
      label={"카드 " + values.join(", ")}
      maxWidth={columns * 2.7}
    >
      {values.map((value, i) => {
        const x = (i % columns) * 52 + 26;
        const y = Math.floor(i / columns) * 104 + (i % 2 ? 41 : 62);
        const angle = [-4, 10, -3, 3, -6, -7, 9][i % 7];
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${angle})`}>
            <rect x="-19" y="-29" width="38" height="58" rx="4" fill="white" />
            <rect
              x="-16"
              y="-26"
              width="32"
              height="52"
              rx="2.5"
              strokeWidth=".6"
            />
            <text
              textAnchor="middle"
              y="8"
              stroke="none"
              fill="#151515"
              fontSize={Math.min(26, 46 / value.length)}
            >
              {value}
            </text>
          </g>
        );
      })}
    </Drawing>
  );
}

function Drawing({ width, height, label, maxWidth, children }) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${height}`}
      xmlns="http://www.w3.org/2000/svg"
      style={{
        display: "block",
        width: "100%",
        maxWidth: maxWidth + "em",
        height: "auto",
        margin: "1em auto",
        breakInside: "avoid",
        fontFamily: '"Times New Roman", Batang, serif',
      }}
    >
      <g fill="none" stroke="#171717" strokeWidth="1.25" strokeLinejoin="round">
        {children}
      </g>
    </svg>
  );
}

function cubeEdges(cols, rows, depth) {
  const lines = [];
  // Each grid line belongs to one of the three visible faces.
  for (let i = 0; i <= cols; i++) {
    lines.push([i, 0, 0, i, rows, 0], [i, 0, 0, i, 0, depth]);
  }
  for (let j = 0; j <= rows; j++) {
    lines.push([0, j, 0, cols, j, 0], [cols, j, 0, cols, j, depth]);
  }
  for (let k = 1; k <= depth; k++) {
    lines.push([0, 0, k, cols, 0, k], [cols, 0, k, cols, rows, k]);
  }
  return lines;
}

export default function ExamFigure({ figure }) {
  if (!validFigure(figure)) return <mark>[그림 확인]</mark>;
  const {
    kind,
    cols,
    rows,
    depth = 0,
    points = [],
    segments = [],
    curves = [],
  } = figure;
  if (kind === "cards") return <Cards values={figure.values} />;
  const cube = kind === "cube",
    plot = kind === "plot";
  const projectedWidth = cols + (cube ? depth * 0.44 : 0);
  const projectedHeight = rows + (cube ? depth * 0.4 : 0);
  const grid = plot
    ? 0.32
    : Math.min(43, 310 / Math.max(projectedWidth, projectedHeight));
  const project = (x, y, z = 0) => [
    grid * (x + 0.44 * z),
    grid * (y + 0.4 * (cube ? depth - z : 0)),
  ];
  const [width, height] = plot
    ? [320, 320]
    : [grid * projectedWidth, grid * projectedHeight];
  const lines = cube ? cubeEdges(cols, rows, depth) : segments;
  const pad = Math.max(28, ...points.map(([label]) => label.length * 14 + 10));
  const title = cube ? "직육면체" : plot ? "그래프" : "도로망";
  return (
    <Drawing
      width={width + 2 * pad}
      height={height + 50}
      label={[title, ...points.map((p) => p[0])].join(" ")}
      maxWidth={Math.min(cube ? 13 : plot ? 18 : 15, 18 * (width + 2 * pad) / (height + 50))}
    >
      <g transform={`translate(${pad} 25)`}>
        {lines.map((s, i) => {
          const half = s.length / 2;
          const [x1, y1] = project(...s.slice(0, half));
          const [x2, y2] = project(...s.slice(half));
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
        {plot &&
          curves.map((c, i) => (
            <polyline
              key={i}
              points={c.map((p) => project(...p).join(",")).join(" ")}
            />
          ))}
        {points.map(([label, x, y, z], i) => {
          const [px, py] = project(x, y, z);
          const top = py === 0 && px > 0 && px < width;
          const left = px <= width / 2 || (cube && z === 0 && x === cols);
          const dx = top ? 0 : left ? -7 : 7;
          const dy = top
            ? -9
            : py === height
              ? 17
              : cube && z === 0 && x === cols
                ? 18
                : 5;
          return (
            <g key={i} fill="#151515">
              <circle cx={px} cy={py} r="2.6" stroke="none" />
              <text
                x={px + dx}
                y={py + dy}
                fontSize="17"
                textAnchor={top ? "middle" : left ? "end" : "start"}
                stroke="white"
                strokeWidth="2.2"
                paintOrder="stroke"
              >
                {label}
              </text>
            </g>
          );
        })}
      </g>
    </Drawing>
  );
}
