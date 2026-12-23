export interface ManagerCategory {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  menuItemCount?: number;
}

export type ItemType = "FOOD" | "DRINK" | "OTHER";

export interface ManagerMenuItem {
  id: string;
  categoryId: string;
  categoryName: string | null;
  name: string;
  description: string | null;
  price: string;
  imageUrl: string | null;
  type: ItemType;
  isAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ManagerTable {
  id: string;
  name: string;
  qrToken: string;
  isActive: boolean;
  createdAt: string;
  customerPath: string;
  hasOpenSession: boolean;
  openSessionId: string | null;
}

export interface ManagerStaff {
  id: string;
  name: string;
  email: string;
  role: "MANAGER" | "WAITER" | "CHEF";
  isActive: boolean;
  createdAt: string;
}

export interface OverviewStats {
  totalCategories: number;
  totalMenuItems: number;
  availableMenuItems: number;
  unavailableMenuItems: number;
  totalTables: number;
  activeTables: number;
  totalStaff: number;
  staffByRole: Record<string, number>;
  openSessions: number;
  pendingPaymentRequests: number;
}

export interface OverviewResponse {
  restaurant: { id: string; name: string; currency: string };
  stats: OverviewStats;
  recentOrders: Array<{
    id: string;
    orderNumber: number;
    status: string;
    createdAt: string;
    tableName: string;
  }>;
}
