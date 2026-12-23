import { api } from "./api";
import type {
  ItemType,
  ManagerCategory,
  ManagerMenuItem,
  ManagerStaff,
  ManagerTable,
  OverviewResponse,
} from "../types/management";

// ---------- Overview ----------
export async function fetchOverview() {
  const res = await api.get<OverviewResponse>("/api/manager/overview");
  return res.data;
}

// ---------- Categories ----------
export async function fetchCategories(includeItemCount = false) {
  const res = await api.get<{ categories: ManagerCategory[] }>(
    "/api/categories",
    { params: { includeItemCount: includeItemCount ? "true" : undefined } },
  );
  return res.data.categories;
}

export async function createCategory(input: {
  name: string;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}) {
  const res = await api.post<{ category: ManagerCategory }>(
    "/api/categories",
    input,
  );
  return res.data.category;
}

export async function updateCategory(
  id: string,
  input: Partial<Pick<ManagerCategory, "name" | "description" | "sortOrder" | "isActive">>,
) {
  const res = await api.patch<{ category: ManagerCategory }>(
    `/api/categories/${encodeURIComponent(id)}`,
    input,
  );
  return res.data.category;
}

export async function deleteCategory(id: string) {
  await api.delete(`/api/categories/${encodeURIComponent(id)}`);
}

// ---------- Menu items ----------
export interface MenuItemFilters {
  category?: string;
  available?: boolean;
  type?: ItemType;
  q?: string;
}

export async function fetchMenuItems(filters: MenuItemFilters = {}) {
  const params: Record<string, string> = {};
  if (filters.category) params.category = filters.category;
  if (filters.available !== undefined) params.available = String(filters.available);
  if (filters.type) params.type = filters.type;
  if (filters.q) params.q = filters.q;
  const res = await api.get<{ items: ManagerMenuItem[] }>(
    "/api/menu-items",
    { params },
  );
  return res.data.items;
}

export interface MenuItemInput {
  categoryId: string;
  name: string;
  description?: string | null;
  price: string;
  imageUrl?: string | null;
  type: ItemType;
  isAvailable?: boolean;
}

export async function createMenuItem(input: MenuItemInput) {
  const res = await api.post<{ item: ManagerMenuItem }>(
    "/api/menu-items",
    input,
  );
  return res.data.item;
}

export async function updateMenuItem(
  id: string,
  input: Partial<MenuItemInput>,
) {
  const res = await api.patch<{ item: ManagerMenuItem }>(
    `/api/menu-items/${encodeURIComponent(id)}`,
    input,
  );
  return res.data.item;
}

export async function deleteMenuItem(id: string) {
  await api.delete(`/api/menu-items/${encodeURIComponent(id)}`);
}

// ---------- Tables ----------
export async function fetchTables() {
  const res = await api.get<{ tables: ManagerTable[] }>("/api/tables");
  return res.data.tables;
}

export async function createTable(name: string) {
  const res = await api.post<{ table: ManagerTable }>("/api/tables", { name });
  return res.data.table;
}

export async function updateTable(
  id: string,
  input: { name?: string; isActive?: boolean },
) {
  const res = await api.patch<{ table: ManagerTable }>(
    `/api/tables/${encodeURIComponent(id)}`,
    input,
  );
  return res.data.table;
}

export async function deleteTable(id: string) {
  await api.delete(`/api/tables/${encodeURIComponent(id)}`);
}

export async function regenerateTableQr(id: string) {
  const res = await api.post<{ table: ManagerTable }>(
    `/api/tables/${encodeURIComponent(id)}/regenerate-qr`,
  );
  return res.data.table;
}

// ---------- Staff ----------
export async function fetchStaff() {
  const res = await api.get<{ staff: ManagerStaff[] }>("/api/staff");
  return res.data.staff;
}

export async function createStaff(input: {
  name: string;
  email: string;
  password: string;
  role: "WAITER" | "CHEF";
}) {
  const res = await api.post<{ staff: ManagerStaff }>("/api/staff", input);
  return res.data.staff;
}

export async function updateStaffStatus(id: string, isActive: boolean) {
  const res = await api.patch<{ staff: ManagerStaff }>(
    `/api/staff/${encodeURIComponent(id)}/status`,
    { isActive },
  );
  return res.data.staff;
}

export async function updateStaffRole(id: string, role: "WAITER" | "CHEF") {
  const res = await api.patch<{ staff: ManagerStaff }>(
    `/api/staff/${encodeURIComponent(id)}/role`,
    { role },
  );
  return res.data.staff;
}
