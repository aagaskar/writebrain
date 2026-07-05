/**
 * Profile picker + creation + import. No accounts: a profile is just local
 * data in this browser, portable via export/import.
 */

import { useState } from 'react';
import {
  applyPlacement,
  createProfile,
  importProfile,
  PLACEMENT_LADDER,
  type PlacementState,
  type Profile,
} from '@writebrain/engine';
import { saveProfile } from '../db';

interface Props {
  profiles: Profile[];
  onSelect: (p: Profile) => void;
  onProfilesChanged: () => void;
}

/**
 * Vertical-slice quick start: place the kid directly at because/but/so.
 * The three sentence skills below it become provisionally mastered, exactly
 * as a real placement would mark them — so the first session opens with
 * confirmation checks before new material. The full adaptive placement test
 * UI replaces this after design review.
 */
function quickStartPlacement(profile: Profile): Profile {
  const startAt = PLACEMENT_LADDER.indexOf('because-but-so');
  const synthetic: PlacementState = {
    status: 'complete',
    ladder: [...PLACEMENT_LADDER],
    lo: startAt,
    hi: startAt - 1,
    probing: null,
    probes: [],
    totalAsked: 0,
    startAtLadderIndex: startAt,
  };
  return applyPlacement(profile, synthetic, Date.now());
}

export function ProfilesScreen({ profiles, onSelect, onProfilesChanged }: Props) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState(4);
  const [importError, setImportError] = useState<string | null>(null);

  async function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed) return;
    let profile = createProfile({
      id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      displayName: trimmed,
      grade,
      now: Date.now(),
    });
    profile = quickStartPlacement(profile);
    await saveProfile(profile);
    onProfilesChanged();
    onSelect(profile);
  }

  async function handleImportFile(file: File) {
    setImportError(null);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const result = importProfile(parsed);
      if (!result.ok || !result.profile) {
        setImportError(result.error ?? 'Import failed.');
        return;
      }
      const incoming = result.profile;
      if (profiles.some((p) => p.id === incoming.id)) {
        const ok = window.confirm(
          `A profile for “${incoming.displayName}” already exists here. Replace it with the imported one?`,
        );
        if (!ok) return;
      }
      await saveProfile(incoming);
      onProfilesChanged();
    } catch {
      setImportError('That file is not valid JSON.');
    }
  }

  return (
    <div className="screen">
      <header className="home-header">
        <h1>✏️ writebrain</h1>
        <p className="subtitle">Learn to write, one sentence at a time. Everything stays on this device.</p>
      </header>

      {profiles.length > 0 && (
        <div className="card">
          <h2>Who's practicing today?</h2>
          <div className="profile-grid">
            {profiles.map((p) => (
              <button key={p.id} className="profile-card" onClick={() => onSelect(p)}>
                <span className="profile-name">{p.displayName}</span>
                <span className="profile-grade">Grade {p.grade}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        {creating ? (
          <>
            <h2>New writer</h2>
            <label className="field">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={40} />
            </label>
            <label className="field">
              Grade
              <select value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
                {[3, 4, 5, 6, 7, 8].map((g) => (
                  <option key={g} value={g}>
                    Grade {g}
                  </option>
                ))}
              </select>
            </label>
            <p className="note">
              This early version starts everyone at “Because, but, so” with a quick knowledge check
              first. The full placement test arrives in the next version.
            </p>
            <div className="row">
              <button className="primary" onClick={handleCreate} disabled={!name.trim()}>
                Let's go
              </button>
              <button className="secondary" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <div className="row">
            <button className="primary" onClick={() => setCreating(true)}>
              + New writer
            </button>
            <label className="secondary file-button">
              Import a saved profile
              <input
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        )}
        {importError && <p className="error">{importError}</p>}
      </div>
    </div>
  );
}
