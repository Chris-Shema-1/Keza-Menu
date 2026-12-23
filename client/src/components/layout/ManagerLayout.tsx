import { useState } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

export default function ManagerLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="manager-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="manager-main">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />

        <main className="manager-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
