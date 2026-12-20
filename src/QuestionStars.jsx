import React from "react";

export const starsCss = `
.question-stars{display:flex;align-items:center;width:fit-content;max-width:100%}
.question-stars span{display:grid;place-items:center;width:30px;min-width:0;height:34px;color:#79889b}
.question-stars svg{width:22px;max-width:100%;height:auto;fill:none;stroke:currentColor}
.question-stars .filled svg{fill:#ffbf36;stroke:#a86700}
`;

export default function QuestionStars({ value }) {
  const label = Number.isInteger(value) && value >= 1 && value <= 5
    ? `난이도 별 ${value}개`
    : "난이도 미평가";
  return (
    <div className="question-stars" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((rating) => (
        <span key={rating} className={rating <= value ? "filled" : undefined}>
          <svg aria-hidden="true" viewBox="0 0 24 24" strokeWidth="1.5" strokeLinejoin="round">
            <path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z" />
          </svg>
        </span>
      ))}
    </div>
  );
}
