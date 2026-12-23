export type ShipmentStatus = "packed" | "shipped" | "delivered";

export type OrderState =
  | "pending"
  | "awaiting_payment"
  | "awaiting_purchase"
  | "awaiting_shipment"
  | ShipmentStatus
  | "cancelled";

export const SHIPMENT_LABEL: Record<ShipmentStatus, string> = {
  packed: "梱包済み",
  shipped: "発送済み",
  delivered: "到着済み",
};

export const ORDER_STATE_LABEL: Record<OrderState, string> = {
  pending: "承認待ち",
  awaiting_payment: "入金待ち",
  awaiting_purchase: "買い付け待ち",
  awaiting_shipment: "発送待ち",
  ...SHIPMENT_LABEL,
  cancelled: "取り消し",
};

export type OrderProgress = {
  paid_at: string | null;
  purchased_at: string | null;
  cancelled_at: string | null;
};

// listing_id が一意なので、API は orders / shipments を配列ではなく1件（無ければ null）で返す
export function orderState(listing: {
  orders: OrderProgress | null;
  shipments: { status: ShipmentStatus } | null;
}): OrderState {
  const { orders: order, shipments: shipment } = listing;
  if (!order) return "pending";
  if (order.cancelled_at) return "cancelled";
  if (shipment) return shipment.status;
  if (order.purchased_at) return "awaiting_shipment";
  if (order.paid_at) return "awaiting_purchase";
  return "awaiting_payment";
}

// 0008 の listings.fee_jpy と同じ計算。まだ登録していない価格の総額を出すときだけ使う
export const totalWithFee = (price: number) => price + Math.max(Math.floor(price / 10), 3000);

export const yen = (amount: number) => `¥${amount.toLocaleString()}`;
