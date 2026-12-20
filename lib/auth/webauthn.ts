import "server-only";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { getDb, schema } from "@/lib/db";
import { ApiError } from "@/lib/server/api";
import { env } from "@/lib/server/env";
import { newId } from "./crypto";
import { describeAgent, rpInfo } from "./request";
import { headers } from "next/headers";
import type { User } from "./session";

const CHALLENGE_COOKIE = "learnrobotics_challenge";
const TTL_MS = 5 * 60 * 1000;
type Purpose = "register" | "authenticate";

async function storeChallenge(challenge: string, purpose: Purpose, userId?: string) {
  const db = await getDb();
  const id = newId();
  const expiresAt = new Date(Date.now() + TTL_MS);
  await db.insert(schema.challenges).values({ id, challenge, purpose, userId: userId ?? null, expiresAt });
  (await cookies()).set(CHALLENGE_COOKIE, id, { httpOnly: true, secure: env.isProd, sameSite: "strict", path: "/api/auth", expires: expiresAt });
}

/** Single use: the challenge is deleted as it's read. */
async function takeChallenge(purpose: Purpose, userId?: string) {
  const jar = await cookies();
  const id = jar.get(CHALLENGE_COOKIE)?.value;
  jar.delete({ name: CHALLENGE_COOKIE, path: "/api/auth" });
  if (!id) throw new ApiError(400, "This request expired. Please try again.");
  const db = await getDb();
  const [row] = await db.delete(schema.challenges).where(eq(schema.challenges.id, id)).returning();
  if (!row || row.purpose !== purpose || row.expiresAt < new Date() || (userId && row.userId !== userId))
    throw new ApiError(400, "This request expired. Please try again.");
  return row.challenge;
}

const b64u = (u8: Uint8Array) => Buffer.from(u8).toString("base64url");
const fromB64u = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

/* ───────────── registration (add a passkey to a signed-in account) ───────────── */

export async function registrationOptions(user: User) {
  const db = await getDb();
  const { rpID, rpName } = await rpInfo();
  const existing = await db.select().from(schema.passkeys).where(eq(schema.passkeys.userId, user.id));
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email,
    userDisplayName: user.name ?? user.email,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  await storeChallenge(options.challenge, "register", user.id);
  return options;
}

/** Name a passkey after where it was made ("Safari on iOS"), editable later. */
async function defaultName() {
  return describeAgent((await headers()).get("user-agent") ?? "");
}

export async function verifyRegistration(user: User, response: RegistrationResponseJSON, name?: string) {
  const expectedChallenge = await takeChallenge("register", user.id);
  const { origin, rpID } = await rpInfo();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
    });
  } catch (e) {
    throw new ApiError(400, `Couldn't verify the passkey: ${(e as Error).message}`);
  }
  if (!verification.verified) throw new ApiError(400, "Couldn't verify the passkey.");
  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const db = await getDb();
  await db
    .insert(schema.passkeys)
    .values({
      id: credential.id,
      userId: user.id,
      publicKey: b64u(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports ?? response.response.transports ?? [],
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      name: (name?.trim() || (await defaultName())).slice(0, 60),
    })
    .onConflictDoNothing();
  return credential.id;
}

/* ───────────── authentication ───────────── */

/** Discoverable-credential options: no email needed, the browser offers the user's passkeys. */
export async function authenticationOptions() {
  const { rpID } = await rpInfo();
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred", allowCredentials: [] });
  await storeChallenge(options.challenge, "authenticate");
  return options;
}

/** Verify an assertion; returns the passkey's owner. */
export async function verifyAuthentication(response: AuthenticationResponseJSON) {
  const expectedChallenge = await takeChallenge("authenticate");
  const db = await getDb();
  const [pk] = await db.select().from(schema.passkeys).where(eq(schema.passkeys.id, response.id)).limit(1);
  if (!pk) throw new ApiError(400, "That passkey isn't registered on learn.robotics. Sign in with email instead, then add it.");
  const { origin, rpID } = await rpInfo();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: { id: pk.id, publicKey: fromB64u(pk.publicKey), counter: pk.counter, transports: pk.transports },
      requireUserVerification: false,
    });
  } catch (e) {
    throw new ApiError(400, `Couldn't verify the passkey: ${(e as Error).message}`);
  }
  if (!verification.verified) throw new ApiError(400, "Couldn't verify the passkey.");
  await db
    .update(schema.passkeys)
    .set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() })
    .where(eq(schema.passkeys.id, pk.id));
  return { userId: pk.userId, passkeyId: pk.id };
}
