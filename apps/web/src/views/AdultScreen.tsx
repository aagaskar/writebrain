/**
 * Adult area: PIN-gated settings, review queue, progress dashboard, content
 * pack import, and the LLM prompt generator. Entirely optional — the kid's
 * session never depends on anything here.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  applyAdultOverride,
  effectiveVerdict,
  generatePackPrompt,
  getSkill,
  resolveAdultQueueEntry,
  skillStatus,
  SKILLS_IN_ORDER,
  validatePack,
  type Band,
  type ExerciseItem,
  type Profile,
} from '@writebrain/engine';
import { deletePack, getKV, hashPin, listPacks, savePack, saveProfile, setKV, type StoredPack } from '../db';

interface Props {
  profile: Profile;
  items: ExerciseItem[];
  onProfileChange: (p: Profile) => void;
  onPacksChanged: () => void;
  onExit: () => void;
}

type Tab = 'queue' | 'progress' | 'packs' | 'settings';

export function AdultScreen({ profile, items, onProfileChange, onPacksChanged, onExit }: Props) {
  const [unlocked, setUnlocked] = useState(false);

  return (
    <div className="screen">
      <header className="home-header">
        <h1>Adult area</h1>
        <button className="link" onClick={onExit}>
          ← Back
        </button>
      </header>
      {unlocked ? (
        <AdultTabs
          profile={profile}
          items={items}
          onProfileChange={onProfileChange}
          onPacksChanged={onPacksChanged}
        />
      ) : (
        <PinGate onUnlock={() => setUnlocked(true)} />
      )}
    </div>
  );
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [storedHash, setStoredHash] = useState<string | null | undefined>(undefined);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getKV<string>('adult-pin-hash').then((h) => setStoredHash(h ?? null));
  }, []);

  if (storedHash === undefined) return <div className="card">Loading…</div>;

  async function handleSubmit() {
    setError(null);
    if (storedHash === null) {
      if (pin.length < 4) return setError('Use at least 4 digits.');
      if (pin !== confirm) return setError('The two entries do not match.');
      await setKV('adult-pin-hash', await hashPin(pin));
      onUnlock();
    } else {
      if ((await hashPin(pin)) === storedHash) onUnlock();
      else setError('That PIN is not right.');
    }
  }

  return (
    <div className="card">
      <h2>{storedHash === null ? 'Set an adult PIN' : 'Enter the adult PIN'}</h2>
      {storedHash === null && (
        <p className="note">
          The PIN keeps kids from wandering in here. It is stored only on this device. (It is a
          child gate, not encryption — the data itself lives openly in this browser.)
        </p>
      )}
      <label className="field">
        PIN
        <input
          type="password"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          autoFocus
        />
      </label>
      {storedHash === null && (
        <label className="field">
          Confirm PIN
          <input type="password" inputMode="numeric" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button className="primary" onClick={() => void handleSubmit()}>
        {storedHash === null ? 'Set PIN' : 'Unlock'}
      </button>
    </div>
  );
}

function AdultTabs({
  profile,
  items,
  onProfileChange,
  onPacksChanged,
}: {
  profile: Profile;
  items: ExerciseItem[];
  onProfileChange: (p: Profile) => void;
  onPacksChanged: () => void;
}) {
  const [tab, setTab] = useState<Tab>('queue');
  const pending = profile.adultQueue.filter((q) => !q.resolved).length;

  return (
    <>
      <nav className="tabs">
        <button className={tab === 'queue' ? 'tab active' : 'tab'} onClick={() => setTab('queue')}>
          Review queue{pending > 0 ? ` (${pending})` : ''}
        </button>
        <button className={tab === 'progress' ? 'tab active' : 'tab'} onClick={() => setTab('progress')}>
          Progress
        </button>
        <button className={tab === 'packs' ? 'tab active' : 'tab'} onClick={() => setTab('packs')}>
          Content packs
        </button>
        <button className={tab === 'settings' ? 'tab active' : 'tab'} onClick={() => setTab('settings')}>
          Settings
        </button>
      </nav>
      {tab === 'queue' && <QueueTab profile={profile} items={items} onProfileChange={onProfileChange} />}
      {tab === 'progress' && <ProgressTab profile={profile} />}
      {tab === 'packs' && <PacksTab onPacksChanged={onPacksChanged} />}
      {tab === 'settings' && <SettingsTab profile={profile} onProfileChange={onProfileChange} />}
    </>
  );
}

// ---------------------------------------------------------------------------

function QueueTab({
  profile,
  items,
  onProfileChange,
}: {
  profile: Profile;
  items: ExerciseItem[];
  onProfileChange: (p: Profile) => void;
}) {
  const unresolved = profile.adultQueue.filter((q) => !q.resolved);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  function persist(p: Profile) {
    onProfileChange(p);
    void saveProfile(p);
  }

  if (!profile.settings.adultReviewEnabled) {
    return (
      <div className="card">
        <p>
          The review queue is off. Turn on <strong>“Queue writing for adult review”</strong> in
          Settings and the kid's sentences will collect here for a second opinion. The queue never
          blocks practice — grading counts immediately and your decision can adjust it later.
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Waiting for your eyes: {unresolved.length}</h2>
      <p className="note">
        The app already graded these on structure (kernel kept, right joining word, punctuation).
        You are the judge of <em>meaning</em>. Overriding a verdict recalculates the kid's mastery
        as if the grade had always been what you chose.
      </p>
      {unresolved.length === 0 && <p>Nothing waiting. 🎉</p>}
      <ul className="queue-list">
        {unresolved.map((entry) => {
          const attempt = profile.attempts.find((a) => a.id === entry.attemptId);
          const item = itemById.get(entry.itemId);
          if (!attempt || !item) return null;
          const answerText =
            typeof attempt.answer === 'string'
              ? attempt.answer
              : ((attempt.answer as { text?: string })?.text ?? '');
          const verdict = effectiveVerdict(attempt);
          const d = item.data as { stem?: string; conjunction?: string };
          return (
            <li key={entry.attemptId} className="queue-entry">
              <p className="queue-meta">
                {getSkill(entry.skillId).title} · stem “{d.stem}” + <em>{d.conjunction}</em> · graded{' '}
                <strong className={verdict === 'correct' ? 'ok' : 'bad'}>{verdict}</strong>
              </p>
              <p className="queue-answer">“{answerText}”</p>
              <div className="row">
                <button
                  className="secondary"
                  onClick={() => persist(resolveAdultQueueEntry(profile, entry.attemptId))}
                >
                  Grade was right
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    persist(applyAdultOverride(profile, entry.attemptId, 'correct', Date.now()))
                  }
                >
                  Count it correct
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    persist(applyAdultOverride(profile, entry.attemptId, 'incorrect', Date.now()))
                  }
                >
                  Count it incorrect
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ProgressTab({ profile }: { profile: Profile }) {
  return (
    <div className="card">
      <h2>{profile.displayName} — grade {profile.grade}, content band {profile.settings.band}</h2>
      <table className="progress-table">
        <thead>
          <tr>
            <th>Skill</th>
            <th>Status</th>
            <th>Recent independent work</th>
            <th>Next review</th>
          </tr>
        </thead>
        <tbody>
          {SKILLS_IN_ORDER.map((def) => {
            const s = profile.skills[def.id];
            const status = skillStatus(profile, def.id);
            const window = s.independentWindow;
            return (
              <tr key={def.id}>
                <td>{def.title}</td>
                <td>{status}</td>
                <td>
                  {window.length > 0
                    ? window.map((w) => (w.correct ? '✓' : '✗')).join(' ')
                    : '—'}
                </td>
                <td>{s.reviewDueAt ? new Date(s.reviewDueAt).toLocaleDateString() : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="note">
        Total attempts: {profile.attempts.length} · Sessions: {profile.sessions.length}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PacksTab({ onPacksChanged }: { onPacksChanged: () => void }) {
  const [packs, setPacks] = useState<StoredPack[]>([]);
  const [json, setJson] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [topics, setTopics] = useState('');
  const [band, setBand] = useState<Band>('3-4');
  const [prompt, setPrompt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function refresh() {
    setPacks(await listPacks());
    onPacksChanged();
  }
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleImport() {
    setErrors([]);
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      setErrors(['Not valid JSON. Paste exactly what the LLM produced (a single JSON object).']);
      return;
    }
    const result = validatePack(parsed);
    if (!result.ok || !result.pack) {
      setErrors(result.errors.map((e) => `${e.path}: ${e.message}`));
      return;
    }
    await savePack({
      id: result.pack.id,
      pack: result.pack,
      importedAt: Date.now(),
      approved: reviewed,
    });
    setJson('');
    setReviewed(false);
    await refresh();
  }

  function handleGenerate() {
    setPrompt(
      generatePackPrompt({
        topics: topics.split(',').map((t) => t.trim()).filter(Boolean),
        band,
      }),
    );
    setCopied(false);
  }

  return (
    <>
      <div className="card">
        <h2>Make new exercises with your own AI account</h2>
        <p className="note">
          Pick topics your kid loves; we generate a prompt you paste into your own AI chat (any
          provider). Paste the JSON it returns below. Everything is strictly validated and nothing
          reaches your kid until you approve it.
        </p>
        <label className="field">
          Topics (comma separated)
          <input value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="soccer, dinosaurs, baking" />
        </label>
        <label className="field">
          Content band
          <select value={band} onChange={(e) => setBand(e.target.value as Band)}>
            <option value="3-4">Grades 3–4</option>
            <option value="5-6">Grades 5–6</option>
            <option value="7-8">Grades 7–8</option>
          </select>
        </label>
        <button className="primary" onClick={handleGenerate}>
          Generate prompt
        </button>
        {prompt && (
          <>
            <textarea className="prompt-out" readOnly value={prompt} rows={10} />
            <button
              className="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(prompt).then(() => setCopied(true));
              }}
            >
              {copied ? 'Copied ✓' : 'Copy prompt'}
            </button>
          </>
        )}
      </div>

      <div className="card">
        <h2>Import a pack</h2>
        <textarea
          className="prompt-out"
          value={json}
          onChange={(e) => setJson(e.target.value)}
          placeholder="Paste the pack JSON here…"
          rows={8}
        />
        <label className="rubric-line">
          <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
          I read through this content myself and it's appropriate for my kid.
        </label>
        <button className="primary" onClick={() => void handleImport()} disabled={json.trim().length === 0}>
          Validate &amp; import
        </button>
        {errors.length > 0 && (
          <div className="feedback feedback-incorrect">
            <p className="feedback-title">The pack was rejected:</p>
            <ul>
              {errors.slice(0, 12).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
              {errors.length > 12 && <li>…and {errors.length - 12} more.</li>}
            </ul>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Installed packs</h2>
        <ul className="queue-list">
          <li className="queue-entry">
            <p className="queue-meta">Core practice pack (built-in) · always on</p>
          </li>
          {packs.map((p) => (
            <li key={p.id} className="queue-entry">
              <p className="queue-meta">
                {p.pack.title} · {p.pack.items.length} items · {p.approved ? 'approved ✓' : 'NOT approved — hidden from kids'}
              </p>
              <div className="row">
                {!p.approved && (
                  <button
                    className="secondary"
                    onClick={() => void savePack({ ...p, approved: true }).then(refresh)}
                  >
                    Approve
                  </button>
                )}
                <button className="secondary" onClick={() => void deletePack(p.id).then(refresh)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

function SettingsTab({
  profile,
  onProfileChange,
}: {
  profile: Profile;
  onProfileChange: (p: Profile) => void;
}) {
  function update(patch: Partial<Profile['settings']>) {
    const next = { ...profile, settings: { ...profile.settings, ...patch } };
    onProfileChange(next);
    void saveProfile(next);
  }

  return (
    <div className="card">
      <h2>Settings for {profile.displayName}</h2>
      <label className="rubric-line">
        <input
          type="checkbox"
          checked={profile.settings.adultReviewEnabled}
          onChange={(e) => update({ adultReviewEnabled: e.target.checked })}
        />
        Queue writing for adult review (never blocks practice; you can adjust grades afterwards)
      </label>
      <label className="rubric-line">
        <input
          type="checkbox"
          checked={profile.settings.llmGradingEnabled}
          onChange={(e) => update({ llmGradingEnabled: e.target.checked })}
        />
        Allow AI feedback on sentences (feedback only — never affects mastery; not yet wired to a
        provider in this early version)
      </label>
      <label className="field">
        Content difficulty band (independent of skill position)
        <select
          value={profile.settings.band}
          onChange={(e) => update({ band: e.target.value as Profile['settings']['band'] })}
        >
          <option value="3-4">Grades 3–4</option>
          <option value="5-6">Grades 5–6</option>
          <option value="7-8">Grades 7–8</option>
        </select>
      </label>
      <p className="note">
        An 8th grader practicing early skills still gets 8th-grade-level sentences — skill position
        and content difficulty are separate dials.
      </p>
    </div>
  );
}
