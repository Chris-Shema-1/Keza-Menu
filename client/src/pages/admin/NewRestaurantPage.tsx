import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Check } from "lucide-react";
import axios from "axios";

import Button from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { adminApi } from "../../services/adminApi";

interface CreatedRestaurant {
  id: string;
  name: string;
  slug: string;
}
interface CreatedManager {
  id: string;
  email: string;
  name: string;
}
interface CreateResponse {
  restaurant: CreatedRestaurant;
  manager: CreatedManager;
  loginUrl: string;
}

export default function NewRestaurantPage() {
  const navigate = useNavigate();

  const [restaurantName, setRestaurantName] = useState("");
  const [slug, setSlug] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [managerName, setManagerName] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [managerPassword, setManagerPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreateResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await adminApi.post<CreateResponse>("/api/admin/restaurants", {
        restaurantName: restaurantName.trim(),
        slug: slug.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        description: description.trim() || undefined,
        managerName: managerName.trim(),
        managerEmail: managerEmail.trim().toLowerCase(),
        managerPassword,
      });
      setCreated(res.data);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data?.message ?? "Unable to create restaurant.")
        : "Unable to create restaurant.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <div className="dashboard-page">
        <header className="page-header">
          <div>
            <span className="eyebrow">PLATFORM</span>
            <h1>Restaurant created</h1>
          </div>
        </header>

        <div className="panel">
          <div className="success-callout">
            <Check size={16} /> {created.restaurant.name} is live.
          </div>
          <dl className="definition-list">
            <dt>Restaurant</dt><dd>{created.restaurant.name}</dd>
            <dt>Slug</dt><dd><code>{created.restaurant.slug}</code></dd>
            <dt>Manager</dt><dd>{created.manager.name} &lt;{created.manager.email}&gt;</dd>
            <dt>Login URL</dt>
            <dd>
              <a
                href={`${window.location.origin}${created.loginUrl}`}
                target="_blank"
                rel="noreferrer"
              >
                {window.location.origin}{created.loginUrl}
              </a>
            </dd>
          </dl>
          <p className="muted">
            Share the login URL and the password you chose with the restaurant's manager.
            The password is not displayed again anywhere.
          </p>
          <div className="actions-row">
            <button type="button" className="btn btn-ghost" onClick={() => setCreated(null)}>
              Create another
            </button>
            <button type="button" className="btn btn-primary" onClick={() => navigate("/admin/restaurants")}>
              Back to list
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">PLATFORM</span>
          <Link to="/admin/restaurants" className="back-link">
            <ArrowLeft size={14} /> Restaurants
          </Link>
          <h1>New restaurant</h1>
          <p className="page-sub">
            Create the restaurant and its first manager in one step.
          </p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="panel form-grid">
        <h2 className="form-section">Restaurant</h2>
        <Input label="Name" value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} required minLength={2} />
        <Input label="Slug (optional)" placeholder="auto-generated from the name" value={slug} onChange={(e) => setSlug(e.target.value)} />
        <Input label="Contact email (optional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input label="Address (optional)" value={address} onChange={(e) => setAddress(e.target.value)} />
        <Input label="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />

        <h2 className="form-section">Initial manager</h2>
        <Input label="Manager name" value={managerName} onChange={(e) => setManagerName(e.target.value)} required />
        <Input label="Manager email" type="email" value={managerEmail} onChange={(e) => setManagerEmail(e.target.value)} required />
        <Input
          label="Temporary password"
          type="password"
          value={managerPassword}
          onChange={(e) => setManagerPassword(e.target.value)}
          required
          minLength={10}
          placeholder="At least 10 characters"
        />

        {error && <div className="form-alert">{error}</div>}

        <div className="actions-row">
          <Link to="/admin/restaurants" className="btn btn-ghost">Cancel</Link>
          <Button type="submit" loading={submitting}>Create restaurant</Button>
        </div>
      </form>
    </div>
  );
}
