import React from "react";
import { useReducedMotion } from "motion/react";
import RotatingText from "./components/RotatingText";

// React Bits RotatingText (David Haz): public/react-bits-license.txt.
// A single controlled value changes only when this calendar cell changes.
export default function CalendarNumber({ value, digits = 2 }) {
  const reduced = useReducedMotion();
  return (
    <span className="calendar-number" style={{ width: digits + "ch" }}>
      {reduced ? value : (
        <RotatingText
          texts={[String(value)]}
          auto={false}
          splitBy="words"
          animatePresenceMode="sync"
          initial={{ x: "100%", opacity: 0 }}
          animate={{ x: "0%", opacity: 1 }}
          exit={{ x: "-100%", opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 0.68, 0.3, 1] }}
        />
      )}
    </span>
  );
}
