import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Store } from "lucide-react";

import { useAuth } from "../../contexts/AuthContext";
import Button from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import {
  fetchPublicRestaurant,
  type PublicRestaurant,
} from "../../services/restaurantLookup.service";

export default function LoginPage() {
  const { user, restaurant, login, loading } = useAuth();
  const params = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const slug = (params.slug ?? "").toLowerCase();

  const [publicRestaurant, setPublicRestaurant] =
    useState<PublicRestaurant | null>(null);
  const [slugError, setSlugError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    setSlugError("");
    fetchPublicRestaurant(slug)
      .then((r) => setPublicRestaurant(r))
      .catch(() => {
        setPublicRestaurant(null);
        setSlugError("Restaurant not found.");
      });
  }, [slug]);

  if (loading) {
    return <div className="screen-loader">Loading...</div>;
  }

  // If already authenticated, go straight to the user's own dashboard.
  if (user && restaurant) {
    const target = `/r/${restaurant.slug}/${user.role.toLowerCase()}`;
    return <Navigate to={target} replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!slug) return;
    setError("");
    setSubmitting(true);

    try {
      const authed = await login(slug, email.trim(), password);
      navigate(`/r/${slug}/${authed.role.toLowerCase()}`, { replace: true });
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
            {publicRestaurant?.logoUrl ? (
              <img src={publicRestaurant.logoUrl} alt="" />
            ) : (
              <Store size={19} />
            )}
          </div>
          <span>{publicRestaurant?.name ?? "SmartMenu"}</span>
        </div>

        <div className="login-content">
          <span className="eyebrow">STAFF SIGN-IN</span>

          <h1>Welcome back.</h1>

          <p className="login-description">
            {publicRestaurant
              ? `Signing in to ${publicRestaurant.name}.`
              : "Signing in to your restaurant."}
          </p>

          {slugError && <div className="form-alert">{slugError}</div>}

          <form onSubmit={handleSubmit} className="login-form">
            <Input
              label="Email address"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="you@restaurant.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              disabled={!!slugError}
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
              disabled={!!slugError}
            />

            {error && <div className="form-alert">{error}</div>}

            <Button type="submit" loading={submitting} disabled={!!slugError}>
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
