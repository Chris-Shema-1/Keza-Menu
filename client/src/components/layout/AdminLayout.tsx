import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LayoutGrid, Store, LogOut, Menu } from "lucide-react";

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
    <div className="manager-shell admin-shell">
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`manager-sidebar ${sidebarOpen ? "sidebar-open" : ""}`}
        aria-label="Platform navigation"
      >
        <div className="brand">
          <span>Keza-Menu platform</span>
        </div>

        <nav className="sidebar-navigation">
          <NavLink
            to="/admin"
            end
            className={({ isActive }) =>
              `sidebar-link ${isActive ? "active" : ""}`
            }
            onClick={() => setSidebarOpen(false)}
          >
            <LayoutGrid size={16} strokeWidth={1.6} />
            <span>Overview</span>
          </NavLink>
          <NavLink
            to="/admin/restaurants"
            className={({ isActive }) =>
              `sidebar-link ${isActive ? "active" : ""}`
            }
            onClick={() => setSidebarOpen(false)}
          >
            <Store size={16} strokeWidth={1.6} />
            <span>Restaurants</span>
          </NavLink>
        </nav>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="sidebar-link logout-link"
            onClick={handleLogout}
          >
            <LogOut size={16} strokeWidth={1.6} />
            <span>Sign out</span>
          </button>
          <div className="admin-identity">
            <span className="admin-identity-email">
              {admin?.email}
            </span>
          </div>
        </div>
      </aside>

      <div className="manager-main">
        <header className="manager-topbar">
          <button
            type="button"
            className="icon-button mobile-menu-button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>
          <div />
          <div />
        </header>

        <main className="manager-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
