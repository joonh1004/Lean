import "./workspace-dashboard.css";
import React, { lazy, Suspense } from "react";

const LocalDashboard = __LEAN_LOCAL_DASHBOARD__
  ? lazy(() => import("./LocalWorkspaceMonitor.jsx"))
  : null;

export default function WorkspaceDashboard() {
  const local =
    LocalDashboard &&
    location.protocol === "http:" &&
    location.hostname === "127.0.0.1";
  return (
    <section
      className="workspace-dashboard"
      aria-labelledby="workspace-dashboard-heading"
    >
      <h1 id="workspace-dashboard-heading">작업 대시보드</h1>
      {local ? (
        <Suspense
          fallback={<p role="status">불러오는 중…</p>}
        >
          <LocalDashboard />
        </Suspense>
      ) : (
        <p>작업 상태는 로컬에서만 볼 수 있어요.</p>
      )}
    </section>
  );
}
