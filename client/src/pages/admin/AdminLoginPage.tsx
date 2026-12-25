import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Shield } from "lucide-react";

import Button from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { useAdminAuth } from "../../contexts/AdminAuthContext";

export default function AdminLoginPage() {
  const { admin, loading, login } = useAdminAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (loading) return <div className="screen-loader">Loading…</div>;
  if (admin) return <Navigate to="/admin" replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email.trim().toLowerCase(), password);
      navigate("/admin", { replace: true });
    } catch {
      setError("Invalid credentials.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-brand">
          <div className="brand-mark"><Shield size={19} /></div>
          <span>Keza-Menu Platform</span>
        </div>
        <div className="login-content">
          <span className="eyebrow">PLATFORM ADMINISTRATION</span>
          <h1>Sign in to the platform.</h1>
          <p className="login-description">
            This console manages every restaurant on Keza-Menu.
          </p>

          <form onSubmit={handleSubmit} className="login-form">
            <Input
              label="Admin email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="admin@keza-menu.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {error && <div className="form-alert">{error}</div>}
            <Button type="submit" loading={submitting}>
              Sign in <ArrowRight size={17} />
            </Button>
          </form>
        </div>
        <p className="login-footer">KEZA-MENU · PLATFORM ADMIN</p>
      </section>

      <aside className="login-aside">
        <div className="login-aside-content">
          <span className="eyebrow">ONE PLATFORM · EVERY RESTAURANT</span>
          <h2>Add restaurants, assign managers, keep the platform tidy.</h2>
          <p>Deactivating a restaurant preserves its data; nothing is deleted.</p>
        </div>
        <span className="login-aside-footer">KEZA-MENU</span>
      </aside>
    </main>
  );
}
