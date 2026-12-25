import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";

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

  if (loading) return <div className="screen-loader">Loading</div>;
  if (admin) return <Navigate to="/admin" replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email.trim().toLowerCase(), password);
      navigate("/admin", { replace: true });
    } catch {
      setError("Invalid credentials");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="admin-login">
      <div className="admin-login-panel">
        <div className="admin-login-brand">Keza-Menu platform</div>

        <div className="admin-login-heading">
          <h1>Sign in</h1>
          <p>Operator access</p>
        </div>

        <form onSubmit={handleSubmit} className="admin-login-form">
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && <div className="form-alert">{error}</div>}
          <Button type="submit" loading={submitting}>
            Sign in <ArrowRight size={16} />
          </Button>
        </form>
      </div>
    </main>
  );
}
