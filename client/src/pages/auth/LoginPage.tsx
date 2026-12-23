import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { ArrowRight, Store } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import Button from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";

export default function LoginPage() {
  const { user, login, loading } = useAuth();

  const [restaurantSlug, setRestaurantSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (loading) {
    return <div className="screen-loader">Loading...</div>;
  }

  if (user) {
    return <Navigate to="/manager" replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      await login(
        restaurantSlug.trim().toLowerCase(),
        email.trim(),
        password,
      );
    } catch {
      setError("Unable to sign in. Check your credentials and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-brand">
          <div className="brand-mark">
            <Store size={19} />
          </div>
          <span>SmartMenu</span>
        </div>

        <div className="login-content">
          <span className="eyebrow">MANAGEMENT PORTAL</span>

          <h1>Welcome back.</h1>

          <p className="login-description">
            Sign in to manage your restaurant and oversee your operations.
          </p>

          <form onSubmit={handleSubmit} className="login-form">
            <Input
              label="Restaurant"
              name="restaurantSlug"
              autoComplete="organization"
              placeholder="your-restaurant"
              value={restaurantSlug}
              onChange={(event) => setRestaurantSlug(event.target.value)}
              required
              minLength={2}
              maxLength={120}
            />

            <Input
              label="Email address"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="you@restaurant.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />

            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

            {error && <div className="form-alert">{error}</div>}

            <Button type="submit" loading={submitting}>
              Sign in <ArrowRight size={17} />
            </Button>
          </form>
        </div>

        <p className="login-footer">SMARTMENU · RESTAURANT MANAGEMENT</p>
      </section>

      <aside className="login-aside">
        <div className="login-aside-content">
          <span className="eyebrow">HOSPITALITY, REIMAGINED</span>
          <h2>Great dining begins with thoughtful operations.</h2>
          <p>
            One workspace for your menu, your team and every guest experience.
          </p>
        </div>
        <span className="login-aside-footer">SMARTMENU</span>
      </aside>
    </main>
  );
}
