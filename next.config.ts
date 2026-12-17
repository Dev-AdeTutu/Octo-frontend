import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
const apiUrl = process.env.NEXT_PUBLIC_OCTO_API_URL;
const stellarNetwork = process.env.NEXT_PUBLIC_STELLAR_NETWORK;

// Production builds must have a real HTTPS API URL — a missing or localhost value would ship a
// site that calls localhost and whitelists it in the CSP without any obvious error at deploy time.
if (isProd) {
  if (!apiUrl) {
    throw new Error(
      "[next.config] NEXT_PUBLIC_OCTO_API_URL is required for production builds. " +
        "Set it to your deployed API origin (https://...).",
    );
  }
  if (!apiUrl.startsWith("https://")) {
    throw new Error(
      `[next.config] NEXT_PUBLIC_OCTO_API_URL must use https: in production (got "${apiUrl}").`,
    );
  }
  // Production builds must explicitly choose a Stellar network — silently defaulting to testnet
  // would ship a site that signs against the testnet passphrase while talking to a mainnet API.
  if (!stellarNetwork) {
    throw new Error(
      "[next.config] NEXT_PUBLIC_STELLAR_NETWORK is required for production builds. " +
        'Set it explicitly to "testnet" or "mainnet".',
    );
  }
  if (stellarNetwork !== "testnet" && stellarNetwork !== "mainnet") {
    throw new Error(
      `[next.config] NEXT_PUBLIC_STELLAR_NETWORK must be "testnet" or "mainnet" in production ` +
        `(got "${stellarNetwork}").`,
    );
  }
}

const nextConfig: NextConfig = {
  // Don't advertise the framework in response headers.
  poweredByHeader: false,
};

export default nextConfig;