import { useState } from "react";
import { Outlet, useParams } from "react-router-dom";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

export default function ManagerLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const params = useParams<{ slug: string }>();
  const basePath = `/r/${params.slug}/manager`;

  return (
    <div className="manager-shell">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        basePath={basePath}
      />

      <div className="manager-main">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />

        <main className="manager-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
