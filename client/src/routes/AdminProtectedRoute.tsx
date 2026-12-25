import { Navigate, Outlet } from "react-router-dom";

import { useAdminAuth } from "../contexts/AdminAuthContext";

export default function AdminProtectedRoute() {
  const { admin, loading } = useAdminAuth();
  if (loading) return <div className="screen-loader">Loading…</div>;
  if (!admin) return <Navigate to="/admin/login" replace />;
  return <Outlet />;
}
