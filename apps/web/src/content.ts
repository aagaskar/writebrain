/**
 * Content assembly: the built-in pack plus any imported, adult-approved
 * packs. The built-in pack is validated at startup in dev builds — content
 * bugs should never reach a kid silently.
 */

import { validatePack, type ContentPack, type ExerciseItem } from '@writebrain/engine';
import builtinRaw from './content/builtin-pack.json';
import type { StoredPack } from './db';

export function builtinPack(): ContentPack {
  const result = validatePack(builtinRaw);
  if (!result.ok || !result.pack) {
    throw new Error(
      `Built-in pack failed validation: ${result.errors
        .map((e) => `${e.path}: ${e.message}`)
        .join('; ')}`,
    );
  }
  return result.pack;
}

/** All items usable right now: built-in plus approved imports. */
export function allItems(imported: StoredPack[]): ExerciseItem[] {
  const items = [...builtinPack().items];
  for (const stored of imported) {
    if (stored.approved) items.push(...stored.pack.items);
  }
  return items;
}
