"use server";

import { getAuthenticatedUser } from "@/lib/adminAuth";
import * as digest from "@/lib/services/digestSettings";
import type { DigestSaveInput, DigestSaveResult, DigestSettingsState } from "@/lib/services/digestSettings";

// Impersonated sessions can read but never give or withdraw consent on someone else's behalf.
const currentUser = () => getAuthenticatedUser();
const consentingUser = () => getAuthenticatedUser(undefined, { allowImpersonation: false });

export async function getDigestSettings(): Promise<DigestSettingsState> {
  return digest.getDigestSettings(currentUser);
}

export async function hasDigestPreference(): Promise<boolean> {
  return digest.hasDigestPreference(currentUser);
}

export async function saveDigestSettings(input: DigestSaveInput): Promise<DigestSaveResult> {
  return digest.saveDigestSettings(input, consentingUser);
}
