import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LayoutDashboard, Store, LogOut, Shield, Menu, X } from "lucide-react";

import { useAdminAuth } from "../../contexts/AdminAuthContext";

export default function AdminLayout() {
  const { admin, logout } = useAdminAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/admin/login", { replace: true });
  }

  return (
    <div className="manager-shell">
      <aside
        className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}
        aria-label="Platform admin navigation"
      >
        <button
          type="button"
          className="sidebar-close"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
        >
          <X size={18} />
        </button>

        <div className="sidebar-brand">
          <div className="brand-mark"><Shield size={16} /></div>
          <span>Keza-Menu Platform</span>
        </div>

        <nav className="sidebar-nav">
          <NavLink to="/admin" end className="sidebar-link" onClick={() => setSidebarOpen(false)}>
            <LayoutDashboard size={16} /> Overview
          </NavLink>
          <NavLink to="/admin/restaurants" className="sidebar-link" onClick={() => setSidebarOpen(false)}>
            <Store size={16} /> Restaurants
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="sidebar-user-name">{admin?.name}</span>
            <span className="sidebar-user-role">Platform Admin</span>
          </div>
          <button type="button" className="sidebar-link sidebar-logout" onClick={handleLogout}>
            <LogOut size={16} /> Log out
          </button>
        </div>
      </aside>

      <div className="manager-main">
        <header className="topbar">
          <button
            type="button"
            className="topbar-menu"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={18} />
          </button>
          <div className="topbar-title">Platform</div>
          <div className="topbar-actions">
            <span className="topbar-pill">
              <Shield size={13} /> {admin?.email}
            </span>
          </div>
        </header>

        <main className="manager-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
