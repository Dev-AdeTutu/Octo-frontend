#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const FILE_PATH = 'public/.well-known/security.txt';
const WARN_DAYS = 60;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

async function main() {
  const resolvedPath = path.resolve(process.cwd(), FILE_PATH);

  let content;
  try {
    content = await readFile(resolvedPath, 'utf8');
  } catch (err) {
    console.error(
      `[security.txt] FAIL: could not read ${FILE_PATH} (${err.code ?? err.message}).`
    );
    process.exit(1);
  }

  const expiresLine = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /^expires\s*:/i.test(line));

  if (!expiresLine) {
    console.error(
      `[security.txt] FAIL: no "Expires:" field found in ${FILE_PATH}.`
    );
    process.exit(1);
  }

  const rawValue = expiresLine.replace(/^expires\s*:/i, '').trim();

  if (!rawValue) {
    console.error(
      `[security.txt] FAIL: "Expires:" field in ${FILE_PATH} is empty.`
    );
    process.exit(1);
  }

  const expiresAt = new Date(rawValue);

  if (Number.isNaN(expiresAt.getTime())) {
    console.error(
      `[security.txt] FAIL: "Expires:" value "${rawValue}" in ${FILE_PATH} is not a valid date.`
    );
    process.exit(1);
  }

  const now = new Date();
  const msUntilExpiry = expiresAt.getTime() - now.getTime();
  const daysUntilExpiry = Math.floor(msUntilExpiry / MS_PER_DAY);
  const isoDate = expiresAt.toISOString();

  if (msUntilExpiry <= 0) {
    console.error(
      `[security.txt] FAIL: ${FILE_PATH} expired on ${isoDate} (${rawValue}).`
    );
    process.exit(1);
  }

  if (daysUntilExpiry < WARN_DAYS) {
    console.error(
      `[security.txt] FAIL: ${FILE_PATH} expires on ${isoDate} (${rawValue}), which is within ${WARN_DAYS} days (${daysUntilExpiry} day(s) remaining). Please renew it.`
    );
    process.exit(1);
  }

  console.log(
    `[security.txt] OK: ${FILE_PATH} expires on ${isoDate} (${rawValue}), ${daysUntilExpiry} day(s) from now.`
  );
}

main().catch((err) => {
  console.error(`[security.txt] FAIL: unexpected error: ${err?.message ?? err}`);
  process.exit(1);
});