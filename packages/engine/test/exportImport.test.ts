import { describe, expect, it } from 'vitest';
import {
  EXPORT_FORMAT_VERSION,
  exportProfile,
  importProfile,
  PROFILE_SCHEMA_VERSION,
} from '../src/index.js';
import { freshProfile, T0 } from './fixtures.js';

describe('export / import', () => {
  it('round-trips a profile through JSON', () => {
    const profile = freshProfile();
    const exported = exportProfile(profile, T0 + 5);
    expect(exported.kind).toBe('writebrain-profile-export');
    expect(exported.formatVersion).toBe(EXPORT_FORMAT_VERSION);
    expect(exported.exportedAt).toBe(T0 + 5);

    const json = JSON.stringify(exported);
    const result = importProfile(JSON.parse(json));
    expect(result.ok).toBe(true);
    expect(result.profile).toEqual(profile);
  });

  it('rejects files that are not profile exports', () => {
    expect(importProfile(null).ok).toBe(false);
    expect(importProfile({ kind: 'something-else' }).ok).toBe(false);
    expect(importProfile({ kind: 'something-else' }).error).toContain('not a writebrain');
  });

  it('rejects exports from a newer app version with a helpful message', () => {
    const exported = exportProfile(freshProfile(), T0);
    const newer = { ...exported, formatVersion: EXPORT_FORMAT_VERSION + 1 };
    const result = importProfile(newer);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('newer version');
  });

  it('rejects profiles with a newer schema version', () => {
    const exported = exportProfile(freshProfile(), T0);
    const tampered = {
      ...exported,
      profile: { ...exported.profile, schemaVersion: PROFILE_SCHEMA_VERSION + 1 },
    };
    const result = importProfile(tampered);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('newer version');
  });

  it('rejects profiles missing required fields', () => {
    const exported = exportProfile(freshProfile(), T0);
    const { skills: _skills, ...withoutSkills } = exported.profile as never as Record<string, unknown>;
    const result = importProfile({ ...exported, profile: withoutSkills });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('skills');
  });

  it('rejects profiles with no schema version at all', () => {
    const exported = exportProfile(freshProfile(), T0);
    const bad = { ...exported, profile: { ...exported.profile, schemaVersion: undefined } };
    expect(importProfile(JSON.parse(JSON.stringify(bad))).ok).toBe(false);
  });
});
