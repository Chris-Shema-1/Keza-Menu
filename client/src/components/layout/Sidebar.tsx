import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Store,
  Utensils,
  Layers,
  Table2,
  Users,
  Settings,
  LogOut,
  Wallet,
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
    { label: "Menu", path: `${basePath}/menu`, icon: Utensils },
    { label: "Categories", path: `${basePath}/categories`, icon: Layers },
    { label: "Tables & QR", path: `${basePath}/tables`, icon: Table2 },
    { label: "Staff", path: `${basePath}/staff`, icon: Users },
    { label: "Restaurant profile", path: `${basePath}/profile`, icon: Store },
    { label: "Billing", path: `${basePath}/billing`, icon: Wallet },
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
          {navigation.map(({ label, path, icon: Icon, end }) => (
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
