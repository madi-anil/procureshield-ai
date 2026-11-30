import type { RiskLevel } from "./catalog";

export interface CartLineItem {
  id?: number;
  itemId: number;
  productId: number;
  productName: string;
  vendorName?: string;
  category?: string;
  billingCycle?: string;
  seatQuantity?: number;
  seats?: number;
  unitPrice?: number;
  pricePerSeat?: number;
  lineTotal?: number;
  subtotal?: number;
  aiRiskScore: number | null;
  aiRiskLevel?: RiskLevel | string | null;
  auditStatus?: string | null;
  highRiskItem?: boolean;
}

export interface BackendCartSummary {
  items?: CartLineItem[];
  totalItems?: number;
  totalSeats?: number;
  estimatedTotalCost?: number | null;
  totalEstimatedCost?: number | null;
  departmentId?: number | null;
  departmentName?: string | null;
  departmentRemainingBudget?: number | null;
  exceedsRemainingBudget?: boolean;
  highRiskWarning?: boolean;
  highestRiskScore?: number | null;
  highRiskProductIds?: number[];
}

export interface CartSummary {
  cartId?: number;
  itemCount?: number;
  totalItems?: number;
  totalSeats?: number;
  checkoutBlocked?: boolean;
  totalEstimatedCost: number;
  estimatedTotalCost?: number;
  exceedsRemainingBudget?: boolean;
  highRiskWarning?: boolean;
  warningMessage?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  departmentRemainingBudget?: number | null;
  highestRiskScore?: number | null;
  highRiskProductIds?: number[];
  items: CartLineItem[];
}

export interface AddCartItemPayload {
  productId: number;
  seat?: number;
}

export interface CheckoutOrderPayload {
  justification: string;
  contractEndDate: string;
}

export interface CheckoutOrderResponse {
  poId: number;
  poNumber: string;
  status: string;
  totalAmount: number;
  highestAiRiskScore?: number | null;
  requiresEscalation?: boolean;
  contractEndDate?: string;
}