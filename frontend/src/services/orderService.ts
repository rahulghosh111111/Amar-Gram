// src/services/orderService.ts
import api from './api';
import { CartItem } from '../context/CartContext';

// ── Types ──────────────────────────────────────────────────────
export interface OrderAddress {
  firstName: string;
  lastName:  string;
  email:     string;
  phone?:    string;
  line1:     string;
  line2?:    string;
  city:      string;
  state:     string;
  zip:       string;
  country:   string;
}

// Only WHAT to buy is sent. The user comes from the login cookie and all
// prices/totals are computed by the server from the database.
export interface CreateOrderPayload {
  items:          { cactusId: number; quantity: number }[];
  address:        OrderAddress;
  paymentMethod:  'card' | 'paypal' | 'applepay' | 'googlepay';
  transactionId?: string;   // required for googlepay (UPI UTR)
}

export interface OrderCreatedResponse {
  id:            number;
  orderNumber:   string;
  status:        string;
  paymentStatus: string;
  total:         number;
}

export interface OrderItem {
  cactusId:    number;
  quantity:    number;
  unitPrice:   number;
  name:        string;
  thumbnailUrl: string | null;
}

export interface Order {
  id:            number;
  userId:        string;
  status:        string;
  subtotal:      number;
  shipping:      number;
  tax:           number;
  total:         number;
  paymentMethod: string;
  promoCode:     string | null;
  discountAmount:number;
  createdAt:     string;
  firstName:     string;
  lastName:      string;
  email:         string;
  phone:         string | null;
  addressLine1:  string;
  addressLine2:  string | null;
  city:          string;
  state:         string;
  zip:           string;
  country:       string;
  items:         OrderItem[];
}

// ── Helpers ────────────────────────────────────────────────────

/** Convert CartItems to the API items format */
export function cartItemsToPayload(
  items: CartItem[],
): CreateOrderPayload['items'] {
  return items.map((item) => ({
    cactusId: item.id,
    quantity: item.quantity,
  }));
}

// ── Service ────────────────────────────────────────────────────
export const orderService = {

  // ── POST /api/orders ──────────────────────────────────────
  create: (payload: CreateOrderPayload): Promise<OrderCreatedResponse> =>
    api
      .post<OrderCreatedResponse>('/api/orders', payload)
      .then((r) => r.data),

  // ── GET /api/orders (the logged-in user is taken from the cookie) ──
  getMine: (): Promise<Order[]> =>
    api
      .get<Order[]>('/api/orders', { withCredentials: true })
      .then((r) => r.data),

  // ── GET /api/orders/:id ───────────────────────────────────
  getById: (id: number): Promise<Order> =>
    api
      .get<Order>(`/api/orders/${id}`)
      .then((r) => r.data),
};
