/// <reference types="vite/client" />

interface ObsidianState {
  readonly folder: string | null;
  readonly vault: string;
  readonly error: string | null;
}

interface ElectronAPI {
  pickFile(): Promise<Array<{ uri: string; name: string; filePath: string }> | null>;
  pickFolder(): Promise<string | null>;
  readFolderBooks(
    folderPath: string,
  ): Promise<Array<{ uri: string; name: string; filePath: string }>>;
  readFile(uri: string): Promise<ArrayBuffer>;
  writeFileTemp(buffer: ArrayBuffer, ext: string): Promise<string>;
  readStorage(key: string): Promise<string | undefined>;
  writeStorage(key: string, value: string): Promise<void>;
  deleteStorage(key: string): Promise<void>;
  getStoragePath(): Promise<string>;
  checkFileExists(uri: string): Promise<{ exists: boolean }>;
  onSuspend(callback: () => void): void;
  onResume(callback: () => void): void;
  saveFile(data: { defaultPath: string; content: string }): Promise<string | null>;
  openFile(data?: {
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<{ filePath: string; content: string } | null>;
  removeAllListeners(channel: string): void;
  openExternal(url: string): Promise<boolean>;
  takeClioLink(): Promise<{ bookId: string; annotationId?: string } | null>;
  onClioLink(callback: () => void): () => void;
  obsidian: {
    getSettings(): Promise<ObsidianState>;
    chooseFolder(): Promise<ObsidianState>;
    disable(): Promise<ObsidianState>;
    setVault(vault: string): Promise<ObsidianState>;
    open(bookId: string, annotationId: string): Promise<boolean>;
  };
  getAppInfo(): Promise<{ version: string; platform: string; osVersion: string }>;
  repo: {
    listBooks(): Promise<readonly unknown[]>;
    getBook(bookId: string): Promise<unknown | undefined>;
    upsertBook(book: unknown): Promise<void>;
    removeBook(bookId: string): Promise<void>;
    getProgress(bookId: string): Promise<unknown | undefined>;
    saveProgress(progress: unknown): Promise<void>;
    listAllProgress(): Promise<readonly unknown[]>;
    getGlobalPreferences(): Promise<unknown>;
    saveGlobalPreferences(preferences: unknown): Promise<void>;
    getBookPreferences(bookId: string): Promise<unknown>;
    saveBookPreferences(bookId: string, preferences: unknown): Promise<void>;
    listAllBookmarks(): Promise<readonly unknown[]>;
    listBookmarks(bookId: string): Promise<readonly unknown[]>;
    saveBookmark(bookmark: unknown): Promise<void>;
    removeBookmark(bookmarkId: string): Promise<void>;
    listNotes(bookId: string): Promise<readonly unknown[]>;
    saveNote(note: unknown): Promise<void>;
    removeNote(noteId: string): Promise<void>;
    listHighlights(bookId: string): Promise<readonly unknown[]>;
    saveHighlight(highlight: unknown): Promise<void>;
    removeHighlight(highlightId: string): Promise<void>;
    getUserSettings(): Promise<unknown>;
    saveUserSettings(settings: unknown): Promise<void>;
    saveFeedback(feedback: unknown): Promise<void>;
    listFeedback(): Promise<readonly unknown[]>;
    countFeedbackByStatus(status: string): Promise<number>;
    updateFeedbackStatus(
      feedbackId: string,
      status: string,
      githubIssueUrl?: string,
    ): Promise<void>;
    deleteFeedback(feedbackId: string): Promise<void>;
  };
}

interface Window {
  electronAPI: ElectronAPI;
}
