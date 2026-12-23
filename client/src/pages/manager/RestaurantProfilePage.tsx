import { useEffect, useState, type FormEvent } from "react";
import { Check, ImagePlus } from "lucide-react";

import PageHeader from "../../components/ui/PageHeader";
import Button from "../../components/ui/Button";
import { Input, Textarea } from "../../components/ui/Input";

import {
  restaurantService,
  type UpdateRestaurantPayload,
} from "../../services/restaurant.service";

import type { Restaurant } from "../../types/auth";

const emptyForm: UpdateRestaurantPayload = {
  name: "",
  email: "",
  phone: "",
  description: "",
  address: "",
  logoUrl: "",
  currency: "RWF",
};

export default function RestaurantProfilePage() {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [form, setForm] = useState<UpdateRestaurantPayload>(emptyForm);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    restaurantService
      .getMyRestaurant()
      .then((data) => {
        setRestaurant(data);

        setForm({
          name: data.name,
          email: data.email ?? "",
          phone: data.phone ?? "",
          description: data.description ?? "",
          address: data.address ?? "",
          logoUrl: data.logoUrl ?? "",
          currency: data.currency,
        });
      })
      .catch(() => {
        setError("Unable to load your restaurant profile.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  function updateField(
    field: keyof UpdateRestaurantPayload,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));

    setSuccess("");
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const updated = await restaurantService.updateMyRestaurant({
        name: form.name?.trim(),
        email: form.email?.trim() || null,
        phone: form.phone?.trim() || null,
        description: form.description?.trim() || null,
        address: form.address?.trim() || null,
        logoUrl: form.logoUrl?.trim() || null,
        currency: form.currency,
      });

      setRestaurant(updated);

      setForm({
        name: updated.name,
        email: updated.email ?? "",
        phone: updated.phone ?? "",
        description: updated.description ?? "",
        address: updated.address ?? "",
        logoUrl: updated.logoUrl ?? "",
        currency: updated.currency,
      });

      setSuccess("Restaurant profile saved successfully.");
    } catch {
      setError("Unable to save your changes. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="page-loading">Loading restaurant profile...</div>;
  }

  if (!restaurant) {
    return <div className="form-alert">{error || "Restaurant not found."}</div>;
  }

  return (
    <div>
      <PageHeader
        eyebrow="RESTAURANT SETTINGS"
        title="Restaurant profile"
        description="Manage the information your customers and team see about your restaurant."
      />

      <form className="profile-form" onSubmit={handleSubmit}>
        <section className="profile-section">
          <div className="profile-section-heading">
            <div>
              <h2>Restaurant identity</h2>
              <p>Your restaurant's name and public presentation.</p>
            </div>
          </div>

          <div className="logo-editor">
            <div className="logo-preview">
              {form.logoUrl ? (
                <img
                  src={form.logoUrl}
                  alt="Restaurant logo preview"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <ImagePlus size={27} strokeWidth={1.5} />
              )}
            </div>

            <div className="logo-description">
              <strong>Restaurant logo</strong>
              <p>
                Provide a public image URL for now. Image uploads will be
                introduced with persistent storage.
              </p>
            </div>
          </div>

          <div className="form-grid">
            <Input
              label="Restaurant name"
              name="name"
              value={form.name ?? ""}
              onChange={(e) => updateField("name", e.target.value)}
              required
              minLength={2}
              maxLength={100}
            />

            <Input
              label="Restaurant logo URL"
              name="logoUrl"
              type="url"
              placeholder="https://example.com/logo.png"
              value={form.logoUrl ?? ""}
              onChange={(e) => updateField("logoUrl", e.target.value)}
            />
          </div>

          <div className="readonly-info">
            <span>RESTAURANT SLUG</span>
            <strong>{restaurant.slug}</strong>
            <small>This identifier cannot be changed here.</small>
          </div>
        </section>

        <section className="profile-section">
          <div className="profile-section-heading">
            <div>
              <h2>About your restaurant</h2>
              <p>Help customers understand what makes your restaurant special.</p>
            </div>
          </div>

          <Textarea
            label="Description"
            name="description"
            rows={4}
            maxLength={1000}
            placeholder="Tell customers about your restaurant..."
            value={form.description ?? ""}
            onChange={(e) => updateField("description", e.target.value)}
          />
          <div className="character-count">
            {(form.description ?? "").length}/1000
          </div>
        </section>

        <section className="profile-section">
          <div className="profile-section-heading">
            <div>
              <h2>Contact information</h2>
              <p>How customers and partners can reach your restaurant.</p>
            </div>
          </div>

          <div className="form-grid">
            <Input
              label="Email address"
              name="email"
              type="email"
              value={form.email ?? ""}
              onChange={(e) => updateField("email", e.target.value)}
              placeholder="contact@restaurant.com"
            />

            <Input
              label="Phone number"
              name="phone"
              type="tel"
              value={form.phone ?? ""}
              onChange={(e) => updateField("phone", e.target.value)}
              placeholder="+250..."
            />
          </div>

          <Input
            label="Restaurant address"
            name="address"
            value={form.address ?? ""}
            onChange={(e) => updateField("address", e.target.value)}
            placeholder="Kigali, Rwanda"
            maxLength={300}
          />
        </section>

        <section className="profile-section">
          <div className="profile-section-heading">
            <div>
              <h2>Regional preferences</h2>
              <p>The currency used when displaying menu prices.</p>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="currency">Currency</label>
            <select
              id="currency"
              value={form.currency ?? "RWF"}
              onChange={(e) => updateField("currency", e.target.value)}
            >
              <option value="RWF">RWF — Rwandan Franc</option>
              <option value="USD">USD — US Dollar</option>
              <option value="EUR">EUR — Euro</option>
              <option value="KES">KES — Kenyan Shilling</option>
              <option value="UGX">UGX — Ugandan Shilling</option>
              <option value="TZS">TZS — Tanzanian Shilling</option>
            </select>
          </div>
        </section>

        {error && <div className="form-alert">{error}</div>}

        {success && (
          <div className="form-success">
            <Check size={17} />
            {success}
          </div>
        )}

        <div className="profile-save-bar">
          <span>Changes apply to your restaurant profile.</span>
          <Button type="submit" loading={saving}>
            Save changes
          </Button>
        </div>
      </form>
    </div>
  );
}
