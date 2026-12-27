import React from "react";

export default function DateChevron({ previous = false }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
      <path d={previous ? "M10 4L6 8l4 4" : "M6 4l4 4-4 4"}
        fill="none" stroke="currentColor" strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
