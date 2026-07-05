/**
 * IndexedDB persistence. All data lives locally in the browser — no server,
 * no accounts, no telemetry. Profiles are exportable/importable as JSON so
 * kids can move between browsers.
 */

import { openDB, type IDBPDatabase } from 'idb';
import type { ContentPack, Profile } from '@writebrain/engine';

const DB_NAME = 'writebrain';
const DB_VERSION = 1;

export interface StoredPack {
  id: string;
  pack: ContentPack;
  importedAt: number;
  /** Packs must be adult-reviewed on import before their items are used. */
  approved: boolean;
}

type DB = IDBPDatabase<unknown>;

let dbPromise: Promise<DB> | null = null;

function db(): Promise<DB> {
  dbPromise ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(database) {
      database.createObjectStore('profiles', { keyPath: 'id' });
      database.createObjectStore('packs', { keyPath: 'id' });
      database.createObjectStore('kv');
    },
  });
  return dbPromise;
}

export async function listProfiles(): Promise<Profile[]> {
  return (await (await db()).getAll('profiles')) as Profile[];
}

export async function saveProfile(profile: Profile): Promise<void> {
  await (await db()).put('profiles', profile);
}

export async function deleteProfile(id: string): Promise<void> {
  await (await db()).delete('profiles', id);
}

export async function listPacks(): Promise<StoredPack[]> {
  return (await (await db()).getAll('packs')) as StoredPack[];
}

export async function savePack(stored: StoredPack): Promise<void> {
  await (await db()).put('packs', stored);
}

export async function deletePack(id: string): Promise<void> {
  await (await db()).delete('packs', id);
}

export async function getKV<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}

export async function setKV<T>(key: string, value: T): Promise<void> {
  await (await db()).put('kv', value, key);
}

/** SHA-256 hex of the adult PIN. Client-side gate only — it deters kids from
 * wandering into adult settings; it is not a security boundary (the spec's
 * threat model is "curious kid", and all data is local anyway). */
export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`writebrain-pin:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
