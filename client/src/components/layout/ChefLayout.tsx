import { Outlet } from "react-router-dom";
import { ChefHat, LogOut } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import NotificationBell from "../ui/NotificationBell";

export default function ChefLayout() {
  const { user, restaurant, logout } = useAuth();

  return (
    <div className="chef-shell">
      <header className="chef-topbar">
        <div className="brand">
          <div className="brand-mark">
            <ChefHat size={19} />
          </div>
          <span>{restaurant?.name ?? "SmartMenu"} · Kitchen</span>
        </div>
        <div className="topbar-actions">
          <NotificationBell roleLabel="Chef" />
          <span className="topbar-user-details">
            <strong>{user?.name}</strong>
            <span>Chef</span>
          </span>
          <button
            className="icon-button"
            onClick={() => void logout()}
            aria-label="Sign out"
          >
            <LogOut size={19} />
          </button>
        </div>
      </header>
      <main className="chef-content">
        <Outlet />
      </main>
    </div>
  );
}
