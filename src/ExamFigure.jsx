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
    aspect,
    labels = [],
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
  if (kind === "pool")
    return (
      list(labels, 32) &&
      labels.length > 0 &&
      labels.every((label) => typeof label === "string" && /^[0-9]{1,3}$/.test(label))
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
    (aspect === undefined || (Number.isFinite(aspect) && aspect >= 0.25 && aspect <= 4)) &&
    list(labels, 60) &&
    labels.every((p) => tuple(p, 3) && text(p[0]) && valid(p[1], p[2])) &&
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

function Pool({ labels }) {
  const count = labels.length;
  const deckSpacing = 500 / count;
  // Keep the outer ropes inside the pool wall, even with narrower lanes.
  const laneSpacing = Math.min(940 / count, 820 / Math.max(count - 2, 1));
  const blockSpacing = 1000 / count;
  const blockWidth = 856 / count;
  return (
    <Drawing
      width={1020}
      height={460}
      label={`수영장 레인 ${count}개, 왼쪽부터 ${labels.join(", ")}`}
      maxWidth={38}
    >
      {/* Match the approved pool, lane ropes, and starting-block perspective. */}
      <g stroke="#25292d" strokeWidth="2.6" fill="white">
        <path d="M13 335L249 19H771L1007 335V341H13Z" fill="#f4f5f6" />
        <path d="M32 335L260 33H760L988 335Z" fill="#d4d7da" />
        <path d="M260 33H760V133H260Z" fill="#b8bec3" />
        <path d="M260 33H760V77H260Z" fill="#fafafa" />
        <path d="M32 335L260 33V133L93 335Z M988 335L760 33V133L927 335Z" fill="#c7cbcf" />
        <path d="M32 335L260 33V77L64 335Z M988 335L760 33V77L956 335Z" fill="#fdfdfd" />
        {labels.slice(1).map((_, index) => {
          const boundary = index + 1;
          const deckX = 260 + boundary * deckSpacing;
          const laneX = 510 + (boundary - count / 2) * laneSpacing;
          return (
            <g key={boundary}>
              <line x1={deckX} y1="33" x2={deckX} y2="133" strokeWidth="1.8" />
              <line x1={deckX} y1="77" x2={laneX} y2="335" strokeWidth="6" />
              <line x1={deckX} y1="77" x2={laneX} y2="335" stroke="#fff" strokeWidth="2.2" strokeDasharray="10 4" />
            </g>
          );
        })}
        {labels.map((label, index) => {
          const x = 10 + (index + 0.5) * blockSpacing - blockWidth / 2;
          const slant = 28 * (1 - (2 * index + 1) / count);
          const side = slant >= 0 ? blockWidth : 0;
          return (
            <g key={index} transform={`translate(${x} 0)`}>
              <path d={`M0 353L${slant} 299H${blockWidth + slant}L${blockWidth} 353Z`} fill="#e0e3e5" />
              <path d={`M${side} 353L${side + slant} 299V388L${side} 439Z`} fill="#aeb4ba" />
              <rect x="0" y="353" width={blockWidth} height="86" fill="#f9fafb" />
              <text
                x={blockWidth / 2}
                y="396"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={Math.min(46, blockWidth * 1.65 / label.length)}
                fill="#14181d"
                stroke="none"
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
    aspect = 1,
    labels = [],
    points = [],
    segments = [],
    curves = [],
  } = figure;
  if (kind === "cards") return <Cards values={figure.values} />;
  if (kind === "pool") return <Pool labels={labels} />;
  const cube = kind === "cube",
    plot = kind === "plot";
  const projectedWidth = cols + (cube ? depth * 0.44 : 0);
  const projectedHeight = rows + (cube ? depth * 0.4 : 0);
  const grid = Math.min(43, 310 / Math.max(projectedWidth, projectedHeight));
  const [width, height] = plot
    ? [320 * Math.min(aspect, 1), 320 / Math.max(aspect, 1)]
    : [grid * projectedWidth, grid * projectedHeight];
  const project = (x, y, z = 0) => plot
    ? [x * (width / 1000), y * (height / 1000)]
    : [
        grid * (x + 0.44 * z),
        grid * (y + 0.4 * (cube ? depth - z : 0)),
      ];
  const lines = cube ? cubeEdges(cols, rows, depth) : segments;
  const plotLabels = plot ? labels : [];
  const pad = Math.max(
    28,
    ...points.map(([label]) => label.length * 14 + 10),
    ...plotLabels.map(([label]) => label.length * 12 + 4),
  );
  const title = cube ? "직육면체" : plot ? "그래프" : "도로망";
  return (
    <Drawing
      width={width + 2 * pad}
      height={height + 50}
      label={[title, ...points.map((p) => p[0]), ...plotLabels.map((p) => p[0])].join(" ")}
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
        {plotLabels.map(([label, x, y], i) => {
          const [px, py] = project(x, y);
          return (
            <text
              key={i}
              x={px}
              y={py}
              fontSize="17"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#151515"
              stroke="none"
            >
              {label}
            </text>
          );
        })}
      </g>
    </Drawing>
  );
}
