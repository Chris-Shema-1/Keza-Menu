import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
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
        ? err.response?.data?.message ?? "Unable to add restaurant"
        : "Unable to add restaurant";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    const absoluteLoginUrl = `${window.location.origin}${created.loginUrl}`;
    return (
      <div className="admin-page">
        <header className="admin-page-header">
          <div>
            <Link to="/admin/restaurants" className="admin-back">
              <ArrowLeft size={13} /> Restaurants
            </Link>
            <h1>{created.restaurant.name} is live</h1>
          </div>
        </header>

        <div className="admin-created">
          <dl>
            <dt>URL</dt>
            <dd>
              <span className="slug-token">
                <span className="slug-prefix">/r/</span>
                <span className="slug-body">{created.restaurant.slug}</span>
              </span>
            </dd>
            <dt>Manager</dt>
            <dd>
              {created.manager.name} &lt;{created.manager.email}&gt;
            </dd>
            <dt>Sign-in page</dt>
            <dd>
              <a href={absoluteLoginUrl} target="_blank" rel="noreferrer">
                {absoluteLoginUrl}
              </a>
            </dd>
          </dl>

          <p className="admin-created-note">
            Share the sign-in page and the password you set with the manager.
            The password is not shown again
          </p>

          <div className="admin-form-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setCreated(null)}
            >
              Add another
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate("/admin/restaurants")}
            >
              Back to list
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <header className="admin-page-header">
        <div>
          <Link to="/admin/restaurants" className="admin-back">
            <ArrowLeft size={13} /> Restaurants
          </Link>
          <h1>Add restaurant</h1>
          <p>Create the restaurant and its first manager in the same step</p>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="admin-form">
        <div className="admin-form-group">
          <Input
            label="Restaurant name"
            value={restaurantName}
            onChange={(e) => setRestaurantName(e.target.value)}
            required
            minLength={2}
          />
          <Input
            label="URL"
            placeholder="Generated from the name"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          <Input
            label="Contact email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Input
            label="Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <Input
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="admin-form-divider">Initial manager</div>

        <div className="admin-form-group">
          <Input
            label="Name"
            value={managerName}
            onChange={(e) => setManagerName(e.target.value)}
            required
          />
          <Input
            label="Email"
            type="email"
            value={managerEmail}
            onChange={(e) => setManagerEmail(e.target.value)}
            required
          />
          <Input
            label="Temporary password"
            type="password"
            value={managerPassword}
            onChange={(e) => setManagerPassword(e.target.value)}
            required
            minLength={10}
            placeholder="At least 10 characters"
          />
        </div>

        {error && <div className="form-alert">{error}</div>}

        <div className="admin-form-actions">
          <Link to="/admin/restaurants" className="btn btn-ghost">
            Cancel
          </Link>
          <Button type="submit" loading={submitting}>
            Add restaurant
          </Button>
        </div>
      </form>
    </div>
  );
}
