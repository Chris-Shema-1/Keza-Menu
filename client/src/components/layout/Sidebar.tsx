import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Store,
  Utensils,
  Table2,
  Users,
  Settings,
  LogOut,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";

const navigation = [
  { label: "Overview", path: "/manager", icon: LayoutDashboard },
  { label: "Restaurant profile", path: "/manager/profile", icon: Store },
  { label: "Menu", path: "/manager/menu", icon: Utensils },
  { label: "Tables", path: "/manager/tables", icon: Table2 },
  { label: "Staff", path: "/manager/staff", icon: Users },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function Sidebar({ open, onClose }: Props) {
  const { logout } = useAuth();

  return (
    <>
      {open && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={onClose}
        />
      )}

      <aside className={`manager-sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <Store size={19} />
          </div>
          <span>SmartMenu</span>
        </div>

        <div className="sidebar-label">WORKSPACE</div>

        <nav className="sidebar-navigation">
          {navigation.map(({ label, path, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/manager"}
              onClick={onClose}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? "active" : ""}`
              }
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {label === "Menu" || label === "Tables" || label === "Staff" ? (
                <span className="nav-coming-soon">Soon</span>
              ) : null}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <NavLink
            to="/manager/settings"
            className="sidebar-link"
            onClick={onClose}
          >
            <Settings size={18} />
            <span>Settings</span>
          </NavLink>

          <button
            className="sidebar-link logout-link"
            onClick={() => void logout()}
          >
            <LogOut size={18} />
            <span>Sign out</span>
          </button>

          <div className="sidebar-version">SMARTMENU · WORKSPACE</div>
        </div>
      </aside>
    </>
  );
}
