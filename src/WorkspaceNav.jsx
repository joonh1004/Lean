import { WorkspaceLogo } from "./WorkspaceLogo";
import React from "react";
import { AccountButton } from "./Login.jsx";
import { memberName } from "./workspaceStorage.js";

const destinations = [
  ["today", "오늘", "M3 10 12 2l9 8v10H3Z", "M9 20v-6h6v6"],
  ["study", "시간표", "M3 3h18v18H3Z", "M3 9h18M3 15h18M9 3v18M15 3v18"],
  ["calendar", "캘린더", "M3 5h18v16H3ZM7 3v4M17 3v4", "M3 10h18M8 15h3"],
  ["archive", "아카이브", "M2 4h20v5H2ZM4 9v10h16V9Z", "M10 13h4"],
  ["quotes", "명언", "M4 6h6v7l-4 5H4l3-6H4ZM14 6h6v7l-4 5h-2l3-6h-3Z"],
  ["dashboard", "작업 대시보드", "M3 11h4v10H3ZM10 3h4v18h-4ZM17 8h4v13h-4Z"],
];

export default function WorkspaceNav({ view, isAdmin, disabled, navigate, inert, logo }) {
  return (
    <aside className="workspace-header" inert={inert}>
      <button className="brand" type="button" aria-label="홈" title="오늘" disabled={disabled}
        onClick={() => navigate("today")}>
        <WorkspaceLogo image={logo} />
      </button>
      <nav aria-label="주 메뉴">
        {destinations.map(([id, label, outline, detail]) => {
          if (!isAdmin && !["today", "calendar", "study"].includes(id)) return null;
          return (
            <button key={id} aria-label={label} title={label}
              aria-current={view === id ? "page" : undefined}
              disabled={disabled} onClick={() => navigate(id)}>
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d={outline} />
                {detail && <path className="nav-detail" d={detail} />}
              </svg>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
      <div className="sidebar-bottom">
        <span>{memberName}</span>
        <AccountButton className="avatar" />
      </div>
    </aside>
  );
}
