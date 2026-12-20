"use client";

import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { api, refreshSession } from "@/lib/session-client";

export { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill };

/** Turn WebAuthn's exceptions into something a person can act on. */
export function passkeyError(e: unknown): string | null {
  const err = e as { name?: string; message?: string };
  if (err?.name === "NotAllowedError" || err?.name === "AbortError") return null; // cancelled or timed out: say nothing
  if (err?.name === "InvalidStateError") return "This device already has a passkey for your account.";
  if (err?.name === "SecurityError") return "Passkeys need a secure (https) address.";
  return err?.message ?? "Something went wrong with the passkey.";
}

/** Sign in with a passkey. With autofill, it waits quietly for the user to pick one in the email field. */
export async function signInWithPasskey({ autofill = false } = {}) {
  const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>("/api/auth/passkey/login/options");
  const response = await startAuthentication({ optionsJSON, useBrowserAutofill: autofill });
  await api("/api/auth/passkey/login/verify", { response });
  return refreshSession();
}

/** Create a passkey for the signed-in user. */
export async function addPasskey(name?: string) {
  const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>("/api/auth/passkey/register/options");
  const response = await startRegistration({ optionsJSON });
  await api("/api/auth/passkey/register/verify", { response, name });
  return refreshSession();
}

/** A fresh passkey check (used to approve a QR sign-in). */
export async function confirmWithPasskey() {
  const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>("/api/auth/passkey/login/options");
  return startAuthentication({ optionsJSON });
}
