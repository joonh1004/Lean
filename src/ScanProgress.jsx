import React, { useEffect, useState } from "react";

export default function ScanProgress({ items, meter }) {
  const row = items.find((x) => x.id === meter?.id);
  const live = row?.status === "running";
  const [late, setLate] = useState(false);
  const [hidden, setHidden] = useState(null);
  useEffect(() => {
    setLate(false);
    if (!live && meter?.percent !== 100) return;
    const timer = setTimeout(
      () => (live ? setLate(true) : setHidden(meter)),
      live ? 18000 : 2200,
    );
    return () => clearTimeout(timer);
  }, [live, meter]);
  if (
    !meter ||
    hidden === meter ||
    !row ||
    !["running", "ready", "failed"].includes(row.status)
  )
    return null;
  const failed = row.status === "failed";
  // Text-only drafts and manually attached photos are not queued scans.
  const scans = items.filter(x => x===row || x.status==="waiting" || x.status==="paused" || x.status==="failed" || (x.status==="ready" && x.converted));
  const multi = scans.length > 1;
  const done = scans.filter((x) => x.status === "ready").length;
  const total = scans.reduce(
    (sum, x) =>
      sum + (x === row ? meter.percent : x.status === "ready" ? 100 : 0),
    0,
  );
  const percent = Math.floor(total / scans.length);
  const title = failed
    ? "실패"
    : live
      ? late
        ? "응답 지연"
        : meter.percent < 20
          ? "사진 준비"
          : meter.percent < 40
            ? "사진 전송"
            : meter.percent < 55
              ? "연결 확인"
              : meter.percent < 85
                ? "문항 추출"
                : "결과 확인"
      : "추출 완료";
  return (
    <div
      className={"scan-meter" + (failed ? " is-failed" : "")}
      aria-live="polite"
    >
      <span>
        {multi && percent < 100 ? items.indexOf(row) + 1 + "번 " : ""}
        {title}
      </span>
      {multi && (
        <small>
          {done} / {scans.length}
        </small>
      )}
      <div
        className="scan-track"
        role="progressbar"
        aria-label="문항 추출"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div
          className={live && !late ? "moving" : ""}
          style={{ width: percent + "%" }}
        />
      </div>
      <strong>{percent}%</strong>
    </div>
  );
}
