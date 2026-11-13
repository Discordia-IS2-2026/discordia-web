/** Public Billing contracts. Amounts are integer minor units, never floating point. */
export interface PremiumPlan {
  id: string;
  code: string;
  name: string;
  amountMinor: string;
  currency: string;
  frequency: number;
  interval: 'MONTHS' | 'DAYS';
}

export type PremiumSubscriptionStatus =
  | 'CREATING'
  | 'PENDING'
  | 'RECONCILIATION_REQUIRED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'CANCELED'
  | 'EXPIRED'
  | 'FAILED';

export type PremiumRenewalStatus = 'ENABLED' | 'PAUSED' | 'CANCELED' | 'UNKNOWN';

export interface PremiumCancellation {
  id: string;
  status: 'PENDING_VERIFICATION' | 'CONFIRMED' | 'FAILED' | 'REVIEW_REQUIRED';
  requestedAt: string;
  confirmedAt: string | null;
  lastErrorCode: string | null;
}

export interface PremiumSubscription {
  id: string;
  planId: string;
  status: PremiumSubscriptionStatus;
  providerStatus: string | null;
  checkoutUrl: string | null;
  amountMinor: string;
  currency: string;
  frequency: number;
  interval: PremiumPlan['interval'];
  lastErrorCode: string | null;
  createdAt: string;
  renewalStatus?: PremiumRenewalStatus;
  cancellation?: PremiumCancellation | null;
}

/** Paid coverage is independent of the subscription's renewal/provider status. */
export interface PremiumBenefits {
  active: boolean;
  validUntil: string | null;
}

export interface PremiumCancellationResult {
  subscriptionId: string;
  renewalStatus: PremiumRenewalStatus;
  cancellation: PremiumCancellation;
  premiumActive: boolean;
  validUntil: string | null;
}

export interface PublicPremiumBadge {
  userId: string;
  premium: boolean;
}

export interface StartCheckoutInput {
  planId: string;
  payerEmail: string;
}
