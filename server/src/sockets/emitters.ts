import type { Server as IOServer } from "socket.io";

/**
 * Module-local reference, set once by server.ts once Socket.IO is constructed.
 * Keeping the setter in-module avoids a circular import between controllers and
 * server.ts.
 */
let io: IOServer | null = null;

export function registerIoInstance(instance: IOServer) {
  io = instance;
}

function requireIo(): IOServer {
  if (!io) throw new Error("Socket.IO instance not registered yet.");
  return io;
}

export function sessionRoom(sessionId: string) {
  return `session:${sessionId}`;
}

export function restaurantStaffRoom(restaurantId: string) {
  return `restaurant:${restaurantId}:staff`;
}

export function restaurantRoleRoom(restaurantId: string, role: string) {
  return `restaurant:${restaurantId}:${role.toLowerCase()}`;
}

export function emitToSession(sessionId: string, event: string, payload: unknown) {
  try {
    requireIo().to(sessionRoom(sessionId)).emit(event, payload);
  } catch (error) {
    console.warn("emitToSession failed:", error);
  }
}

export function emitToRestaurantStaff(
  restaurantId: string,
  event: string,
  payload: unknown,
) {
  try {
    requireIo().to(restaurantStaffRoom(restaurantId)).emit(event, payload);
  } catch (error) {
    console.warn("emitToRestaurantStaff failed:", error);
  }
}

export function userRoom(userId: string) {
  return `user:${userId}`;
}

export function emitToRestaurantRole(
  restaurantId: string,
  role: "MANAGER" | "WAITER" | "CHEF",
  event: string,
  payload: unknown,
) {
  try {
    requireIo().to(restaurantRoleRoom(restaurantId, role)).emit(event, payload);
  } catch (error) {
    console.warn("emitToRestaurantRole failed:", error);
  }
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  try {
    requireIo().to(userRoom(userId)).emit(event, payload);
  } catch (error) {
    console.warn("emitToUser failed:", error);
  }
}
