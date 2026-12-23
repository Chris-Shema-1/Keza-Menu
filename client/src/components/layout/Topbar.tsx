import { Menu, Bell } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";

interface Props {
  onMenuClick: () => void;
}

export default function Topbar({ onMenuClick }: Props) {
  const { user } = useAuth();

  const initials = user?.name
    ?.split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="manager-topbar">
      <button
        className="icon-button mobile-menu-button"
        onClick={onMenuClick}
        aria-label="Open navigation"
      >
        <Menu size={21} />
      </button>

      <div className="topbar-context">
        <span>MANAGEMENT WORKSPACE</span>
      </div>

      <div className="topbar-actions">
        <button className="icon-button" aria-label="Notifications" disabled>
          <Bell size={19} />
        </button>

        <div className="topbar-user">
          <div className="avatar">{initials || "M"}</div>
          <div className="topbar-user-details">
            <strong>{user?.name}</strong>
            <span>Manager</span>
          </div>
        </div>
      </div>
    </header>
  );
}
