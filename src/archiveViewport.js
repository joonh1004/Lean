// The keyboard can pan the visual viewport without resizing the layout
// viewport. Keep the outer shell in that coordinate system and move only the
// inner scroller to reveal an editor, never all ancestors via scrollIntoView.
export function bindArchiveViewport(root) {
  const doc = root.ownerDocument;
  const frame = doc.defaultView.frameElement;
  const shell = frame?.closest(".lean-workspace");
  const win = frame?.ownerDocument.defaultView;
  const viewport = win?.visualViewport;
  if (!shell || !viewport) return;

  let raf = 0;
  let lastHeight = 0;
  let lastWidth = 0;
  let reveal = true;

  function revealEditor() {
    const field = doc.activeElement;
    if (!root.contains(field) || !field.matches("input,textarea,select")) return;
    const bounds = root.getBoundingClientRect();
    const rect = field.getBoundingClientRect();
    if (!bounds.height || !rect.height) return;
    const margin = 18;
    // Include the label and save action while editing registration metadata.
    // On a short split screen, prioritize the active field over the full row.
    const group = field.closest(".registration-fields");
    const label = field.closest("label")?.getBoundingClientRect();
    const save = group?.querySelector(".rating-save")?.getBoundingClientRect();
    const fits = (h) => h <= bounds.height - 2 * margin;
    const top = label && fits(label.height) ? label.top : rect.top;
    const bottom = save && fits(save.bottom - top) ? save.bottom : rect.bottom;
    if (top < bounds.top + margin || !fits(bottom - top)) {
      root.scrollTop += top - bounds.top - margin;
    } else if (bottom > bounds.bottom - margin) {
      root.scrollTop += bottom - bounds.bottom + margin;
    }
  }

  function clear() {
    shell.style.removeProperty("--archive-viewport");
    shell.style.removeProperty("--archive-top");
    shell.removeAttribute("data-archive-aligned");
    shell.removeAttribute("data-archive-compact");
  }

  function measure() {
    raf = 0;
    if (Math.abs(viewport.scale - 1) > 0.01) {
      clear();
      lastHeight = 0;
      return;
    }
    const height = Math.round(viewport.height);
    if (height <= 0 || !frame.getClientRects().length) return;
    const width = Math.round(viewport.width);
    // Fixed positioning already handles layout scroll. Adding scrollY here
    // would double-count the page movement made by the on-screen keyboard.
    const top = Math.max(0, Math.round(viewport.offsetTop));
    shell.toggleAttribute("data-archive-aligned", true);
    shell.style.setProperty("--archive-top", top + "px");
    if (height !== lastHeight || width !== lastWidth) {
      // Closing the keyboard must not pull the reader away from the question.
      if (height < lastHeight || width !== lastWidth) reveal = true;
      shell.style.setProperty("--archive-viewport", height + "px");
      shell.toggleAttribute("data-archive-compact", height < 500);
      lastHeight = height;
      lastWidth = width;
    }
    if (reveal) revealEditor();
    reveal = false;
  }

  function schedule() {
    if (!raf) raf = win.requestAnimationFrame(measure);
  }
  function onFocus() {
    reveal = true;
    schedule();
  }
  const events = [
    [viewport, "resize", schedule], [viewport, "scroll", schedule],
    [win, "resize", schedule], [win, "scroll", schedule],
    [win, "pageshow", onFocus], [doc, "focusin", onFocus],
  ];
  for (const [target, type, listener] of events) target.addEventListener(type, listener);
  // WebKit can finish the frame's layout after the top-level resize event.
  let frameHeight = root.clientHeight;
  const observer = new win.ResizeObserver(() => {
    const height = root.clientHeight;
    if (height > 0 && height < frameHeight) onFocus();
    frameHeight = height;
  });
  observer.observe(root);
  measure();
  return () => {
    observer.disconnect();
    win.cancelAnimationFrame(raf);
    for (const [target, type, listener] of events) target.removeEventListener(type, listener);
    clear();
  };
}
