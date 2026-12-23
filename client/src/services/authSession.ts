import type { AuthUser } from "../types/auth";

let accessToken: string | null = null;
let currentUser: AuthUser | null = null;

let onUnauthorized: (() => void) | null = null;

export const authSession = {
  getToken() {
    return accessToken;
  },

  setToken(token: string | null) {
    accessToken = token;
  },

  getUser() {
    return currentUser;
  },

  setUser(user: AuthUser | null) {
    currentUser = user;
  },

  clear() {
    accessToken = null;
    currentUser = null;
  },

  setUnauthorizedHandler(handler: () => void) {
    onUnauthorized = handler;
  },

  notifyUnauthorized() {
    onUnauthorized?.();
  },
};
