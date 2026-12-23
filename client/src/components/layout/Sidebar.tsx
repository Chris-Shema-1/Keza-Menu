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

interface Props {
  open: boolean;
  onClose: () => void;
  basePath: string;
}

export default function Sidebar({ open, onClose, basePath }: Props) {
  const { logout, restaurant } = useAuth();

  const navigation = [
    { label: "Overview", path: `${basePath}`, icon: LayoutDashboard, end: true },
    { label: "Restaurant profile", path: `${basePath}/profile`, icon: Store },
    { label: "Menu", path: `${basePath}/menu`, icon: Utensils, soon: true },
    { label: "Tables", path: `${basePath}/tables`, icon: Table2, soon: true },
    { label: "Staff", path: `${basePath}/staff`, icon: Users, soon: true },
  ];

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
            {restaurant?.logoUrl ? (
              <img src={restaurant.logoUrl} alt="" />
            ) : (
              <Store size={19} />
            )}
          </div>
          <span>{restaurant?.name ?? "SmartMenu"}</span>
        </div>

        <div className="sidebar-label">WORKSPACE</div>

        <nav className="sidebar-navigation">
          {navigation.map(({ label, path, icon: Icon, end, soon }) => (
            <NavLink
              key={path}
              to={path}
              end={!!end}
              onClick={onClose}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? "active" : ""}`
              }
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {soon ? <span className="nav-coming-soon">Soon</span> : null}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <NavLink
            to={`${basePath}/settings`}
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
