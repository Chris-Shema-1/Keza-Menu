import { api } from "./api";
import type { Restaurant } from "../types/auth";

export interface UpdateRestaurantPayload {
  name?: string;
  email?: string | null;
  phone?: string | null;
  description?: string | null;
  address?: string | null;
  logoUrl?: string | null;
  currency?: string;
}

interface RestaurantResponse {
  restaurant: Restaurant;
}

export const restaurantService = {
  async getMyRestaurant() {
    const response = await api.get<RestaurantResponse>("/api/restaurant/me");
    return response.data.restaurant;
  },

  async updateMyRestaurant(data: UpdateRestaurantPayload) {
    const response = await api.patch<RestaurantResponse>(
      "/api/restaurant/me",
      data,
    );
    return response.data.restaurant;
  },
};
