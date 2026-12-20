import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/server/env";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const newId = () => randomBytes(16).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Keyed hash, so a leaked database alone can't be used to brute-force short codes. */
export const hmac = (s: string) => createHmac("sha256", env.authSecret).update(s).digest("base64url");

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** 6-digit code, uniformly random, keeps leading zeros. */
export const sixDigits = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Short, easy-to-compare pairing code like "K7M-42". No look-alike characters. */
export function pairCode() {
  const letters = "ACDEFHJKMNPRTUVWXY";
  const pick = (s: string) => s[randomInt(0, s.length)];
  return `${pick(letters)}${pick(letters)}${pick(letters)}-${randomInt(10, 100)}`;
}
