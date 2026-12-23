export type PaymentMethod = "CASH" | "MOBILE_MONEY" | "CARD" | "OTHER";

export type PaymentRequestStatus =
  | "PENDING"
  | "ACKNOWLEDGED"
  | "FULFILLED"
  | "CANCELLED";

export type SessionPaymentStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID";

export interface PaymentRequestListItem {
  id: string;
  sessionId: string;
  tableId: string;
  tableName: string;
  sessionStatus: string;
  sessionPaymentStatus: SessionPaymentStatus;
  amountDue: string;
  status: PaymentRequestStatus;
  acknowledgedAt: string | null;
  fulfilledAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

export interface ReceiptLine {
  orderItemId: string;
  orderId: string;
  orderNumber: number;
  name: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  status: string;
}

export interface Receipt {
  session: {
    id: string;
    status: string;
    paymentStatus: SessionPaymentStatus;
    openedAt: string;
    closedAt: string | null;
    paidAt: string | null;
  };
  table: { id: string; name: string };
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    currency: string;
  };
  lines: ReceiptLine[];
  subtotal: string;
  totalPaid: string;
  outstanding: string;
  currency: string;
  computedPaymentStatus: SessionPaymentStatus;
  payments: Array<{
    id: string;
    amount: string;
    method: PaymentMethod;
    confirmedAt: string;
  }>;
}

export interface MenuItemForGuest {
  id: string;
  name: string;
  description: string | null;
  price: string;
  type: "FOOD" | "DRINK" | "OTHER";
  imageUrl: string | null;
}

export interface MenuCategoryForGuest {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  items: MenuItemForGuest[];
}
