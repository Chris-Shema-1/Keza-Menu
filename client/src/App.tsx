import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthProvider } from "./contexts/AuthContext";
import ProtectedRoute from "./routes/ProtectedRoute";

import LoginPage from "./pages/auth/LoginPage";
import DashboardPage from "./pages/manager/DashboardPage";
import RestaurantProfilePage from "./pages/manager/RestaurantProfilePage";

import ManagerLayout from "./components/layout/ManagerLayout";

function UnauthorizedPage() {
  return (
    <div className="screen-loader">
      <h2>Access denied</h2>
      <p>You do not have permission to access this page.</p>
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

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<ProtectedRoute allowedRoles={["MANAGER"]} />}>
            <Route path="/manager" element={<ManagerLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="profile" element={<RestaurantProfilePage />} />

              <Route
                path="menu"
                element={<ComingSoonPage title="Menu management" />}
              />

              <Route
                path="tables"
                element={<ComingSoonPage title="Table management" />}
              />

              <Route
                path="staff"
                element={<ComingSoonPage title="Staff management" />}
              />

              <Route
                path="settings"
                element={<ComingSoonPage title="Settings" />}
              />
            </Route>
          </Route>

          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          <Route path="/" element={<Navigate to="/manager" replace />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
