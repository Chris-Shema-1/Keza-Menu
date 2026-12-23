export type UserRole = "MANAGER" | "WAITER" | "CHEF";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  restaurantId: string;
  isActive: boolean;
}

export interface AuthResponse {
  token?: string;
  accessToken?: string;
  user?: AuthUser;
}

export interface Restaurant {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  description: string | null;
  address: string | null;
  logoUrl: string | null;
  currency: string;
  createdAt: string;
  updatedAt: string;
}
