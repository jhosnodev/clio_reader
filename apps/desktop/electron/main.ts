import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { join, dirname, extname } from 'path';
import { readFile, writeFile, mkdir, access, constants, readdir } from 'fs/promises';
import { existsSync, readFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { tmpdir, release } from 'os';
import { randomUUID } from 'crypto';
import type { FeedbackStatus } from '@clio-reader/domain';
import {
  createDatabase,
  DrizzleRepository,
  migrateJsonToSqlite,
} from '@clio-reader/storage/drizzle';
import Database from 'better-sqlite3';
import { coerceLocale, detectLocale, translate, type Locale } from '@clio-reader/i18n';
import {
  CLIO_PROTOCOL,
  findClioLink,
  obsidianLink,
  type AnnotationLink,
} from '@clio-reader/annotations';
import { AnnotationsExporter } from './annotations-exporter';
import { decideWebviewNavigation, isAllowedExternalUrl } from '@clio-reader/reader-core';

const __dirname = globalThis.__dirname ?? dirname(process.argv[1] ?? '');
const isDev = !app.isPackaged;

app.setName('clio-reader');

if (isDev) {
  app.setPath('userData', `${app.getPath('userData')}-dev`);
}

interface ObsidianSettings {
  readonly folder: string | null;
  readonly vault: string;
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;
  let repository: DrizzleRepository | null = null;
  let dialogLocale: Locale = 'es';
  let exporter: AnnotationsExporter | null = null;
  let obsidianSettings: ObsidianSettings = { folder: null, vault: '' };
  /** Enlace `clio://` a la espera de que la interfaz lo recoja. */
  let pendingLink: AnnotationLink | null = findClioLink(process.argv);

  function getDataPath(): string {
    const userDataPath = app.getPath('userData');
    return join(userDataPath, 'clio-reader');
  }

  function getStoragePath(): string {
    return getDataPath();
  }

  function getDbPath(): string {
    return join(getDataPath(), 'clio.db');
  }

  function getJsonStatePath(): string {
    return join(getDataPath(), 'clio-reader.state.json');
  }

  function getJsonBackupPath(): string {
    return join(getDataPath(), 'clio-reader.state.backup.json');
  }

  function getObsidianSettingsPath(): string {
    return join(getDataPath(), 'obsidian.json');
  }

  async function loadObsidianSettings(): Promise<void> {
    const path = getObsidianSettingsPath();
    if (!existsSync(path)) return;
    try {
      const stored = JSON.parse(await readFile(path, 'utf-8')) as Partial<ObsidianSettings>;
      obsidianSettings = {
        folder: typeof stored.folder === 'string' ? stored.folder : null,
        vault: typeof stored.vault === 'string' ? stored.vault : '',
      };
    } catch (err) {
      console.warn('[obsidian] ajustes ilegibles, se ignoran:', err);
    }
  }

  async function saveObsidianSettings(next: ObsidianSettings): Promise<void> {
    await ensureDataDir();
    await writeFile(getObsidianSettingsPath(), JSON.stringify(next), 'utf-8');
    obsidianSettings = next;
  }

  function obsidianState(): ObsidianSettings & { readonly error: string | null } {
    return { ...obsidianSettings, error: exporter?.lastError ?? null };
  }

  async function ensureDataDir(): Promise<void> {
    const dataPath = getDataPath();
    if (!existsSync(dataPath)) {
      await mkdir(dataPath, { recursive: true });
    }
  }

  function initDatabase(): DrizzleRepository {
    const dbPath = getDbPath();

    const migrationPath = join(__dirname, '0000_initial.sql');
    if (existsSync(migrationPath)) {
      const sqlite = new Database(dbPath);
      sqlite.pragma('journal_mode = WAL');
      sqlite.pragma('foreign_keys = ON');
      const migrationSQL = readFileSync(migrationPath, 'utf-8');
      sqlite.exec(migrationSQL);
      const userSettingsColumns = sqlite
        .prepare('PRAGMA table_info(user_settings)')
        .all() as Array<{ name: string }>;
      if (!userSettingsColumns.some((column) => column.name === 'locale')) {
        sqlite.exec('ALTER TABLE user_settings ADD COLUMN locale TEXT');
      }
      const notesColumns = sqlite.prepare('PRAGMA table_info(notes)').all() as Array<{
        name: string;
      }>;
      if (!notesColumns.some((column) => column.name === 'scope')) {
        sqlite.exec('ALTER TABLE notes ADD COLUMN scope TEXT');
      }
      sqlite.close();
    }

    const db = createDatabase(dbPath);
    return new DrizzleRepository(db);
  }

  async function migrateExistingJson(): Promise<void> {
    if (!repository) return;

    const jsonPath = getJsonStatePath();
    const backupPath = getJsonBackupPath();

    if (existsSync(jsonPath)) {
      console.log('[main] Found existing JSON state, migrating to SQLite...');

      try {
        const result = await migrateJsonToSqlite(repository.rawDb, {
          jsonPath,
          backupPath,
        });

        if (result.migrated) {
          console.log(
            `[main] Migration complete: ${result.booksCount} books, ${result.notesCount} notes, ${result.bookmarksCount} bookmarks, ${result.highlightsCount} highlights`,
          );
        }
      } catch (err) {
        console.error('[main] Migration failed:', err);
      }
    }
  }

  function createWindow(): void {
    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      minWidth: 800,
      minHeight: 600,
      title: 'Clio Reader',
      show: false,
      ...(isDev ? { icon: join(__dirname, '../resources/icon.png') } : {}),
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        webviewTag: true,
      },
    });

    if (isDev) {
      mainWindow.loadURL('http://localhost:5173');
      mainWindow.webContents.openDevTools();
    } else {
      mainWindow.loadFile(join(__dirname, '../dist/index.html'));
    }

    mainWindow.once('ready-to-show', () => {
      mainWindow?.show();
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  }

  function readerPageUrl(): string {
    return isDev
      ? 'http://localhost:5173/reader.html'
      : pathToFileURL(join(__dirname, '../dist/reader.html')).href;
  }

  function openExternalSafely(url: string): void {
    shell.openExternal(url).catch((err) => {
      console.error('[main] openExternal falló:', err);
    });
  }

  function guardReaderNavigation(contents: Electron.WebContents): void {
    contents.on('will-navigate', (event, url) => {
      const decision = decideWebviewNavigation(url, readerPageUrl());
      if (decision === 'allow') return;
      event.preventDefault();
      if (decision === 'external') openExternalSafely(url);
      else console.warn('[main] navegación del lector bloqueada:', url);
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedExternalUrl(url)) openExternalSafely(url);
      return { action: 'deny' };
    });
  }

  function setupIpcHandlers(): void {
    ipcMain.handle('pick-file', async () => {
      console.log('[main] pick-file handler invoked');
      try {
        if (!mainWindow) {
          console.error('[main] mainWindow is null');
          return null;
        }
        const result = await dialog.showOpenDialog(mainWindow, {
          title: translate(dialogLocale, 'native.selectBook'),
          filters: [
            {
              name: translate(dialogLocale, 'native.books'),
              extensions: ['epub', 'pdf', 'cbz', 'md'],
            },
            { name: 'EPUB', extensions: ['epub'] },
            { name: 'PDF', extensions: ['pdf'] },
            { name: 'CBZ', extensions: ['cbz'] },
            { name: 'Markdown', extensions: ['md'] },
          ],
          properties: ['openFile', 'multiSelections'],
        });

        console.log('[main] dialog result:', result);

        if (result.canceled || result.filePaths.length === 0) {
          return null;
        }

        return result.filePaths.map((filePath) => ({
          uri: `file://${filePath}`,
          name: filePath.split(/[\\/]/).pop() ?? 'unknown',
          filePath,
        }));
      } catch (err) {
        console.error('[main] pick-file error:', err);
        return null;
      }
    });

    ipcMain.handle('pick-folder', async () => {
      console.log('[main] pick-folder handler invoked');
      try {
        if (!mainWindow) {
          console.error('[main] mainWindow is null');
          return null;
        }
        const result = await dialog.showOpenDialog(mainWindow, {
          title: translate(dialogLocale, 'native.selectFolder'),
          properties: ['openDirectory'],
        });

        console.log('[main] folder dialog result:', result);

        if (result.canceled || result.filePaths.length === 0) {
          return null;
        }

        return result.filePaths[0] ?? null;
      } catch (err) {
        console.error('[main] pick-folder error:', err);
        return null;
      }
    });

    ipcMain.handle('read-folder-books', async (_event, folderPath: string) => {
      console.log('[main] read-folder-books handler invoked for:', folderPath);
      try {
        const supportedExtensions = new Set(['.epub', '.pdf', '.cbz', '.md']);
        const entries = await readdir(folderPath, { withFileTypes: true });
        const files: { uri: string; name: string; filePath: string }[] = [];

        for (const entry of entries) {
          if (entry.isFile()) {
            const ext = extname(entry.name).toLowerCase();
            if (supportedExtensions.has(ext)) {
              const filePath = join(folderPath, entry.name);
              files.push({
                uri: `file://${filePath}`,
                name: entry.name,
                filePath,
              });
            }
          }
        }

        console.log('[main] found', files.length, 'supported books in folder');
        return files;
      } catch (err) {
        console.error('[main] read-folder-books error:', err);
        return [];
      }
    });

    ipcMain.handle('read-file', async (_event, uri: string) => {
      const filePath = uri.startsWith('file://') ? uri.slice(7) : uri;
      const buffer = await readFile(filePath);
      return buffer;
    });

    ipcMain.handle('write-file-temp', async (_event, buffer: ArrayBuffer, ext: string) => {
      const tempDir = join(tmpdir(), 'clio-reader');
      if (!existsSync(tempDir)) {
        await mkdir(tempDir, { recursive: true });
      }
      const fileName = `${randomUUID()}.${ext}`;
      const tempPath = join(tempDir, fileName);
      await writeFile(tempPath, Buffer.from(buffer));
      return tempPath;
    });

    ipcMain.handle('read-storage', async (_event, key: string) => {
      await ensureDataDir();
      const filePath = join(getDataPath(), `${key}.json`);
      if (!existsSync(filePath)) {
        return undefined;
      }
      const content = await readFile(filePath, 'utf-8');
      return content;
    });

    ipcMain.handle('write-storage', async (_event, key: string, value: string) => {
      await ensureDataDir();
      const filePath = join(getDataPath(), `${key}.json`);
      await writeFile(filePath, value, 'utf-8');
    });

    ipcMain.handle('delete-storage', async (_event, key: string) => {
      await ensureDataDir();
      const filePath = join(getDataPath(), `${key}.json`);
      if (existsSync(filePath)) {
        await import('fs/promises').then((fs) => fs.unlink(filePath));
      }
    });

    ipcMain.handle('get-storage-path', () => {
      return getStoragePath();
    });

    ipcMain.handle('check-file-exists', async (_event, uri: string) => {
      try {
        const filePath = uri.startsWith('file://') ? uri.slice(7) : uri;
        const normalizedPath =
          process.platform === 'win32' && filePath.startsWith('/') ? filePath.slice(1) : filePath;
        await access(normalizedPath, constants.F_OK);
        return { exists: true };
      } catch {
        return { exists: false };
      }
    });
    ipcMain.handle('save-file', async (_event, data: { defaultPath: string; content: string }) => {
      if (!mainWindow) return null;
      const result = await dialog.showSaveDialog(mainWindow, {
        defaultPath: data.defaultPath,
        filters: [
          { name: 'Markdown', extensions: ['md'] },
          { name: translate(dialogLocale, 'native.allFiles'), extensions: ['*'] },
        ],
      });
      if (result.canceled || !result.filePath) return null;
      await writeFile(result.filePath, data.content, 'utf-8');
      return result.filePath;
    });

    ipcMain.handle(
      'open-file',
      async (_event, data?: { filters?: Array<{ name: string; extensions: string[] }> }) => {
        if (!mainWindow) return null;
        const result = await dialog.showOpenDialog(mainWindow, {
          filters: data?.filters ?? [{ name: 'Markdown', extensions: ['md'] }],
          properties: ['openFile'],
        });
        if (result.canceled || result.filePaths.length === 0) return null;
        const filePath = result.filePaths[0]!;
        const content = await readFile(filePath, 'utf-8');
        return { filePath, content };
      },
    );

    ipcMain.handle('repo:list-books', async () => {
      if (!repository) throw new Error('Database not initialized');
      return repository.listBooks();
    });

    ipcMain.handle('repo:get-book', async (_event, bookId: string) => {
      if (!repository) throw new Error('Database not initialized');
      return repository.getBook(bookId);
    });

    ipcMain.handle('repo:upsert-book', async (_event, book) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.upsertBook(book);
    });

    ipcMain.handle('repo:remove-book', async (_event, bookId: string) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.removeBook(bookId);
    });

    ipcMain.handle('repo:get-progress', async (_event, bookId: string) => {
      if (!repository) throw new Error('Database not initialized');
      return repository.getProgress(bookId);
    });

    ipcMain.handle('repo:save-progress', async (_event, progress) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveProgress(progress);
    });

    ipcMain.handle('repo:list-all-progress', async () => {
      if (!repository) throw new Error('Database not initialized');
      return repository.listAllProgress();
    });

    ipcMain.handle('repo:get-global-preferences', async () => {
      if (!repository) throw new Error('Database not initialized');
      return repository.getGlobalPreferences();
    });

    ipcMain.handle('repo:save-global-preferences', async (_event, preferences) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveGlobalPreferences(preferences);
    });

    ipcMain.handle('repo:get-book-preferences', async (_event, bookId: string) => {
      if (!repository) throw new Error('Database not initialized');
      return repository.getBookPreferences(bookId);
    });

    ipcMain.handle('repo:save-book-preferences', async (_event, bookId: string, preferences) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveBookPreferences(bookId, preferences);
    });

    ipcMain.handle('repo:list-all-bookmarks', async () => {
      if (!repository) throw new Error('Database not initialized');
      return repository.listAllBookmarks();
    });

    ipcMain.handle('repo:list-bookmarks', async (_event, bookId: string) => {
      if (!repository) throw new Error('Database not initialized');
      return repository.listBookmarks(bookId);
    });

    ipcMain.handle('repo:save-bookmark', async (_event, bookmark) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveBookmark(bookmark);
      exporter?.schedule(bookmark.bookId);
    });

    ipcMain.handle('repo:remove-bookmark', async (_event, bookmarkId: string) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.removeBookmark(bookmarkId);
      exporter?.schedule();
    });

    ipcMain.handle('repo:list-notes', async (_event, bookId: string) => {
      if (!repository) throw new Error('Database not initialized');
      return repository.listNotes(bookId);
    });

    ipcMain.handle('repo:save-note', async (_event, note) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveNote(note);
      exporter?.schedule(note.bookId);
    });

    ipcMain.handle('repo:remove-note', async (_event, noteId: string) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.removeNote(noteId);
      exporter?.schedule();
    });

    ipcMain.handle('repo:list-highlights', async (_event, bookId: string) => {
      if (!repository) throw new Error('Database not initialized');
      return repository.listHighlights(bookId);
    });

    ipcMain.handle('repo:save-highlight', async (_event, highlight) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveHighlight(highlight);
      exporter?.schedule(highlight.bookId);
    });

    ipcMain.handle('repo:remove-highlight', async (_event, highlightId: string) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.removeHighlight(highlightId);
      exporter?.schedule();
    });

    ipcMain.handle('repo:get-user-settings', async () => {
      if (!repository) throw new Error('Database not initialized');
      return repository.getUserSettings();
    });

    ipcMain.handle('repo:save-user-settings', async (_event, settings) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveUserSettings(settings);
      const savedLocale = coerceLocale((settings as { locale?: string } | undefined)?.locale);
      if (savedLocale) dialogLocale = savedLocale;
    });

    ipcMain.handle('repo:save-feedback', async (_event, feedback) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.saveFeedback(feedback);
    });

    ipcMain.handle('repo:list-feedback', async () => {
      if (!repository) throw new Error('Database not initialized');
      return repository.listFeedback();
    });

    ipcMain.handle('repo:count-feedback-by-status', async (_event, status: FeedbackStatus) => {
      if (!repository) throw new Error('Database not initialized');
      return repository.countFeedbackByStatus(status);
    });

    ipcMain.handle(
      'repo:update-feedback-status',
      async (_event, feedbackId: string, status: FeedbackStatus, githubIssueUrl?: string) => {
        if (!repository) throw new Error('Database not initialized');
        await repository.updateFeedbackStatus(feedbackId, status, githubIssueUrl);
      },
    );

    ipcMain.handle('repo:delete-feedback', async (_event, feedbackId: string) => {
      if (!repository) throw new Error('Database not initialized');
      await repository.removeFeedback(feedbackId);
    });

    ipcMain.handle('open-external', async (_event, url: unknown) => {
      if (typeof url !== 'string' || !isAllowedExternalUrl(url)) return false;
      await shell.openExternal(url);
      return true;
    });

    ipcMain.handle('take-clio-link', () => {
      const link = pendingLink;
      pendingLink = null;
      return link;
    });

    ipcMain.handle('obsidian:get-settings', () => obsidianState());

    ipcMain.handle('obsidian:choose-folder', async () => {
      if (!mainWindow) return obsidianState();
      const result = await dialog.showOpenDialog(mainWindow, {
        title: translate(dialogLocale, 'obsidian.chooseFolder'),
        properties: ['openDirectory', 'createDirectory'],
        ...(obsidianSettings.folder ? { defaultPath: obsidianSettings.folder } : {}),
      });
      const folder = result.filePaths[0];
      if (result.canceled || !folder) return obsidianState();
      await saveObsidianSettings({ ...obsidianSettings, folder });
      exporter?.setFolder(folder);
      exporter?.schedule();
      await exporter?.flush();
      return obsidianState();
    });

    ipcMain.handle('obsidian:disable', async () => {
      await saveObsidianSettings({ ...obsidianSettings, folder: null });
      exporter?.setFolder(null);
      return obsidianState();
    });

    ipcMain.handle('obsidian:set-vault', async (_event, vault: unknown) => {
      if (typeof vault === 'string') {
        await saveObsidianSettings({ ...obsidianSettings, vault: vault.trim() });
      }
      return obsidianState();
    });

    // Canal propio: `open-external` no admite obsidian:, para que un libro no pueda lanzarlo.
    ipcMain.handle('obsidian:open', async (_event, bookId: unknown, annotationId: unknown) => {
      if (typeof bookId !== 'string' || typeof annotationId !== 'string') return false;
      await exporter?.flush();
      try {
        await shell.openExternal(obsidianLink({ bookId, annotationId }, obsidianSettings.vault));
        return true;
      } catch (err) {
        console.error('[obsidian] no se pudo abrir Obsidian:', err);
        return false;
      }
    });

    ipcMain.handle('get-app-info', () => {
      return {
        version: app.getVersion(),
        platform: process.platform,
        osVersion: release(),
      };
    });
  }

  app.on('second-instance', (_event, argv) => {
    const link = findClioLink(argv);
    if (link) {
      pendingLink = link;
      mainWindow?.webContents.send('clio-link');
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    // En Linux lo registra el .desktop del paquete (ver electron-builder.yml).
    if (app.isPackaged && process.platform === 'win32') {
      app.setAsDefaultProtocolClient(CLIO_PROTOCOL);
    }

    await ensureDataDir();
    repository = initDatabase();

    dialogLocale = detectLocale(app.getLocale());
    try {
      const storedLocale = coerceLocale((await repository.getUserSettings()).locale);
      if (storedLocale) dialogLocale = storedLocale;
    } catch (err) {
      console.warn('[main] no se pudo leer el ajuste de idioma:', err);
    }

    // Reenvía la consola de cualquier webContents (incluido el <webview> del lector)
    // al proceso principal para ver los errores del lector en la terminal.
    app.on('web-contents-created', (_event, contents) => {
      contents.on('console-message', (_e, _level, message, line, sourceId) => {
        const tag = contents.getType() === 'webview' ? '[reader-webview]' : '[contents]';
        console.log(tag, message, `${sourceId}:${line}`);
      });
      if (contents.getType() === 'webview') guardReaderNavigation(contents);
    });

    await migrateExistingJson().catch((err) => {
      console.error('[main] Migration failed:', err);
    });
    await loadObsidianSettings();
    exporter = new AnnotationsExporter({ repository, getLocale: () => dialogLocale });
    exporter.setFolder(obsidianSettings.folder);
    exporter.schedule();
    setupIpcHandlers();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      } else if (mainWindow) {
        mainWindow.webContents.send('app-resume');
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', (event) => {
    if (exporter?.hasPending) {
      // `flush` vacía lo pendiente aunque falle, así que la segunda vez sí se cierra.
      event.preventDefault();
      void exporter.flush().finally(() => app.quit());
      return;
    }
    if (mainWindow) {
      mainWindow.webContents.send('app-suspend');
    }
  });
}
