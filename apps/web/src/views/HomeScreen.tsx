/**
 * Kid home: progress at a glance, start a session, export profile.
 */

import {
  dueReviews,
  exportProfile,
  frontierSkill,
  getSkill,
  skillStatus,
  SKILLS_IN_ORDER,
  type Profile,
} from '@writebrain/engine';

interface Props {
  profile: Profile;
  onStart: () => void;
  onSwitchProfile: () => void;
  onAdult: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  locked: '🔒 Locked',
  ready: 'Up next',
  worked: '📖 Learning',
  faded: '✏️ Practicing with help',
  independent: '💪 Practicing on my own',
  provisional: '🔎 Checking what you know',
  mastered: '⭐ Mastered',
};

export function downloadProfileExport(profile: Profile) {
  const data = exportProfile(profile, Date.now());
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `writebrain-${profile.displayName.replace(/\W+/g, '-').toLowerCase()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function HomeScreen({ profile, onStart, onSwitchProfile, onAdult }: Props) {
  const reviews = dueReviews(profile, Date.now());
  const frontier = frontierSkill(profile);

  return (
    <div className="screen">
      <header className="home-header">
        <h1>Hi, {profile.displayName}! 👋</h1>
        <div className="row">
          <button className="link" onClick={onSwitchProfile}>
            Switch kid
          </button>
          <button className="link" onClick={onAdult}>
            Adult area
          </button>
        </div>
      </header>

      <div className="card start-card">
        {reviews.length > 0 ? (
          <p>
            You have <strong>{reviews.length}</strong> quick {reviews.length === 1 ? 'check' : 'checks'} waiting,
            then {frontier ? `more “${getSkill(frontier).title}”` : 'you are all caught up'}.
          </p>
        ) : frontier ? (
          <p>
            Today: <strong>{getSkill(frontier).title}</strong> — {getSkill(frontier).description}
          </p>
        ) : (
          <p>Everything is mastered — reviews will pop up as they come due. 🎉</p>
        )}
        <button className="primary big" onClick={onStart}>
          Start practicing
        </button>
      </div>

      <div className="card">
        <h2>Your writing path</h2>
        <ul className="skill-list">
          {SKILLS_IN_ORDER.map((def) => {
            const status = skillStatus(profile, def.id);
            const state = profile.skills[def.id];
            return (
              <li key={def.id} className={`skill-row status-${status}`}>
                <span className="skill-title">{def.title}</span>
                <span className="skill-status">
                  {STATUS_LABEL[status] ?? status}
                  {status === 'mastered' && state.reviewDueAt !== null && (
                    <span className="review-when">
                      {' '}
                      · review {state.reviewDueAt <= Date.now() ? 'due now' : formatWhen(state.reviewDueAt)}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="row footer-row">
        <button className="secondary" onClick={() => downloadProfileExport(profile)}>
          Export my progress
        </button>
      </div>
    </div>
  );
}

function formatWhen(at: number): string {
  const days = Math.round((at - Date.now()) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}
