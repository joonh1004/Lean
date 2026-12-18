import React from "react";

export const starsCss = `
.question-stars{display:flex;align-items:center;width:fit-content;max-width:100%}
.question-stars button{display:grid;place-items:center;width:36px;min-width:0;height:40px;padding:0;border:0;border-radius:8px;background:transparent;color:#79889b}
.question-stars svg{width:22px;max-width:100%;height:auto;fill:none;stroke:currentColor}
.question-stars .filled svg{fill:#ffbf36;stroke:#a86700}
.question-stars button:enabled:hover{background:#fff4d7}
.question-stars button:focus-visible{outline:2px solid #305581;outline-offset:-2px}
@media(max-width:760px),(pointer:coarse){.question-stars button{width:44px;height:44px}}
`;

export default function QuestionStars({ value, onChange }) {
  return (
    <div className="question-stars" role="group" aria-label="난이도">
      {[1, 2, 3, 4, 5].map((rating) => (
        <button
          key={rating}
          type="button"
          aria-label={`별 ${rating}개`}
          aria-pressed={value === rating}
          className={rating <= value ? "filled" : undefined}
          onClick={() => onChange(value === rating ? null : rating)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" strokeWidth="1.5" strokeLinejoin="round">
            <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
          </svg>
        </button>
      ))}
    </div>
  );
}
