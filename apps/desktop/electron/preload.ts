import { contextBridge, ipcRenderer } from 'electron';

interface ObsidianState {
  readonly folder: string | null;
  readonly vault: string;
  readonly error: string | null;
}

const electronAPI = {
  pickFile: (): Promise<Array<{ uri: string; name: string; filePath: string }> | null> => {
    return ipcRenderer.invoke('pick-file');
  },

  pickFolder: (): Promise<string | null> => {
    return ipcRenderer.invoke('pick-folder');
  },

  readFolderBooks: (
    folderPath: string,
  ): Promise<Array<{ uri: string; name: string; filePath: string }>> => {
    return ipcRenderer.invoke('read-folder-books', folderPath);
  },

  readFile: (uri: string): Promise<ArrayBuffer> => {
    return ipcRenderer.invoke('read-file', uri);
  },

  writeFileTemp: (buffer: ArrayBuffer, ext: string): Promise<string> => {
    return ipcRenderer.invoke('write-file-temp', buffer, ext);
  },

  readStorage: (key: string): Promise<string | undefined> => {
    return ipcRenderer.invoke('read-storage', key);
  },

  writeStorage: (key: string, value: string): Promise<void> => {
    return ipcRenderer.invoke('write-storage', key, value);
  },

  deleteStorage: (key: string): Promise<void> => {
    return ipcRenderer.invoke('delete-storage', key);
  },

  getStoragePath: (): Promise<string> => {
    return ipcRenderer.invoke('get-storage-path');
  },

  checkFileExists: (uri: string): Promise<{ exists: boolean }> => {
    return ipcRenderer.invoke('check-file-exists', uri);
  },

  onSuspend: (callback: () => void): void => {
    ipcRenderer.on('app-suspend', () => callback());
  },

  onResume: (callback: () => void): void => {
    ipcRenderer.on('app-resume', () => callback());
  },

  saveFile: (data: { defaultPath: string; content: string }): Promise<string | null> => {
    return ipcRenderer.invoke('save-file', data);
  },
  openFile: (data?: {
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<{ filePath: string; content: string } | null> => {
    return ipcRenderer.invoke('open-file', data);
  },
  removeAllListeners: (channel: string): void => {
    ipcRenderer.removeAllListeners(channel);
  },

  takeClioLink: (): Promise<{ bookId: string; annotationId?: string } | null> => {
    return ipcRenderer.invoke('take-clio-link');
  },

  onClioLink: (callback: () => void): (() => void) => {
    const listener = (): void => callback();
    ipcRenderer.on('clio-link', listener);
    return () => ipcRenderer.removeListener('clio-link', listener);
  },

  obsidian: {
    getSettings: (): Promise<ObsidianState> => {
      return ipcRenderer.invoke('obsidian:get-settings');
    },

    chooseFolder: (): Promise<ObsidianState> => {
      return ipcRenderer.invoke('obsidian:choose-folder');
    },

    disable: (): Promise<ObsidianState> => {
      return ipcRenderer.invoke('obsidian:disable');
    },

    setVault: (vault: string): Promise<ObsidianState> => {
      return ipcRenderer.invoke('obsidian:set-vault', vault);
    },

    open: (bookId: string, annotationId: string): Promise<boolean> => {
      return ipcRenderer.invoke('obsidian:open', bookId, annotationId);
    },
  },

  getAppInfo: (): Promise<{ version: string; platform: string; osVersion: string }> => {
    return ipcRenderer.invoke('get-app-info');
  },

  repo: {
    listBooks: (): Promise<readonly unknown[]> => {
      return ipcRenderer.invoke('repo:list-books');
    },

    getBook: (bookId: string): Promise<unknown | undefined> => {
      return ipcRenderer.invoke('repo:get-book', bookId);
    },

    upsertBook: (book: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:upsert-book', book);
    },

    removeBook: (bookId: string): Promise<void> => {
      return ipcRenderer.invoke('repo:remove-book', bookId);
    },

    getProgress: (bookId: string): Promise<unknown | undefined> => {
      return ipcRenderer.invoke('repo:get-progress', bookId);
    },

    saveProgress: (progress: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-progress', progress);
    },

    listAllProgress: (): Promise<readonly unknown[]> => {
      return ipcRenderer.invoke('repo:list-all-progress');
    },

    getGlobalPreferences: (): Promise<unknown> => {
      return ipcRenderer.invoke('repo:get-global-preferences');
    },

    saveGlobalPreferences: (preferences: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-global-preferences', preferences);
    },

    getBookPreferences: (bookId: string): Promise<unknown> => {
      return ipcRenderer.invoke('repo:get-book-preferences', bookId);
    },

    saveBookPreferences: (bookId: string, preferences: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-book-preferences', bookId, preferences);
    },

    listAllBookmarks: (): Promise<readonly unknown[]> => {
      return ipcRenderer.invoke('repo:list-all-bookmarks');
    },

    listBookmarks: (bookId: string): Promise<readonly unknown[]> => {
      return ipcRenderer.invoke('repo:list-bookmarks', bookId);
    },

    saveBookmark: (bookmark: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-bookmark', bookmark);
    },

    removeBookmark: (bookmarkId: string): Promise<void> => {
      return ipcRenderer.invoke('repo:remove-bookmark', bookmarkId);
    },

    listNotes: (bookId: string): Promise<readonly unknown[]> => {
      return ipcRenderer.invoke('repo:list-notes', bookId);
    },

    saveNote: (note: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-note', note);
    },

    removeNote: (noteId: string): Promise<void> => {
      return ipcRenderer.invoke('repo:remove-note', noteId);
    },

    listHighlights: (bookId: string): Promise<readonly unknown[]> => {
      return ipcRenderer.invoke('repo:list-highlights', bookId);
    },

    saveHighlight: (highlight: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-highlight', highlight);
    },

    removeHighlight: (highlightId: string): Promise<void> => {
      return ipcRenderer.invoke('repo:remove-highlight', highlightId);
    },

    getUserSettings: (): Promise<unknown> => {
      return ipcRenderer.invoke('repo:get-user-settings');
    },

    saveUserSettings: (settings: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-user-settings', settings);
    },

    saveFeedback: (feedback: unknown): Promise<void> => {
      return ipcRenderer.invoke('repo:save-feedback', feedback);
    },

    listFeedback: (): Promise<readonly unknown[]> => {
      return ipcRenderer.invoke('repo:list-feedback');
    },

    countFeedbackByStatus: (status: string): Promise<number> => {
      return ipcRenderer.invoke('repo:count-feedback-by-status', status);
    },

    updateFeedbackStatus: (
      feedbackId: string,
      status: string,
      githubIssueUrl?: string,
    ): Promise<void> => {
      return ipcRenderer.invoke('repo:update-feedback-status', feedbackId, status, githubIssueUrl);
    },

    deleteFeedback: (feedbackId: string): Promise<void> => {
      return ipcRenderer.invoke('repo:delete-feedback', feedbackId);
    },
  },
};

export type ElectronAPI = typeof electronAPI;
contextBridge.exposeInMainWorld('electronAPI', electronAPI);
