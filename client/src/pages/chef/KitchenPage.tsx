import { ChefHat } from "lucide-react";

export default function KitchenPage() {
  return (
    <div className="coming-soon">
      <span className="eyebrow">KITCHEN</span>
      <h1>
        <ChefHat
          size={28}
          strokeWidth={1.6}
          style={{ marginRight: 10, verticalAlign: "-4px" }}
        />
        Kitchen view
      </h1>
      <p>
        Live order queue, item preparation tracking and ready-to-serve signals
        arrive in the next phase. Your account is already set up and you can
        sign in here at any time.
      </p>
    </div>
  );
}
