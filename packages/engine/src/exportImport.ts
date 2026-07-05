/**
 * Versioned JSON export/import for a profile, so kids can move between
 * browsers/devices with no server and no accounts.
 */

import type { Profile } from './types.js';
import { PROFILE_SCHEMA_VERSION } from './profile.js';

export const EXPORT_FORMAT_VERSION = 1;
export const EXPORT_KIND = 'writebrain-profile-export';

export interface ProfileExport {
  kind: typeof EXPORT_KIND;
  formatVersion: number;
  exportedAt: number;
  profile: Profile;
}

export function exportProfile(profile: Profile, now: number): ProfileExport {
  return {
    kind: EXPORT_KIND,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now,
    profile,
  };
}

export interface ImportResult {
  ok: boolean;
  profile?: Profile;
  error?: string;
}

/** Per-version migrations applied in sequence to bring old exports up to the
 * current profile schema. Add an entry when PROFILE_SCHEMA_VERSION bumps. */
const PROFILE_MIGRATIONS: Record<number, (profile: Record<string, unknown>) => Record<string, unknown>> = {
  // e.g. 1: (p) => ({ ...p, newField: defaultValue, schemaVersion: 2 }),
};

export function importProfile(raw: unknown): ImportResult {
  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, error: 'Not a valid export file.' };
  }
  const data = raw as Record<string, unknown>;
  if (data.kind !== EXPORT_KIND) {
    return { ok: false, error: 'This file is not a writebrain profile export.' };
  }
  if (typeof data.formatVersion !== 'number' || data.formatVersion > EXPORT_FORMAT_VERSION) {
    return {
      ok: false,
      error: `This export was made by a newer version of the app (format ${String(
        data.formatVersion,
      )}). Update the app and try again.`,
    };
  }
  if (typeof data.profile !== 'object' || data.profile === null) {
    return { ok: false, error: 'The export file has no profile in it.' };
  }

  let profile = data.profile as Record<string, unknown>;
  if (typeof profile.schemaVersion !== 'number' || profile.schemaVersion < 1) {
    return { ok: false, error: 'The profile in this file has no valid schema version.' };
  }
  if (profile.schemaVersion > PROFILE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: 'This profile comes from a newer version of the app. Update the app and try again.',
    };
  }
  while ((profile.schemaVersion as number) < PROFILE_SCHEMA_VERSION) {
    const migrate = PROFILE_MIGRATIONS[profile.schemaVersion as number];
    if (!migrate) {
      return {
        ok: false,
        error: `No migration path from profile schema ${String(profile.schemaVersion)}.`,
      };
    }
    profile = migrate(profile);
  }

  // Structural sanity: the fields every profile must carry.
  for (const field of ['id', 'displayName', 'grade', 'settings', 'skills', 'attempts', 'sessions']) {
    if (!(field in profile)) {
      return { ok: false, error: `The profile is missing its "${field}" data.` };
    }
  }

  return { ok: true, profile: profile as unknown as Profile };
}
