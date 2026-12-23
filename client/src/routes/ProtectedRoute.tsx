import { Navigate, Outlet, useParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import type { UserRole } from "../types/auth";

interface Props {
  allowedRoles?: UserRole[];
}

/** Protects a role-scoped section of the app AND enforces that the URL slug
 *  matches the authenticated user's restaurant. Changing the slug in the URL
 *  never grants access to another restaurant. */
export default function ProtectedRoute({ allowedRoles }: Props) {
  const { user, restaurant, loading } = useAuth();
  const params = useParams<{ slug?: string }>();
  const urlSlug = params.slug?.toLowerCase();

  if (loading) {
    return (
      <div className="screen-loader">
        <div className="loader-spinner" />
        <p>Preparing your workspace...</p>
      </div>
    );
  }

  if (!user) {
    const to = urlSlug ? `/r/${urlSlug}/login` : "/";
    return <Navigate to={to} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  // Tenant isolation: URL slug must match authenticated user's restaurant.
  if (urlSlug && restaurant && urlSlug !== restaurant.slug.toLowerCase()) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
}
