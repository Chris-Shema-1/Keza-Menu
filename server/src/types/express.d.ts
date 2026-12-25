export {};

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        restaurantId: string;
        role: "MANAGER" | "WAITER" | "CHEF" | "SUPER_ADMIN";
      };
    }
  }
}
