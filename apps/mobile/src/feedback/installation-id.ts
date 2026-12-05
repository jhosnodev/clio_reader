import type { KeyValueStore } from '@clio-reader/storage';

import { createExpoKVStore } from '../bridges/storage';

const STORAGE_KEY = 'clio-installation-id';

let cached: string | null = null;
let store: KeyValueStore | null = null;

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export async function getInstallationId(): Promise<string> {
  if (cached) return cached;
  if (!store) store = createExpoKVStore();
  const existing = await store.get(STORAGE_KEY);
  if (existing && existing.length > 0) {
    cached = existing;
    return existing;
  }
  const id = generateId();
  await store.set(STORAGE_KEY, id);
  cached = id;
  return id;
}
