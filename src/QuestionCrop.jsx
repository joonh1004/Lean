import React, { useRef, useState } from "react";

export const cropCss = `
.question-crop{position:relative;width:fit-content;max-width:100%;overflow:hidden;cursor:crosshair;touch-action:none;user-select:none;-webkit-touch-callout:none}
.question-crop img{display:block;margin:0;width:auto;height:auto;max-width:100%;max-height:72vh;pointer-events:none}
.question-crop .selection{position:absolute;pointer-events:none;box-shadow:0 0 0 200vmax #10233e80,inset 0 0 0 2px #2474e5,inset 0 0 0 3px white}
`;

function point(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const clamp = (v) => Math.min(1, Math.max(0, v));
  return {
    x: clamp((event.clientX - rect.left) / rect.width),
    y: clamp((event.clientY - rect.top) / rect.height),
  };
}

export default function QuestionCrop({ photo, onCrop }) {
  const image = useRef(null);
  const drag = useRef(null);
  const [box, setBox] = useState(null);
  const selection = box?.photo === photo ? box : null;

  function cancel() {
    drag.current = null;
    setBox(null);
  }

  function start(event) {
    if (!event.isPrimary || event.button !== 0 || !image.current.naturalWidth) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { ...point(event), id: event.pointerId, photo };
    setBox(null);
  }

  function update(event) {
    const from = drag.current;
    if (from?.id !== event.pointerId || from.photo !== photo) return;
    const to = point(event);
    const w = Math.abs(from.x - to.x);
    const h = Math.abs(from.y - to.y);
    const img = image.current;
    setBox(w * img.width < 5 || h * img.height < 5 ? null : {
      photo, w, h, x: Math.min(from.x, to.x), y: Math.min(from.y, to.y),
    });
    if (event.type === "pointerup") drag.current = null;
  }

  function apply() {
    if (!selection) return;
    const img = image.current;
    const { x, y, w, h } = selection;
    const left = Math.floor(x * img.naturalWidth);
    const top = Math.floor(y * img.naturalHeight);
    const width = Math.ceil((x + w) * img.naturalWidth) - left;
    const height = Math.ceil((y + h) * img.naturalHeight) - top;
    const canvas = img.ownerDocument.createElement("canvas");
    let url;
    // Keep the cropped JPEG within the archive's data URL limit.
    for (let scale = 1; ; scale *= 0.85) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext("2d").drawImage(img, left, top, width, height, 0, 0, canvas.width, canvas.height);
      url = canvas.toDataURL("image/jpeg", 0.9);
      if (url.length <= 550000) break;
    }
    cancel();
    onCrop(url);
  }

  return (
    <>
      <div className="question-crop" onPointerDown={start} onPointerMove={update}
        onPointerUp={update} onPointerCancel={cancel}
        onLostPointerCapture={() => { drag.current = null; }}>
        <img ref={image} src={photo} alt="등록할 문제" draggable={false} />
        {selection && <div className="selection" style={{
          left: selection.x * 100 + "%", top: selection.y * 100 + "%",
          width: selection.w * 100 + "%", height: selection.h * 100 + "%",
        }} />}
      </div>
      <div className="tools">
        <button type="button" className="main" disabled={!selection} onClick={apply}>
          선택 영역 적용
        </button>
        {selection && <button type="button" onClick={cancel}>취소</button>}
      </div>
    </>
  );
}
