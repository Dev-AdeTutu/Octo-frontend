import type { WebhookDelivery } from "./api";

/** Deliveries shown per page in the webhooks dashboard. */
export const DELIVERIES_PAGE_SIZE = 5;

/** Append a newly fetched page, dropping deliveries already in the list (by id). */
export function mergeDeliveries(
  existing: WebhookDelivery[],
  incoming: WebhookDelivery[],
): WebhookDelivery[] {
  const seen = new Set(existing.map((delivery) => delivery.id));
  const fresh = incoming.filter((delivery) => !seen.has(delivery.id));
  return fresh.length === 0 ? existing : [...existing, ...fresh];
}

/** True when a "Load more" page returned a full page and actually added deliveries. */
export function hasMoreDeliveries(
  previousCount: number,
  mergedCount: number,
  incomingCount: number,
  pageSize: number = DELIVERIES_PAGE_SIZE,
): boolean {
  return incomingCount >= pageSize && mergedCount > previousCount;
}

/** Initial delivery list state for one endpoint's "Load more" button. */
export function shouldShowLoadMore(
  shownCount: number,
  hasMore: boolean,
  loading: boolean,
): boolean {
  return hasMore && !loading && shownCount > 0;
}
