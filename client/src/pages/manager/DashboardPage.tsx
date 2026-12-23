import { useEffect, useState } from "react";
import { ArrowUpRight, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { restaurantService } from "../../services/restaurant.service";
import type { Restaurant } from "../../types/auth";
import PageHeader from "../../components/ui/PageHeader";

export default function DashboardPage() {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    restaurantService
      .getMyRestaurant()
      .then(setRestaurant)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="YOUR WORKSPACE"
        title="Overview"
        description="A clear view of your restaurant management workspace."
      />

      <section className="welcome-section">
        <span className="eyebrow">RESTAURANT</span>

        <h2>
          {loading
            ? "Loading your restaurant..."
            : restaurant?.name ?? "Restaurant"}
        </h2>

        <p>
          {restaurant?.description ||
            "Your restaurant's operations start here."}
        </p>

        <Link to="/manager/profile" className="text-link">
          Manage restaurant profile <ArrowUpRight size={16} />
        </Link>
      </section>

      <section className="dashboard-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">GETTING STARTED</span>
            <h2>Set up your workspace</h2>
          </div>
        </div>

        <div className="setup-row">
          <div className="setup-icon">
            <Store size={20} />
          </div>

          <div className="setup-copy">
            <strong>Complete your restaurant profile</strong>
            <p>
              Add your restaurant details, contact information and description.
            </p>
          </div>

          <Link
            to="/manager/profile"
            className="setup-action"
            aria-label="Edit restaurant profile"
          >
            <ArrowUpRight size={19} />
          </Link>
        </div>
      </section>
    </div>
  );
}
