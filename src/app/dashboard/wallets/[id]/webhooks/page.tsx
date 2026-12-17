'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { WalletPageShell } from '@/components/dashboard/WalletPageShell';
import { PageSpinner } from '@/components/OctoSpinner';
import { useAuth } from '@/lib/useAuth';
import { useWallet } from '@/lib/useWallet';
import {
  listWebhooks,
  createWebhook,
  rotateWebhookSecret,
  deleteWebhook,
  sendWebhookTestEvent,
  updateWebhook,
  listWebhookDeliveries,
  errorMessage,
  type WebhookEndpoint,
  type WebhookDelivery,
} from '@/lib/api';
import {
  DELIVERIES_PAGE_SIZE,
  hasMoreDeliveries,
  mergeDeliveries,
  shouldShowLoadMore,
} from '@/lib/webhookDeliveries';

type LoadState = 'idle' | 'loading' | 'error' | 'ready';

type DeliveriesState = {
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  loaded: boolean;
  hasMore: boolean;
};

const INITIAL_DELIVERIES_STATE: DeliveriesState = {
  loading: false,
  loadingMore: false,
  error: null,
  loaded: false,
  hasMore: false,
};

function isValidHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

function maskSecret(secret: string): string {
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}${'•'.repeat(Math.max(8, secret.length - 8))}${secret.slice(-4)}`;
}

function formatDate(value: string | number | undefined): string {
  if (value === undefined || value === null) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [value]);

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function SecretReveal({ secret, onDismiss }: { secret: string; onDismiss: () => void }) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3">
      <p className="text-sm font-medium text-amber-900">
        Save this signing secret now. It will not be shown again.
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="flex-1 break-all rounded bg-white px-2 py-1 font-mono text-xs text-gray-900">
          {revealed ? secret : maskSecret(secret)}
        </code>
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          className="rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          {revealed ? 'Hide' : 'Reveal'}
        </button>
        <CopyButton value={secret} />
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="mt-2 text-xs font-medium text-amber-900 underline"
      >
        I have saved it
      </button>
    </div>
  );
}

function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  busy,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
        <p className="mt-2 text-sm text-gray-600">{description}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function WalletWebhooksPage() {
  const params = useParams<{ id: string }>();
  const walletId = params?.id;
  const { token, user, loading: authLoading } = useAuth();
  const { wallet } = useWallet(walletId ?? '');

  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newUrl, setNewUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);

  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [rotateError, setRotateError] = useState<string | null>(null);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testErrors, setTestErrors] = useState<Record<string, string | null>>({});

  const [updatingIds, setUpdatingIds] = useState<Record<string, boolean>>({});
  const [updateErrors, setUpdateErrors] = useState<Record<string, string | null>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftDescription, setDraftDescription] = useState('');

  const [pendingDelete, setPendingDelete] = useState<WebhookEndpoint | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [deliveries, setDeliveries] = useState<Record<string, WebhookDelivery[]>>({});
  const [deliveryStates, setDeliveryStates] = useState<Record<string, DeliveriesState>>({});

  const loadEndpoints = useCallback(async () => {
    if (!walletId || !token) return;
    setLoadState('loading');
    setLoadError(null);
    try {
      const result = await listWebhooks(token, walletId);
      setEndpoints(result);
      setLoadState('ready');
    } catch (err) {
      setLoadError(errorMessage(err, 'Failed to load webhook endpoints'));
      setLoadState('error');
    }
  }, [walletId, token]);

  useEffect(() => {
    void loadEndpoints();
  }, [loadEndpoints]);

  const setDeliveryState = useCallback(
    (endpointId: string, patch: Partial<DeliveriesState>) => {
      setDeliveryStates((prev) => ({
        ...prev,
        [endpointId]: { ...INITIAL_DELIVERIES_STATE, ...prev[endpointId], ...patch },
      }));
    },
    [],
  );

  const loadDeliveries = useCallback(
    async (endpointId: string, append = false) => {
      if (!walletId || !token) return;
      const existing = deliveries[endpointId] ?? [];
      setDeliveryState(endpointId, append ? { loadingMore: true, error: null } : { loading: true, error: null });
      try {
        const page = await listWebhookDeliveries(token, walletId, {
          endpointId,
          limit: DELIVERIES_PAGE_SIZE,
          offset: append ? existing.length : 0,
        });
        const merged = append ? mergeDeliveries(existing, page) : page;
        setDeliveries((prev) => ({ ...prev, [endpointId]: merged }));
        setDeliveryState(endpointId, {
          loading: false,
          loadingMore: false,
          error: null,
          loaded: true,
          hasMore: hasMoreDeliveries(existing.length, merged.length, page.length),
        });
      } catch (err) {
        setDeliveryState(endpointId, {
          loading: false,
          loadingMore: false,
          error: errorMessage(err, 'Recent deliveries are not available for this endpoint.'),
        });
      }
    },
    [walletId, token, deliveries, setDeliveryState],
  );

  const handleCreate = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!walletId || !token) return;
      const trimmed = newUrl.trim();
      if (!isValidHttpsUrl(trimmed)) {
        setCreateError('Enter a valid https:// URL.');
        return;
      }
      setCreating(true);
      setCreateError(null);
      setNewSecret(null);
      try {
        const created = await createWebhook(token, walletId, trimmed);
        setEndpoints((prev) => [...prev, created.webhook]);
        setNewSecret(created.secret);
        setNewUrl('');
      } catch (err) {
        setCreateError(errorMessage(err, 'Failed to create endpoint'));
      } finally {
        setCreating(false);
      }
    },
    [walletId, token, newUrl],
  );

  const handleRotate = useCallback(
    async (endpoint: WebhookEndpoint) => {
      if (!walletId || !token) return;
      setRotatingId(endpoint.id);
      setRotateError(null);
      setNewSecret(null);
      try {
        const rotated = await rotateWebhookSecret(token, walletId, endpoint.id);
        setNewSecret(rotated.secret);
      } catch (err) {
        setRotateError(errorMessage(err, 'Failed to rotate secret'));
      } finally {
        setRotatingId(null);
      }
    },
    [walletId, token],
  );

  const handleSendTestEvent = useCallback(
    async (endpoint: WebhookEndpoint) => {
      if (!walletId || !token) return;
      setTestingId(endpoint.id);
      setTestErrors((prev) => ({ ...prev, [endpoint.id]: null }));
      try {
        const delivery = await sendWebhookTestEvent(token, walletId, endpoint.id);
        setDeliveries((prev) => {
          const existing = prev[endpoint.id] ?? [];
          return {
            ...prev,
            [endpoint.id]: [delivery, ...existing.filter((item) => item.id !== delivery.id)],
          };
        });
        setDeliveryState(endpoint.id, { loaded: true, error: null });
      } catch (err) {
        setTestErrors((prev) => ({
          ...prev,
          [endpoint.id]: errorMessage(err, 'Failed to send test event'),
        }));
      } finally {
        setTestingId(null);
      }
    },
    [walletId, token, setDeliveryState],
  );

  const patchEndpoint = useCallback(
    async (
      endpoint: WebhookEndpoint,
      patch: { description?: string; active?: boolean },
    ): Promise<boolean> => {
      if (!walletId || !token) return false;
      const snapshot = endpoint;
      setUpdatingIds((prev) => ({ ...prev, [endpoint.id]: true }));
      setUpdateErrors((prev) => ({ ...prev, [endpoint.id]: null }));
      setEndpoints((prev) =>
        prev.map((item) => (item.id === endpoint.id ? { ...item, ...patch } : item)),
      );
      try {
        const updated = await updateWebhook(token, walletId, endpoint.id, patch);
        setEndpoints((prev) =>
          prev.map((item) => (item.id === endpoint.id ? { ...item, ...patch, ...updated } : item)),
        );
        return true;
      } catch (err) {
        setEndpoints((prev) =>
          prev.map((item) => (item.id === endpoint.id ? snapshot : item)),
        );
        setUpdateErrors((prev) => ({
          ...prev,
          [endpoint.id]: errorMessage(err, 'Failed to update endpoint'),
        }));
        return false;
      } finally {
        setUpdatingIds((prev) => ({ ...prev, [endpoint.id]: false }));
      }
    },
    [walletId, token],
  );

  const handleToggleActive = useCallback(
    (endpoint: WebhookEndpoint) => {
      const nextActive = endpoint.active === false;
      void patchEndpoint(endpoint, { active: nextActive });
    },
    [patchEndpoint],
  );

  const startEditDescription = useCallback((endpoint: WebhookEndpoint) => {
    setEditingId(endpoint.id);
    setDraftDescription(endpoint.description ?? '');
  }, []);

  const handleSaveDescription = useCallback(
    async (endpoint: WebhookEndpoint) => {
      const description = draftDescription.trim();
      const ok = await patchEndpoint(endpoint, { description });
      if (ok) {
        setEditingId((prev) => (prev === endpoint.id ? null : prev));
      }
    },
    [draftDescription, patchEndpoint],
  );

  const handleDelete = useCallback(async () => {
    if (!walletId || !token || !pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteWebhook(token, walletId, pendingDelete.id);
      setEndpoints((prev) => prev.filter((e) => e.id !== pendingDelete.id));
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(errorMessage(err, 'Failed to delete endpoint'));
    } finally {
      setDeleting(false);
    }
  }, [walletId, token, pendingDelete]);

  const sortedEndpoints = useMemo(
    () => [...endpoints].sort((a, b) => a.url.localeCompare(b.url)),
    [endpoints],
  );

  if (authLoading || !user) {
    return <PageSpinner />;
  }

  return (
    <WalletPageShell
      walletId={walletId ?? ''}
      walletName={wallet?.label ?? 'Master wallet'}
      section="Webhooks"
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Webhook endpoints</h2>
            <p className="mt-1 text-sm text-gray-600">
              Receive signed event notifications. Only https:// URLs are accepted.
            </p>
          </div>
          <Link
            href={`/dashboard/wallets/${walletId}/api`}
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            API settings
          </Link>
        </div>

        {newSecret && (
          <SecretReveal secret={newSecret} onDismiss={() => setNewSecret(null)} />
        )}

        <form onSubmit={handleCreate} className="rounded-lg border border-gray-200 bg-white p-4">
          <label htmlFor="webhook-url" className="block text-sm font-medium text-gray-900">
            Add endpoint
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id="webhook-url"
              type="url"
              inputMode="url"
              placeholder="https://example.com/webhooks/octo"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={creating || !newUrl.trim()}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {creating ? 'Adding…' : 'Add endpoint'}
            </button>
          </div>
          {createError && <p className="mt-2 text-sm text-red-600">{createError}</p>}
        </form>

        {rotateError && <p className="text-sm text-red-600">{rotateError}</p>}
        {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}

        {loadState === 'loading' && <p className="text-sm text-gray-600">Loading endpoints…</p>}
        {loadState === 'error' && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3">
            <p className="text-sm text-red-700">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadEndpoints()}
              className="mt-2 text-sm font-medium text-red-700 underline"
            >
              Retry
            </button>
          </div>
        )}

        {loadState === 'ready' && sortedEndpoints.length === 0 && (
          <p className="text-sm text-gray-600">No webhook endpoints yet.</p>
        )}

        {sortedEndpoints.length > 0 && (
          <ul className="space-y-3">
            {sortedEndpoints.map((endpoint) => {
              const endpointDeliveries = deliveries[endpoint.id] ?? [];
              const deliveryState = deliveryStates[endpoint.id] ?? INITIAL_DELIVERIES_STATE;
              return (
                <li
                  key={endpoint.id}
                  className="rounded-lg border border-gray-200 bg-white p-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <code className="break-all font-mono text-sm text-gray-900">
                        {endpoint.url}
                      </code>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                        <span>Created {formatDate(endpoint.createdAt)}</span>
                        {endpoint.active === false ? (
                          <span className="rounded-full border border-yellow-300 bg-yellow-50 px-2 py-0.5 font-medium text-yellow-800">
                            Paused
                          </span>
                        ) : (
                          <span className="rounded-full border border-green-300 bg-green-50 px-2 py-0.5 font-medium text-green-700">
                            Active
                          </span>
                        )}
                      </p>
                      {editingId === endpoint.id ? (
                        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                          <input
                            type="text"
                            value={draftDescription}
                            onChange={(e) => setDraftDescription(e.target.value)}
                            aria-label={`Description for ${endpoint.url}`}
                            placeholder="Endpoint description"
                            className="w-full rounded-md border border-gray-300 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 sm:w-64"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveDescription(endpoint)}
                              disabled={Boolean(updatingIds[endpoint.id])}
                              className="rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                              {updatingIds[endpoint.id] ? 'Saving…' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              disabled={Boolean(updatingIds[endpoint.id])}
                              className="rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1 flex items-center gap-2 text-xs text-gray-600">
                          <span>{endpoint.description || 'No description'}</span>
                          <button
                            type="button"
                            onClick={() => startEditDescription(endpoint)}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            Edit description
                          </button>
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(endpoint)}
                        disabled={Boolean(updatingIds[endpoint.id])}
                        className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {updatingIds[endpoint.id]
                          ? 'Saving…'
                          : endpoint.active === false
                            ? 'Resume'
                            : 'Pause'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendTestEvent(endpoint)}
                        disabled={testingId === endpoint.id}
                        className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {testingId === endpoint.id ? 'Sending…' : 'Send test event'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRotate(endpoint)}
                        disabled={rotatingId === endpoint.id}
                        className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {rotatingId === endpoint.id ? 'Rotating…' : 'Rotate secret'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(endpoint)}
                        className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 border-t border-gray-100 pt-3">
                    {updateErrors[endpoint.id] && (
                      <p className="mb-2 text-xs text-red-600">{updateErrors[endpoint.id]}</p>
                    )}
                    {testErrors[endpoint.id] && (
                      <p className="mb-2 text-xs text-red-600">{testErrors[endpoint.id]}</p>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-gray-700">Recent deliveries</span>
                      <button
                        type="button"
                        onClick={() => void loadDeliveries(endpoint.id)}
                        disabled={deliveryState.loading || deliveryState.loadingMore}
                        className="text-xs font-medium text-blue-600 hover:underline disabled:opacity-50"
                      >
                        {deliveryState.loading
                          ? 'Loading…'
                          : deliveryState.loaded
                            ? 'Reload'
                            : 'Load'}
                      </button>
                    </div>
                    {deliveryState.error && (
                      <p className="mt-1 text-xs text-red-600">{deliveryState.error}</p>
                    )}
                    {deliveryState.loaded && endpointDeliveries.length === 0 && (
                      <p className="mt-1 text-xs text-gray-500">No recent deliveries.</p>
                    )}
                    {endpointDeliveries.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {endpointDeliveries.map((delivery) => (
                          <li
                            key={delivery.id}
                            className="flex items-center justify-between text-xs text-gray-600"
                          >
                            <span>
                              {delivery.event ?? 'event'} · {formatDate(delivery.createdAt)}
                            </span>
                            <span
                              className={
                                delivery.status && /fail|error/i.test(delivery.status)
                                  ? 'font-medium text-red-600'
                                  : 'font-medium text-green-600'
                              }
                            >
                              {delivery.status ?? 'unknown'}
                              {typeof delivery.statusCode === 'number'
                                ? ` (${delivery.statusCode})`
                                : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {shouldShowLoadMore(
                      endpointDeliveries.length,
                      deliveryState.hasMore,
                      deliveryState.loading || deliveryState.loadingMore,
                    ) && (
                      <button
                        type="button"
                        onClick={() => void loadDeliveries(endpoint.id, true)}
                        disabled={deliveryState.loadingMore}
                        className="mt-2 text-xs font-medium text-blue-600 hover:underline disabled:opacity-50"
                      >
                        {deliveryState.loadingMore ? 'Loading…' : 'Load more'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {pendingDelete && (
        <ConfirmDialog
          title="Delete webhook endpoint"
          description={`Stop sending events to ${pendingDelete.url}? This cannot be undone.`}
          confirmLabel="Delete"
          onConfirm={() => void handleDelete()}
          onCancel={() => setPendingDelete(null)}
          busy={deleting}
        />
      )}
    </WalletPageShell>
  );
}
