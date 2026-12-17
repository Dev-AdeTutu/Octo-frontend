import { describe, expect, it } from "vitest";
import { classifyWebhookUrl, isPrivateHost, isValidHttpsUrl } from "./webhookUrl";

describe("classifyWebhookUrl", () => {
  it("accepts a normal public https URL", () => {
    expect(classifyWebhookUrl("https://example.com/webhooks/octo")).toEqual({ ok: true });
    expect(isValidHttpsUrl("https://api.merchant.io/hooks")).toBe(true);
  });

  it("rejects non-https and malformed URLs", () => {
    expect(classifyWebhookUrl("http://example.com/hook")).toMatchObject({
      ok: false,
      issue: "https-required",
    });
    expect(classifyWebhookUrl("not a url")).toMatchObject({ ok: false, issue: "invalid-url" });
    expect(classifyWebhookUrl("   ")).toMatchObject({ ok: false, issue: "invalid-url" });
    expect(classifyWebhookUrl("javascript:alert(1)")).toMatchObject({
      ok: false,
      issue: "https-required",
    });
  });

  it("rejects URLs with embedded credentials", () => {
    for (const url of [
      "https://user:pass@example.com/hook",
      "https://user@example.com/hook",
      "https://:pass@example.com/hook",
    ]) {
      expect(classifyWebhookUrl(url)).toMatchObject({
        ok: false,
        issue: "embedded-credentials",
      });
    }
  });

  it("rejects loopback hosts", () => {
    for (const url of [
      "https://localhost/hook",
      "https://LOCALHOST/hook",
      "https://app.localhost/hook",
      "https://127.0.0.1/hook",
      "https://127.10.20.30/hook",
      "https://[::1]/hook",
    ]) {
      expect(classifyWebhookUrl(url)).toMatchObject({ ok: false, issue: "private-host" });
    }
  });

  it("rejects RFC1918 private hosts", () => {
    for (const url of [
      "https://10.0.0.5/hook",
      "https://172.16.0.1/hook",
      "https://172.31.255.254/hook",
      "https://192.168.1.10/hook",
    ]) {
      expect(classifyWebhookUrl(url)).toMatchObject({ ok: false, issue: "private-host" });
    }
  });

  it("allows public addresses adjacent to RFC1918 ranges", () => {
    expect(classifyWebhookUrl("https://172.15.0.1/hook")).toEqual({ ok: true });
    expect(classifyWebhookUrl("https://172.32.0.1/hook")).toEqual({ ok: true });
    expect(classifyWebhookUrl("https://11.0.0.1/hook")).toEqual({ ok: true });
  });

  it("rejects link-local and metadata addresses", () => {
    for (const url of [
      "https://169.254.169.254/latest/meta-data",
      "https://169.254.0.1/hook",
      "https://[fe80::1]/hook",
      "https://[fc00::1]/hook",
      "https://[fd12:3456::1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
    ]) {
      expect(classifyWebhookUrl(url)).toMatchObject({ ok: false, issue: "private-host" });
    }
  });

  it("rejects .internal and .local hostnames", () => {
    for (const url of [
      "https://service.internal/hook",
      "https://api.corp.internal/hook",
      "https://printer.local/hook",
      "https://service.internal./hook",
    ]) {
      expect(classifyWebhookUrl(url)).toMatchObject({ ok: false, issue: "private-host" });
    }
  });

  it("does not flag public hostnames that merely contain the blocked words", () => {
    expect(classifyWebhookUrl("https://notlocalhost.com/hook")).toEqual({ ok: true });
    expect(classifyWebhookUrl("https://internal.example.com/hook")).toEqual({ ok: true });
    expect(classifyWebhookUrl("https://local.example.com/hook")).toEqual({ ok: true });
  });
});

describe("isPrivateHost", () => {
  it("handles bracketed IPv6 hostnames from URL.hostname", () => {
    expect(isPrivateHost("[::1]")).toBe(true);
    expect(isPrivateHost("[2606:4700:4700::1111]")).toBe(false);
  });
});
