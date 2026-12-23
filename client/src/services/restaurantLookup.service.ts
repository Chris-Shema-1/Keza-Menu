import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL;

export interface PublicRestaurant {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  currency: string;
  address: string | null;
}

/** Public restaurant lookup — no auth; used by LoginPage and the customer
 *  landing flow to render the restaurant's identity before the user submits
 *  credentials or opens the menu. */
export async function fetchPublicRestaurant(slug: string) {
  const res = await axios.get<{ restaurant: PublicRestaurant }>(
    `${API_URL}/api/public/restaurants/${encodeURIComponent(slug)}`,
  );
  return res.data.restaurant;
}
