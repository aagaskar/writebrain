import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ExerciseItem, Profile } from '@writebrain/engine';
import { listPacks, listProfiles, type StoredPack } from './db';
import { allItems } from './content';
import { ProfilesScreen } from './views/ProfilesScreen';
import { HomeScreen } from './views/HomeScreen';
import { SessionScreen } from './views/SessionScreen';
import { AdultScreen } from './views/AdultScreen';

type Screen = 'profiles' | 'home' | 'session' | 'adult';

export default function App() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [current, setCurrent] = useState<Profile | null>(null);
  const [screen, setScreen] = useState<Screen>('profiles');
  const [packs, setPacks] = useState<StoredPack[]>([]);

  const refreshProfiles = useCallback(async () => {
    setProfiles(await listProfiles());
  }, []);
  const refreshPacks = useCallback(async () => {
    setPacks(await listPacks());
  }, []);

  useEffect(() => {
    void refreshProfiles();
    void refreshPacks();
  }, [refreshProfiles, refreshPacks]);

  const items: ExerciseItem[] = useMemo(() => allItems(packs), [packs]);

  const handleProfileChange = useCallback((p: Profile) => {
    setCurrent(p);
    setProfiles((list) => (list ? list.map((x) => (x.id === p.id ? p : x)) : list));
  }, []);

  if (profiles === null) {
    return <div className="app-loading">Loading…</div>;
  }

  if (screen === 'profiles' || current === null) {
    return (
      <ProfilesScreen
        profiles={profiles}
        onSelect={(p) => {
          setCurrent(p);
          setScreen('home');
        }}
        onProfilesChanged={() => void refreshProfiles()}
      />
    );
  }

  if (screen === 'session') {
    return (
      <SessionScreen
        profile={current}
        items={items}
        onProfileChange={handleProfileChange}
        onExit={() => setScreen('home')}
      />
    );
  }

  if (screen === 'adult') {
    return (
      <AdultScreen
        profile={current}
        items={items}
        onProfileChange={handleProfileChange}
        onPacksChanged={() => void refreshPacks()}
        onExit={() => setScreen('home')}
      />
    );
  }

  return (
    <HomeScreen
      profile={current}
      onStart={() => setScreen('session')}
      onSwitchProfile={() => {
        setCurrent(null);
        setScreen('profiles');
      }}
      onAdult={() => setScreen('adult')}
    />
  );
}
