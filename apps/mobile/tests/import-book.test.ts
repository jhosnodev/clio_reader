import { describe, expect, it, vi } from 'vitest';
import { LocalRepository, InMemoryKeyValueStore } from '@clio-reader/storage';

import type { MobileBridge } from '../src/bridges/mobile-bridge';
import { importFilesToLibrary, type ImportFilesProgress } from '../src/library/import-book';

const encoder = new TextEncoder();

function createBridge(files: Record<string, Uint8Array>): MobileBridge & {
  deleted: string[];
} {
  const deleted: string[] = [];
  return {
    platform: 'mobile',
    deleted,
    pickFile: vi.fn(),
    pickBookFiles: vi.fn(),
    pickBookFolder: vi.fn(),
    readFile: (uri: string) => Promise.resolve(files[uri.replace('stored:', '')]!),
    readFileBase64: vi.fn(),
    readFileText: vi.fn(),
    copyToStorage: (uri: string) => Promise.resolve(`stored:${uri}`),
    checkFileExists: vi.fn(),
    deleteFile: (uri: string) => {
      deleted.push(uri);
      return Promise.resolve();
    },
    getStoragePath: () => 'test',
    onSuspend: vi.fn(),
    onResume: vi.fn(),
  };
}

describe('importFilesToLibrary', () => {
  it('importa los válidos, descarta los ilegibles y borra su copia', async () => {
    const repository = new LocalRepository(new InMemoryKeyValueStore());
    const bridge = createBridge({
      'a.md': encoder.encode('# Primer libro\n\nTexto.'),
      'roto.epub': encoder.encode('esto no es un zip'),
      'b.md': encoder.encode('# Segundo libro\n\nTexto.'),
    });
    const progress: ImportFilesProgress[] = [];

    const result = await importFilesToLibrary(
      bridge,
      repository,
      [
        { uri: 'a.md', name: 'a.md' },
        { uri: 'roto.epub', name: 'roto.epub' },
        { uri: 'b.md', name: 'b.md' },
      ],
      (p) => progress.push(p),
    );

    expect(result).toEqual({ imported: 2, unreadable: ['roto.epub'], failed: [] });
    const titles = (await repository.listBooks()).map((book) => book.title).sort();
    expect(titles).toEqual(['Primer libro', 'Segundo libro']);
    expect(bridge.deleted).toEqual(['stored:roto.epub']);
    expect(progress.map((p) => `${p.done}/${p.total} ${p.current}`)).toEqual([
      '0/3 a.md',
      '1/3 roto.epub',
      '2/3 b.md',
    ]);
  });
});
