import React, { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { ObsidianSettingsSection } from './ObsidianSettingsSection';

interface NotesExportDialogProps {
  readonly open: boolean;
  readonly bookTitle: string;
  readonly onExportMarkdown: () => void;
  readonly onImportMarkdown: () => void;
  readonly onObsidianChange: (settings: ObsidianState) => void;
  readonly onClose: () => void;
}

export function NotesExportDialog({
  open,
  bookTitle,
  onExportMarkdown,
  onImportMarkdown,
  onObsidianChange,
  onClose,
}: NotesExportDialogProps): JSX.Element | null {
  const { t } = useT();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);

  const busy = exporting || importing;

  useEffect(() => {
    if (!open || busy) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      // Al desmontar no hay blur: se fuerza para que se guarde el vault a medio escribir.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleExport = async () => {
    try {
      setExporting(true);
      await onExportMarkdown();
    } finally {
      setExporting(false);
      onClose();
    }
  };

  const handleImport = async () => {
    try {
      setImporting(true);
      await onImportMarkdown();
    } finally {
      setImporting(false);
      onClose();
    }
  };

  return (
    <div style={backdropStyle}>
      <div style={dialogStyle} role="dialog" aria-modal="true" aria-labelledby="export-title">
        <h2 id="export-title" style={titleStyle}>
          {t('export.title')}
        </h2>
        <p style={descStyle}>
          {t('export.descPrefix')} <strong>{bookTitle}</strong> {t('export.descSuffix')}
        </p>
        <div style={actionsStyle}>
          <button style={secondaryBtn} onClick={handleImport} disabled={busy}>
            {importing ? t('export.importing') : t('export.importMd')}
          </button>
          <button style={primaryBtn} onClick={handleExport} disabled={busy}>
            {exporting ? t('export.exporting') : t('export.exportMd')}
          </button>
        </div>
        <ObsidianSettingsSection onChange={onObsidianChange} />
        <div style={footerStyle}>
          <button style={secondaryBtn} onClick={onClose} disabled={busy}>
            {t('app.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

const backdropStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.6)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
};

const dialogStyle: React.CSSProperties = {
  background: 'var(--ink-900)',
  border: '1px solid var(--gold-dim)',
  borderRadius: 8,
  padding: 24,
  maxWidth: 520,
  width: '90%',
  maxHeight: '90vh',
  overflowY: 'auto',
  color: 'var(--tx)',
  fontFamily: '"Hanken Grotesk", system-ui, sans-serif',
  boxShadow: '0 10px 40px rgba(0,0,0,0.5)',
};

const titleStyle: React.CSSProperties = {
  margin: '0 0 12px 0',
  fontSize: 18,
  fontWeight: 600,
  color: 'var(--gold)',
};

const descStyle: React.CSSProperties = {
  margin: '0 0 24px 0',
  fontSize: 14,
  lineHeight: 1.6,
  color: 'var(--tx)',
  opacity: 0.9,
};

const actionsStyle: React.CSSProperties = {
  display: 'flex',
  gap: 12,
  justifyContent: 'flex-end',
};

const footerStyle: React.CSSProperties = { ...actionsStyle, marginTop: 24 };

const primaryBtn: React.CSSProperties = {
  background: 'var(--gold)',
  color: 'var(--ink-950)',
  border: '1px solid var(--gold)',
  padding: '8px 16px',
  borderRadius: 6,
  fontWeight: 600,
  cursor: 'pointer',
};

const secondaryBtn: React.CSSProperties = {
  background: 'var(--ink-800)',
  color: 'var(--tx)',
  border: '1px solid var(--gold-dim)',
  padding: '8px 16px',
  borderRadius: 6,
  cursor: 'pointer',
};
