/**
 * Billing seam. No provider is bundled: payments stay disabled until the owner confirms provider, markets, tax,
 * refund policy and terms (spec M11). A future adapter implements this, verifies the provider's webhook
 * signature over the RAW body, and returns normalised events for BillingService.applyEvent.
 */
export type BillingEventType =
  'GRANT_STARTED' | 'PAYMENT_FAILED' | 'PAYMENT_RECOVERED' | 'GRANT_CANCELLED' | 'GRANT_REFUNDED';

export interface BillingEvent {
  /** Provider's unique event id: the idempotency key. */
  eventId: string;
  type: BillingEventType;
  /** When it happened at the provider (not when we received it): the ordering key. */
  occurredAt: Date;
  /** Provider's id of the purchase or subscription. */
  externalRef: string;
  userId: string;
  plan: string;
  decisionId?: string | null;
  /** End of the paid period (cancellation) or of a one-off purchase window; null = open ended. */
  endsAt?: Date | null;
}

export interface BillingProvider {
  /** Throws on a bad signature; returns events only when the payload is authentic. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): BillingEvent[];
}
