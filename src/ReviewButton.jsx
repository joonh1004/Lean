import React, { useEffect, useRef } from "react";

export default function ReviewButton({ onClick, disabled, children }) {
  const pending = useRef(null);
  useEffect(() => () => clearTimeout(pending.current), []);

  function press(event) {
    if (pending.current !== null) return;
    const button = event.currentTarget;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClick();
      return;
    }
    button.classList.add("pull");
    pending.current = setTimeout(() => {
      pending.current = null;
      button.classList.remove("pull");
      if (button.getClientRects().length && !button.matches(":disabled")) onClick();
    }, 200);
  }

  return (
    <button type="button" className="main review-pull" disabled={disabled} onClick={press}>
      {children}
      {!disabled && (
        <span aria-hidden="true">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        </span>
      )}
    </button>
  );
}
