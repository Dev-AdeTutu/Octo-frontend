'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/useAuth';
import { useWallet } from '@/lib/useWallet';
import { errorMessage } from '@/lib/api';
import { classifyWebhookUrl } from '@/lib/webhookUrl';
import { PageSpinner } from '@/components/OctoSpinner';
import { CopyButton } from '@/components/CopyButton';
import { WalletPageShell } from '@/components/dashboard/WalletPageShell';
import { Modal, ConfirmModal } from '@/components/dashboard/Modal';
import { ActionButton, Empty, ErrorState, Panel, Stat } from '@/components/dashboard/WalletUI';
import {
  listWebhooks,
  createWebhook,
  rotateWebhookSecret,
  deleteWebhook,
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

function SecretReveal({ secret, onDismiss }: { secret: string; onDismiss: () => void }) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="rounded-xl border border-warning-border bg-warning-bg p-4">
      <p className="text-sm font-medium text-warning">
        Save this signing secret now. It will not be shown again.
      </p>
      <div className="mt-3 flex items-center gap-2">
        <code className="flex-1 break-all rounded-lg border border-border bg-surface-sunken px-3 py-2 font-mono text-xs text-foreground">
          {revealed ? secret : maskSecret(secret)}
        </code>
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-sunken"
        >
          {revealed ? 'Hide' : 'Reveal'}
        </button>
        <CopyButton value={secret} sensitive />
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="mt-3 text-xs font-medium text-warning underline"
      >
        I have saved it
      </button>
    </div>
  );
}

export default function WalletWebhooksPage() {
  const params = useParams<{ id: string }>();
  const walletId = params?.id ?? '';
  const { user, token, loading: authLoading } = useAuth();
  const { wallet } = useWallet(walletId);

  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newUrl, setNewUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);

  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [confirmingRotate, setConfirmingRotate] = useState<WebhookEndpoint | null>(null);
  const [rotatedSecret, setRotatedSecret] = useState<{ url: string; secret: string } | null>(
    null,
  );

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
    if (!token || !walletId) return;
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
  }, [token, walletId]);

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
    async (endpointId: string) => {
      if (!token || !walletId) return;
      setDeliveriesError(null);
      try {
        const result = await listWebhookDeliveries(token, walletId);
        const scoped = result.filter((d) => !d.endpointId || d.endpointId === endpointId);
        setDeliveries((prev) => ({ ...prev, [endpointId]: scoped }));
      } catch {
        setDeliveriesError('Recent deliveries are not available for this endpoint.');
      }
    },
    [token, walletId],
  );

  const handleCreate = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!token || !walletId) return;
      const trimmed = newUrl.trim();
      const check = classifyWebhookUrl(trimmed);
      if (!check.ok) {
        setCreateError(check.message);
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
    [token, walletId, newUrl],
  );

  const handleRotate = useCallback(
    async (endpoint: WebhookEndpoint) => {
      if (!token || !walletId) return;
      setRotatingId(endpoint.id);
      setRotateError(null);
      setNewSecret(null);
      try {
        const rotated = await rotateWebhookSecret(token, walletId, endpoint.id);
        setConfirmingRotate(null);
        setRotatedSecret({ url: endpoint.url, secret: rotated.secret });
      } catch (err) {
        setRotateError(errorMessage(err, 'Failed to rotate secret'));
      } finally {
        setRotatingId(null);
      }
    },
    [token, walletId],
  );

  const handleDelete = useCallback(async () => {
    if (!token || !walletId || !pendingDelete) return;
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
  }, [token, walletId, pendingDelete]);

  const sortedEndpoints = useMemo(
    () => [...endpoints].sort((a, b) => a.url.localeCompare(b.url)),
    [endpoints],
  );
  const activeCount = useMemo(
    () => endpoints.filter((endpoint) => endpoint.active !== false).length,
    [endpoints],
  );

  if (authLoading || !user) {
    return <PageSpinner />;
  }

  if (authLoading || !user) {
    return <PageSpinner />;
  }

  return (
    <WalletPageShell
      walletId={walletId}
      walletName={wallet?.label ?? 'Master wallet'}
      section="Webhooks"
    >
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Webhooks</h1>
            <p className="mt-1 text-sm text-muted">
              Receive signed event notifications. Only https:// URLs are accepted.
            </p>
          </div>
          <Link
            href={`/dashboard/wallets/${walletId}/api`}
            className="text-sm font-medium text-burgundy-bright hover:underline"
          >
            API settings
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat label="Endpoints" value={String(endpoints.length)} />
          <Stat label="Active" value={String(activeCount)} />
        </div>

        {newSecret && (
          <SecretReveal secret={newSecret} onDismiss={() => setNewSecret(null)} />
        )}

        <Panel title="Add endpoint">
          <form onSubmit={handleCreate}>
            <label htmlFor="webhook-url" className="block text-sm font-medium text-foreground">
              Endpoint URL
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="webhook-url"
                type="url"
                inputMode="url"
                placeholder="https://example.com/webhooks/octo"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                className="flex-1 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-sm text-foreground placeholder:text-muted/60 focus:border-burgundy-bright focus:outline-none"
              />
              <ActionButton
                type="submit"
                label={creating ? 'Adding…' : 'Add endpoint'}
                loading={creating}
                disabled={creating || !newUrl.trim()}
              />
            </div>
            {createError && (
              <p className="mt-3 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
                {createError}
              </p>
            )}
          </form>
        </Panel>

        {deleteError && (
          <p className="rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
            {deleteError}
          </p>
        )}

        {loadState === 'loading' && <p className="text-sm text-muted">Loading endpoints…</p>}
        {loadState === 'error' && (
          <ErrorState
            message={loadError ?? 'Failed to load webhook endpoints'}
            onRetry={() => void loadEndpoints()}
          />
        )}

        {loadState === 'ready' && sortedEndpoints.length === 0 && (
          <Panel title="Webhook endpoints">
            <Empty>No webhook endpoints yet.</Empty>
          </Panel>
        )}

        {sortedEndpoints.length > 0 && (
          <Panel title="Webhook endpoints">
            <ul className="space-y-3">
              {sortedEndpoints.map((endpoint) => {
                const endpointDeliveries = deliveries[endpoint.id];
                return (
                  <li
                    key={endpoint.id}
                    className="rounded-xl border border-border bg-surface-raised p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <code className="break-all font-mono text-sm text-foreground">
                          {endpoint.url}
                        </code>
                        <p className="mt-1 text-xs text-muted">
                          Created {formatDate(endpoint.createdAt)}
                          {typeof endpoint.active === 'boolean'
                            ? ` · ${endpoint.active ? 'active' : 'inactive'}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <ActionButton
                          label="Rotate secret"
                          onClick={() => {
                            setRotateError(null);
                            setConfirmingRotate(endpoint);
                          }}
                          disabled={rotatingId === endpoint.id}
                        />
                        <button
                          type="button"
                          onClick={() => setPendingDelete(endpoint)}
                          className="rounded-lg border border-danger-border bg-danger-bg px-3 py-1.5 text-sm font-medium text-danger transition-colors hover:border-danger"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 border-t border-divider pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted">Recent deliveries</span>
                        <button
                          type="button"
                          onClick={() => void loadDeliveries(endpoint.id)}
                          className="text-xs font-medium text-burgundy-bright hover:underline"
                        >
                          Load
                        </button>
                      </div>
                      {deliveriesError && (
                        <p className="mt-1 text-xs text-muted">{deliveriesError}</p>
                      )}
                      {endpointDeliveries && endpointDeliveries.length === 0 && (
                        <p className="mt-1 text-xs text-muted">No recent deliveries.</p>
                      )}
                      {endpointDeliveries && endpointDeliveries.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {endpointDeliveries.slice(0, 5).map((delivery) => (
                            <li
                              key={delivery.id}
                              className="flex items-center justify-between text-xs text-muted"
                            >
                              <span>
                                {delivery.event ?? 'event'} · {formatDate(delivery.createdAt)}
                              </span>
                              <span
                                className={
                                  delivery.status && /fail|error/i.test(delivery.status)
                                    ? 'font-medium text-danger'
                                    : 'font-medium text-success'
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
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>

      {confirmingRotate && (
        <Modal
          title="Rotate signing secret?"
          onClose={() => {
            if (!rotatingId) setConfirmingRotate(null);
          }}
        >
          <div className="space-y-2 text-sm text-muted">
            <p>
              The current signing secret for{' '}
              <strong className="break-all font-mono text-foreground">
                {confirmingRotate.url}
              </strong>{' '}
              stops working <strong className="text-foreground">immediately</strong>.
            </p>
            <p>
              Your receiver will reject deliveries until you deploy the new secret, and the new
              secret is shown only once.
            </p>
          </div>
          {rotateError && (
            <p className="mt-4 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger">
              {rotateError}
            </p>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setConfirmingRotate(null)}
              disabled={rotatingId !== null}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleRotate(confirmingRotate)}
              disabled={rotatingId !== null}
              className="rounded-lg border border-danger-border bg-danger-bg px-4 py-2 text-sm font-medium text-danger transition-colors hover:border-danger disabled:cursor-not-allowed disabled:opacity-50"
            >
              {rotatingId === confirmingRotate.id ? 'Rotating…' : 'Rotate secret'}
            </button>
          </div>
        </Modal>
      )}

      {rotatedSecret && (
        <Modal title="New signing secret" onClose={() => setRotatedSecret(null)}>
          <p className="mb-3 text-sm text-muted">
            The previous secret for{' '}
            <strong className="break-all font-mono text-foreground">{rotatedSecret.url}</strong>{' '}
            stopped working immediately. Copy the new one and update your receiver before
            closing.
          </p>
          <SecretReveal
            secret={rotatedSecret.secret}
            onDismiss={() => setRotatedSecret(null)}
          />
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setRotatedSecret(null)}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-sunken"
            >
              Close
            </button>
          </div>
        </Modal>
      )}

      {pendingDelete && (
        <ConfirmModal
          title="Delete webhook endpoint?"
          message={`Stop sending events to ${pendingDelete.url}? This cannot be undone.`}
          confirmLabel={deleting ? 'Deleting…' : 'Delete'}
          destructive
          onConfirm={() => void handleDelete()}
          onClose={() => {
            if (!deleting) setPendingDelete(null);
          }}
        />
      )}
    </WalletPageShell>
  );
}
