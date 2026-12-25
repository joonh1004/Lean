import React, { useLayoutEffect, useRef } from "react";

export const viewerCss = `
.photo-viewer{overflow:hidden;user-select:none;line-height:0}
.photo-viewer img{display:block;margin:0 auto;max-width:100%;max-height:48vh;transform-origin:center;cursor:zoom-in}
.photo-viewer[data-zoomed] img{cursor:grab;touch-action:none;-webkit-touch-callout:none}
.photo-viewer[data-dragging] img{cursor:grabbing}
.photo-zoom{display:flex;justify-content:center;flex-wrap:wrap;gap:8px;margin-top:10px}
.photo-zoom button{min-width:44px;min-height:44px;touch-action:manipulation}
`;

const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));

export default function PhotoViewer({ photo }) {
  const image = useRef(null);
  const zoom = useRef(null);
  useLayoutEffect(() => {
    const img = image.current;
    const box = img.parentElement;
    const win = img.ownerDocument.defaultView;
    const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
    let scale = 1,
      target = 1,
      x = 0,
      y = 0;
    let anchorX = 0,
      anchorY = 0,
      drag = null,
      frame = 0;

    function paint() {
      // Keep the entire original footprint covered, including on portrait pages.
      x = clamp(x, (img.offsetWidth * (scale - 1)) / 2);
      y = clamp(y, (img.offsetHeight * (scale - 1)) / 2);
      img.style.transform =
        scale === 1 ? "" : `translate(${x}px,${y}px) scale(${scale})`;
      box.toggleAttribute("data-zoomed", scale > 1);
    }

    function tick() {
      const next =
        reduced.matches || Math.abs(target - scale) < 0.002
          ? target
          : scale + (target - scale) * 0.32;
      // Anchor the pixel under the pointer throughout the zoom animation.
      x = anchorX + (x - anchorX) * (next / scale);
      y = anchorY + (y - anchorY) * (next / scale);
      scale = next;
      paint();
      frame = scale === target ? 0 : win.requestAnimationFrame(tick);
    }

    function wheel(e) {
      if (drag || e.ctrlKey || e.metaKey || !e.deltaY || !img.naturalWidth)
        return;
      if (scale === 1 && target === 1 && e.deltaY > 0) return;
      e.preventDefault();
      const rect = box.getBoundingClientRect();
      anchorX = e.clientX - rect.left - rect.width / 2;
      anchorY = e.clientY - rect.top - rect.height / 2;
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 120 : 1;
      const zoom = target * Math.exp(-clamp(e.deltaY * unit, 160) * 0.00145);
      target = zoom < 1.001 ? 1 : Math.min(5, zoom);
      if (!frame) frame = win.requestAnimationFrame(tick);
    }

    zoom.current = (ratio) => {
      if (drag || !img.naturalWidth) return;
      anchorX = anchorY = 0;
      target = ratio ? Math.min(5, Math.max(1, target * ratio)) : 1;
      if (!frame) frame = win.requestAnimationFrame(tick);
    };

    function down(e) {
      if (drag || e.button !== 0 || !e.isPrimary || scale <= 1) return;
      e.preventDefault();
      win.cancelAnimationFrame(frame);
      frame = 0;
      target = scale;
      img.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      box.setAttribute("data-dragging", "");
    }
    function move(e) {
      if (drag?.id !== e.pointerId) return;
      if (e.pointerType === "mouse" && !(e.buttons & 1)) return end(e);
      x += e.clientX - drag.x;
      y += e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      paint();
    }
    function end(e) {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      box.removeAttribute("data-dragging");
      if (img.hasPointerCapture(e.pointerId))
        img.releasePointerCapture(e.pointerId);
    }

    paint();
    const observer = new win.ResizeObserver(() => {
      if (img.offsetWidth && img.offsetHeight) paint();
    });
    observer.observe(img);
    img.addEventListener("wheel", wheel, { passive: false });
    const listeners = {
      pointerdown: down,
      pointermove: move,
      pointerup: end,
      pointercancel: end,
      lostpointercapture: end,
    };
    for (const [type, fn] of Object.entries(listeners))
      img.addEventListener(type, fn);
    return () => {
      zoom.current = null;
      win.cancelAnimationFrame(frame);
      observer.disconnect();
      img.removeEventListener("wheel", wheel);
      for (const [type, fn] of Object.entries(listeners))
        img.removeEventListener(type, fn);
      box.removeAttribute("data-dragging");
    };
  }, [photo]);

  return (
    <>
      <div className="photo-viewer">
        <img ref={image} src={photo} alt="등록할 문제" draggable={false} />
      </div>
      <div className="photo-zoom" role="group" aria-label="사진 크기">
        <button type="button" onClick={() => zoom.current(1 / 1.5)}>축소</button>
        <button type="button" onClick={() => zoom.current(0)}>원래 크기</button>
        <button type="button" onClick={() => zoom.current(1.5)}>확대</button>
      </div>
    </>
  );
}
