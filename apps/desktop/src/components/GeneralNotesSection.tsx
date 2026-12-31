import { useState, type CSSProperties } from 'react';
import type { Note } from '@clio-reader/domain';
import { formatDate } from '@clio-reader/i18n';

import { useT } from '../i18n';

export interface GeneralNotesSectionProps {
  readonly notes: readonly Note[];
  readonly onCreate: (body: string) => Promise<boolean>;
  readonly onUpdate: (noteId: string, body: string) => Promise<boolean>;
  readonly onDelete: (noteId: string) => Promise<void>;
  /** Ausente si la conexión con Obsidian no está activada. */
  readonly onOpenInObsidian?: ((noteId: string) => void) | undefined;
}

/** Notas generales de un libro: sin página, se crean y editan aquí mismo. */
export function GeneralNotesSection({
  notes,
  onCreate,
  onUpdate,
  onDelete,
  onOpenInObsidian,
}: GeneralNotesSectionProps): JSX.Element {
  const { t, locale } = useT();
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');

  const ordered = [...notes].sort((a, b) => a.createdAt - b.createdAt);

  const handleCreate = async (): Promise<void> => {
    const body = draft.trim();
    if (!body || saving) return;
    setSaving(true);
    const ok = await onCreate(body);
    setSaving(false);
    if (ok) setDraft('');
  };

  const handleUpdate = async (noteId: string): Promise<void> => {
    const body = editBody.trim();
    if (!body || saving) return;
    setSaving(true);
    const ok = await onUpdate(noteId, body);
    setSaving(false);
    if (ok) setEditingId(null);
  };

  return (
    <section style={S.section} aria-labelledby="general-notes-title">
      <h2 id="general-notes-title" style={S.title}>
        {t('library.notes.general.title')}
      </h2>
      <p style={S.hint}>{t('library.notes.general.hint')}</p>

      {ordered.map((note) =>
        editingId === note.id ? (
          <div key={note.id} style={S.card}>
            <textarea
              style={S.textarea}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void handleUpdate(note.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              aria-label={t('library.notes.general.edit')}
              autoFocus
            />
            <div style={S.actions}>
              <button style={S.secondaryBtn} onClick={() => setEditingId(null)}>
                {t('library.notes.general.cancel')}
              </button>
              <button
                style={S.primaryBtn}
                onClick={() => void handleUpdate(note.id)}
                disabled={!editBody.trim() || saving}
              >
                {t('library.notes.general.save')}
              </button>
            </div>
          </div>
        ) : (
          <div key={note.id} style={S.card}>
            <div style={S.body}>{note.body}</div>
            <div style={S.footer}>
              <span style={S.date}>{formatDate(note.createdAt, locale)}</span>
              <div style={S.actions}>
                {onOpenInObsidian && (
                  <button
                    style={S.iconBtn}
                    onClick={() => onOpenInObsidian(note.id)}
                    aria-label={t('obsidian.open')}
                    title={t('obsidian.open')}
                  >
                    <OpenInObsidianIcon />
                  </button>
                )}
                <button
                  style={S.iconBtn}
                  onClick={() => {
                    setEditingId(note.id);
                    setEditBody(note.body);
                  }}
                  aria-label={t('library.notes.general.edit')}
                  title={t('library.notes.general.edit')}
                >
                  <svg {...ICON}>
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                </button>
                <button
                  style={S.iconBtn}
                  onClick={() => void onDelete(note.id)}
                  aria-label={t('library.notes.general.delete')}
                  title={t('library.notes.general.delete')}
                >
                  <svg {...ICON}>
                    <path d="M3 6h18" />
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        ),
      )}

      <div style={S.composer}>
        <textarea
          style={S.textarea}
          value={draft}
          placeholder={t('library.notes.general.placeholder')}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void handleCreate();
          }}
          aria-label={t('library.notes.general.placeholder')}
        />
        <div style={S.actions}>
          <button
            style={S.primaryBtn}
            onClick={() => void handleCreate()}
            disabled={!draft.trim() || saving}
          >
            {t('library.notes.general.add')}
          </button>
        </div>
      </div>
    </section>
  );
}

const ICON = {
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

export function OpenInObsidianIcon(): JSX.Element {
  return (
    <svg {...ICON}>
      <path d="M14 4h6v6" />
      <path d="M20 4l-9 9" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}

const S: Record<string, CSSProperties> = {
  section: {
    marginBottom: 24,
    padding: '16px 18px',
    borderRadius: 12,
    background: 'var(--ink-850)',
    border: '1px solid var(--line)',
    borderLeft: '3px solid var(--verdigris)',
  },
  title: {
    margin: 0,
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '.06em',
    textTransform: 'uppercase',
    color: 'var(--tx-lo)',
  },
  hint: { margin: '4px 0 12px', fontSize: 12.5, color: 'var(--tx-lo)' },
  card: {
    padding: '10px 12px',
    marginBottom: 10,
    borderRadius: 8,
    background: 'var(--ink-900)',
    border: '1px solid var(--line)',
  },
  body: {
    fontSize: 14,
    lineHeight: 1.5,
    color: 'var(--tx)',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  date: { fontSize: 11.5, color: 'var(--tx-lo)' },
  composer: { marginTop: 4 },
  textarea: {
    width: '100%',
    minHeight: 64,
    boxSizing: 'border-box',
    padding: 10,
    borderRadius: 8,
    border: '1px solid var(--line)',
    background: 'var(--ink-900)',
    color: 'var(--tx)',
    fontFamily: 'inherit',
    fontSize: 14,
    resize: 'vertical',
  },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6 },
  primaryBtn: {
    padding: '7px 14px',
    borderRadius: 8,
    border: 'none',
    background: 'var(--gold)',
    color: 'var(--on-gold)',
    fontFamily: 'inherit',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  secondaryBtn: {
    padding: '7px 14px',
    borderRadius: 8,
    border: '1px solid var(--line)',
    background: 'transparent',
    color: 'var(--tx)',
    fontFamily: 'inherit',
    fontSize: 13,
    cursor: 'pointer',
  },
  iconBtn: {
    width: 26,
    height: 26,
    display: 'grid',
    placeItems: 'center',
    borderRadius: 6,
    border: 'none',
    background: 'transparent',
    color: 'var(--tx-lo)',
    cursor: 'pointer',
  },
};
