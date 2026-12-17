import { describe, expect, it } from "vitest";

import type { WebhookDelivery } from "./api";
import {
  DELIVERIES_PAGE_SIZE,
  hasMoreDeliveries,
  mergeDeliveries,
  shouldShowLoadMore,
} from "./webhookDeliveries";

function delivery(id: string): WebhookDelivery {
  return { id, event: "deposit.created", status: "delivered", createdAt: "2026-01-01T00:00:00Z" };
}

describe("webhookDeliveries", () => {
  it("appends new deliveries without duplicating existing ids", () => {
    const first = [delivery("a"), delivery("b")];
    const merged = mergeDeliveries(first, [delivery("b"), delivery("c")]);
    expect(merged.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("returns the same array when a page only repeats existing deliveries", () => {
    const existing = [delivery("a")];
    expect(mergeDeliveries(existing, [delivery("a")])).toBe(existing);
  });

  it("reports more pages only for a full page that added rows", () => {
    expect(hasMoreDeliveries(0, 5, 5)).toBe(true);
    expect(hasMoreDeliveries(5, 9, 4)).toBe(false);
    expect(hasMoreDeliveries(5, 5, 5)).toBe(false);
    expect(DELIVERIES_PAGE_SIZE).toBe(5);
  });

  it("shows Load more only when rows exist and no request is in flight", () => {
    expect(shouldShowLoadMore(5, true, false)).toBe(true);
    expect(shouldShowLoadMore(5, true, true)).toBe(false);
    expect(shouldShowLoadMore(0, true, false)).toBe(false);
  });
});
