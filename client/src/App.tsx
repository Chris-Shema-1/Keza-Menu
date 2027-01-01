import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";

import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { SocketProvider } from "./contexts/SocketContext";
import { AdminAuthProvider } from "./contexts/AdminAuthContext";
import ProtectedRoute from "./routes/ProtectedRoute";
import AdminProtectedRoute from "./routes/AdminProtectedRoute";

import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/manager/DashboardPage";
import RestaurantProfilePage from "./pages/manager/RestaurantProfilePage";
import MenuPage from "./pages/manager/MenuPage";
import CategoriesPage from "./pages/manager/CategoriesPage";
import TablesPage from "./pages/manager/TablesPage";
import StaffPage from "./pages/manager/StaffPage";
import BillingPage from "./pages/manager/BillingPage";
import PaymentsPage from "./pages/waiter/PaymentsPage";
import OrdersPage from "./pages/waiter/OrdersPage";
import KitchenPage from "./pages/chef/KitchenPage";
import CustomerPage from "./pages/customer/CustomerPage";
import AdminLoginPage from "./pages/admin/AdminLoginPage";
import AdminDashboardPage from "./pages/admin/AdminDashboardPage";
import AdminRestaurantsPage from "./pages/admin/AdminRestaurantsPage";
import NewRestaurantPage from "./pages/admin/NewRestaurantPage";

import ManagerLayout from "./components/layout/ManagerLayout";
import WaiterLayout from "./components/layout/WaiterLayout";
import ChefLayout from "./components/layout/ChefLayout";
import AdminLayout from "./components/layout/AdminLayout";

function UnauthorizedPage() {
  const { restaurant } = useAuth();
  const to = restaurant ? `/r/${restaurant.slug}/login` : "/";
  return (
    <div className="screen-loader">
      <h2>Access denied</h2>
      <p>You do not have permission to open this page.</p>
      <p>
        <a href={to}>Return to sign in</a>
      </p>
    </div>
  );
}

function ComingSoonPage({ title }: { title: string }) {
  return (
    <div className="coming-soon">
      <span className="eyebrow">WORKSPACE</span>
      <h1>{title}</h1>
      <p>This section will be available in an upcoming SmartMenu phase.</p>
    </div>
  );
}

/** Root landing: if already authenticated, bounce to the user's role dashboard.
 *  Otherwise ask for a restaurant slug. */
function RootLanding() {
  const { user, restaurant, loading } = useAuth();

  if (loading) return <div className="screen-loader">Loading…</div>;

  if (user && restaurant) {
    return (
      <Navigate
        to={`/r/${restaurant.slug}/${user.role.toLowerCase()}`}
        replace
      />
    );
  }

  return (
    <main className="root-landing">
      <h1>SmartMenu</h1>
      <p>
        To sign in, open your restaurant-specific URL
        (<code>/r/your-restaurant/login</code>). Customers reach the menu by
        scanning the QR code on their table.
      </p>
    </main>
  );
}

function SlugRedirect({ to }: { to: "login" | "manager" | "waiter" | "chef" }) {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={`/r/${slug}/${to}`} replace />;
}

function App() {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
      <AuthProvider>
        <SocketProvider>
        <Routes>
          {/* Platform admin */}
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route element={<AdminProtectedRoute />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboardPage />} />
              <Route path="restaurants" element={<AdminRestaurantsPage />} />
              <Route path="restaurants/new" element={<NewRestaurantPage />} />
            </Route>
          </Route>

          {/* Public customer QR access */}
          <Route path="/r/:slug/t/:qrToken" element={<CustomerPage />} />

          {/* Staff login per restaurant */}
          <Route path="/r/:slug/login" element={<LoginPage />} />

          {/* Legacy /login redirects to /r/:slug/login once slug is known;
              without a slug just show the root landing. */}
          <Route path="/login" element={<RootLanding />} />

          {/* Manager */}
          <Route element={<ProtectedRoute allowedRoles={["MANAGER"]} />}>
            <Route path="/r/:slug/manager" element={<ManagerLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="profile" element={<RestaurantProfilePage />} />
              <Route path="menu" element={<MenuPage />} />
              <Route path="categories" element={<CategoriesPage />} />
              <Route path="tables" element={<TablesPage />} />
              <Route path="staff" element={<StaffPage />} />
              <Route path="billing" element={<BillingPage />} />
              <Route path="settings" element={<ComingSoonPage title="Settings" />} />
            </Route>
          </Route>

          {/* Waiter */}
          <Route element={<ProtectedRoute allowedRoles={["WAITER", "MANAGER"]} />}>
            <Route path="/r/:slug/waiter" element={<WaiterLayout />}>
              <Route index element={<OrdersPage />} />
              <Route path="payments" element={<PaymentsPage />} />
            </Route>
          </Route>

          {/* Chef */}
          <Route element={<ProtectedRoute allowedRoles={["CHEF", "MANAGER"]} />}>
            <Route path="/r/:slug/chef" element={<ChefLayout />}>
              <Route index element={<KitchenPage />} />
            </Route>
          </Route>

          {/* Bare /r/:slug -> /r/:slug/login. If a session exists, LoginPage bounces
              the user to their actual role dashboard. */}
          <Route path="/r/:slug" element={<SlugRedirect to="login" />} />

          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          <Route path="/" element={<RootLanding />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </SocketProvider>
      </AuthProvider>
      </AdminAuthProvider>
    </BrowserRouter>
  );
}

export default App;
