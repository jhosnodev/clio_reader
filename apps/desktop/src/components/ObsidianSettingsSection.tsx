import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { useT } from '../i18n';

interface ObsidianSettingsSectionProps {
  readonly onChange: (settings: ObsidianState) => void;
}

/** Carpeta que Clio mantiene al día para el plugin de Obsidian. */
export function ObsidianSettingsSection({
  onChange,
}: ObsidianSettingsSectionProps): JSX.Element | null {
  const { t } = useT();
  const [settings, setSettings] = useState<ObsidianState | null>(null);
  const [vault, setVault] = useState('');
  const [busy, setBusy] = useState(false);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    window.electronAPI.obsidian
      .getSettings()
      .then((loaded) => {
        if (cancelled) return;
        setSettings(loaded);
        setVault(loaded.vault);
      })
      .catch((err) => console.error('[obsidian] error leyendo ajustes:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!settings) return null;

  /** Las acciones van en cola: cada una parte de lo que guardó la anterior. */
  const enqueue = (action: () => Promise<ObsidianState>): Promise<void> => {
    queueRef.current = queueRef.current.then(async () => {
      try {
        const next = await action();
        setSettings(next);
        onChange(next);
      } catch (err) {
        console.error('[obsidian] error guardando ajustes:', err);
      }
    });
    return queueRef.current;
  };

  const run = async (action: () => Promise<ObsidianState>): Promise<void> => {
    setBusy(true);
    await enqueue(action);
    setBusy(false);
  };

  const { obsidian } = window.electronAPI;
  return (
    <section style={S.section}>
      <h3 style={S.title}>{t('obsidian.title')}</h3>
      <p style={S.desc}>{t('obsidian.desc')}</p>
      {settings.folder && <div style={S.folder}>{settings.folder}</div>}
      {settings.error && (
        <p style={S.desc} role="alert">
          {t('obsidian.error', { error: settings.error })}
        </p>
      )}
      <div style={S.row}>
        <button style={S.button} disabled={busy} onClick={() => void run(obsidian.chooseFolder)}>
          {t('obsidian.chooseFolder')}
        </button>
        {settings.folder && (
          <button style={S.button} disabled={busy} onClick={() => void run(obsidian.disable)}>
            {t('obsidian.disable')}
          </button>
        )}
      </div>
      {settings.folder && (
        <label style={S.label}>
          {t('obsidian.vault')}
          <input
            style={S.input}
            value={vault}
            onChange={(e) => setVault(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={() => {
              // Sin bloquear los botones: el clic que quita el foco puede ser en uno de ellos.
              if (vault.trim() !== settings.vault) void enqueue(() => obsidian.setVault(vault));
            }}
          />
        </label>
      )}
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  section: { marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--line)' },
  title: { margin: '0 0 6px', fontSize: 15, fontWeight: 600, color: 'var(--gold)' },
  desc: { margin: '0 0 12px', fontSize: 13, lineHeight: 1.5, color: 'var(--tx-lo)' },
  folder: { marginBottom: 12, fontSize: 13, overflowWrap: 'anywhere' },
  row: { display: 'flex', gap: 12 },
  button: {
    background: 'var(--ink-800)',
    color: 'var(--tx)',
    border: '1px solid var(--gold-dim)',
    padding: '8px 16px',
    borderRadius: 6,
    cursor: 'pointer',
  },
  label: { display: 'block', marginTop: 12, fontSize: 13, color: 'var(--tx-lo)' },
  input: {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    marginTop: 4,
    padding: 8,
    borderRadius: 6,
    border: '1px solid var(--line)',
    background: 'var(--ink-850)',
    color: 'var(--tx)',
    fontFamily: 'inherit',
  },
};
