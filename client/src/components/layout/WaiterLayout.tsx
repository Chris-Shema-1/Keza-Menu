import { useState } from "react";
import { NavLink, Outlet, useParams } from "react-router-dom";
import { Store, ClipboardList, Receipt, Bell, LogOut, Menu } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";

export default function WaiterLayout() {
  const { user, restaurant, logout } = useAuth();
  const params = useParams<{ slug: string }>();
  const basePath = `/r/${params.slug}/waiter`;
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const nav = [
    { to: `${basePath}`, label: "Orders", icon: ClipboardList, end: true },
    { to: `${basePath}/payments`, label: "Payments", icon: Receipt, end: true },
  ];

  const initials = user?.name
    ?.split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="manager-shell">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`manager-sidebar ${sidebarOpen ? "sidebar-open" : ""}`}
      >
        <div className="brand">
          <div className="brand-mark">
            {restaurant?.logoUrl ? (
              <img src={restaurant.logoUrl} alt="" />
            ) : (
              <Store size={19} />
            )}
          </div>
          <span>{restaurant?.name ?? "SmartMenu"}</span>
        </div>

        <div className="sidebar-label">SERVICE FLOOR</div>

        <nav className="sidebar-navigation">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={!!end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? "active" : ""}`
              }
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button
            className="sidebar-link logout-link"
            onClick={() => void logout()}
          >
            <LogOut size={18} />
            <span>Sign out</span>
          </button>
          <div className="sidebar-version">SMARTMENU · WAITER</div>
        </div>
      </aside>

      <div className="manager-main">
        <header className="manager-topbar">
          <button
            className="icon-button mobile-menu-button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={21} />
          </button>
          <div className="topbar-context">
            <span>SERVICE FLOOR</span>
          </div>
          <div className="topbar-actions">
            <button className="icon-button" aria-label="Notifications" disabled>
              <Bell size={19} />
            </button>
            <div className="topbar-user">
              <div className="avatar">{initials || "W"}</div>
              <div className="topbar-user-details">
                <strong>{user?.name}</strong>
                <span>Waiter</span>
              </div>
            </div>
          </div>
        </header>

        <main className="manager-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
