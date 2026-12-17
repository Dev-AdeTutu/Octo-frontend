/** Result of checking a webhook URL before it is sent to the API. */
export type WebhookUrlCheck =
  | { ok: true }
  | {
      ok: false;
      issue: 'invalid-url' | 'https-required' | 'embedded-credentials' | 'private-host';
      message: string;
    };

const INVALID_MESSAGE = 'Enter a valid https:// URL.';

/** True when the host is a dotted-quad IPv4 address in loopback, RFC1918, link-local or CGNAT space. */
export function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(host: string): boolean {
  if (host === '::1' || host === '::') return true;
  if (host.startsWith('::ffff:')) {
    const tail = host.slice('::ffff:'.length);
    if (tail.includes('.')) return isPrivateIpv4(tail);
    const hex = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (!hex) return false;
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return isPrivateIpv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const first = host.split(':')[0];
  if (/^fe[89ab][0-9a-f]$/.test(first)) return true; // fe80::/10 link-local
  if (/^f[cd][0-9a-f]{2}$/.test(first)) return true; // fc00::/7 unique local
  return false;
}

/** True for loopback, RFC1918, link-local, CGNAT, `.internal`/`.local` and IPv6 private hosts. */
export function isPrivateHost(hostname: string): boolean {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  host = host.replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host.endsWith('.local')
  ) {
    return true;
  }
  if (isPrivateIpv4(host)) return true;
  if (host.includes(':')) return isPrivateIpv6(host);
  return false;
}

/**
 * Classify a webhook endpoint URL.
 *
 * Rejects non-https URLs, URLs with embedded credentials, and hosts that can never be
 * reached from the public internet. The server still enforces SSRF protection; this is
 * early feedback so the dashboard does not silently accept unreachable endpoints.
 */
export function classifyWebhookUrl(value: string): WebhookUrlCheck {
  const trimmed = value.trim();
  if (!trimmed) return { ok: false, issue: 'invalid-url', message: INVALID_MESSAGE };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, issue: 'invalid-url', message: INVALID_MESSAGE };
  }

  if (url.protocol !== 'https:') {
    return { ok: false, issue: 'https-required', message: 'Only https:// URLs are accepted.' };
  }

  if (url.username !== '' || url.password !== '') {
    return {
      ok: false,
      issue: 'embedded-credentials',
      message: 'Remove the username and password from the URL — embedded credentials are not allowed.',
    };
  }

  if (!url.hostname || isPrivateHost(url.hostname)) {
    return {
      ok: false,
      issue: 'private-host',
      message:
        'This host is on a loopback, private or link-local network and cannot receive webhooks from the public internet.',
    };
  }

  return { ok: true };
}

/** Convenience boolean wrapper around {@link classifyWebhookUrl}. */
export function isValidHttpsUrl(value: string): boolean {
  return classifyWebhookUrl(value).ok;
}
