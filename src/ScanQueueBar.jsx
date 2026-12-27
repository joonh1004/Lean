import React, { useEffect, useRef } from "react";
import { canRetryScan } from "./scanQueue";

export const queueCss = `
.scan-queue,.sq-list,.sq-item,.sq-actions,.sq-pick{display:flex;align-items:center}
.scan-queue{gap:12px;margin:12px 0;min-width:0;max-width:100%}
.sq-list{flex:1;min-width:0;gap:8px;overflow-x:auto;padding:4px;overscroll-behavior-x:contain}
.sq-item{flex:none;border:1px solid #dce4ee;border-radius:12px;color:#50637c;background:#fff}
.sq-item.is-selected{border-color:#305581;background:#edf4ff;box-shadow:0 0 0 1px #305581;color:#213c61}
.sq-item button{background:transparent;border:none;padding:0;color:inherit}
.sq-item .sq-pick{gap:9px;padding:6px 4px 6px 7px;text-align:left;min-height:54px}
.sq-pick img{width:38px;height:42px;object-fit:cover;margin:0;border-radius:6px;border:1px solid #dce4ee}
.sq-pick small{display:block;white-space:nowrap;font-size:12px;margin-top:2px;color:inherit}
.sq-pick small[data-state=ready]{color:#136847}
.sq-pick[aria-busy=true]{color:#235cb4}
.sq-pick small[data-state=failed],.sq-pick small[data-state=review]{color:#aa471e}
.sq-item .sq-remove{width:34px;height:44px;font-size:19px;font-weight:400}
.sq-actions{gap:6px;flex-wrap:wrap}
.sq-actions button{padding:8px 12px;min-height:40px;font-size:14px}
@media(max-width:800px){.scan-queue{flex-direction:column;align-items:stretch;gap:6px}.sq-list{flex:auto}.sq-actions button{flex:auto;min-height:44px;padding:6px 8px;font-size:13px}}
@media print{.scan-queue{display:none}}
`;

const states = {
  waiting: "대기",
  running: "",
  ready: "준비 완료",
  failed: "실패",
  paused: "중지",
  manual: "직접 입력",
  review: "확인 필요",
};

export function canSaveScan({ status, draft }) {
  return (
    status === "ready" &&
    draft?.subject?.trim() &&
    draft.topic?.trim() &&
    draft.prompt?.trim() &&
    !/\[(?:그림\s*)?확인\]/.test(draft.prompt)
  );
}

export default function ScanQueueBar({
  items,
  selected,
  onSelect,
  onRemove,
  onStop,
  onResume,
  onRetryFailed,
  onAdd,
  onSaveAll,
  busy,
}) {
  const active = useRef(null);
  const waiting = items.some((item) => item.status === "waiting");
  const running = items.some((item) => item.status === "running");
  const paused = items.some((item) => item.status === "paused");
  const count = items.filter(canSaveScan).length;
  const retryCount = items.filter(canRetryScan).length;

  useEffect(() => {
    const node = active.current;
    if (!node) return;
    const list = node.parentElement;
    const { left, right } = node.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (left < bounds.left || right > bounds.right) {
      list.scrollLeft +=
        left - bounds.left - (list.clientWidth - node.offsetWidth) / 2;
    }
  }, [selected, items.length]);

  return (
    <div className="scan-queue">
      <div className="sq-list" role="group" aria-label="문제 사진">
        {items.map((item, index) => {
          const current = selected === item.id;
          const state =
            item.status === "ready" && !canSaveScan(item)
              ? "review"
              : item.status;
          return (
            <div
              key={item.id}
              ref={current ? active : null}
              className={current ? "sq-item is-selected" : "sq-item"}
            >
              <button
                type="button"
                className="sq-pick"
                aria-pressed={current}
                aria-busy={state === "running"}
                title={item.error || item.name}
                onClick={() => onSelect(item.id)}
              >
                {item.draft?.photo && (
                  <img alt="" src={item.draft.photo} loading="lazy" />
                )}
                <span>
                  {index + 1}번<small data-state={state}>{states[state]}</small>
                </span>
              </button>
              {state !== "running" && (
                <button
                  type="button"
                  className="sq-remove"
                  aria-label={`${index + 1}번 제거`}
                  disabled={busy}
                  onClick={() => onRemove(item.id)}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="sq-actions">
        <button type="button" disabled={busy} onClick={() => onAdd()}>
          사진 추가
        </button>
        {waiting && (
          <button type="button" onClick={() => onStop()}>
            대기 중지
          </button>
        )}
        {paused && (
          <button type="button" disabled={busy} onClick={() => onResume()}>
            이어서 변환
          </button>
        )}
        {retryCount > 0 && (
          <button type="button" disabled={busy || running || !onRetryFailed} onClick={onRetryFailed}>
            실패 {retryCount}개 다시 변환
          </button>
        )}
        <button
          type="button"
          className="main"
          disabled={busy || waiting || running || !count || !onSaveAll}
          onClick={() => onSaveAll()}
        >
          준비된 {count}개 저장
        </button>
      </div>
    </div>
  );
}
