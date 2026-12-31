import { useEffect, useRef } from 'react';

import clioMask from '../../assets/codex/clio.png?inline';
import { useT } from '../../i18n';
import { ClioPhrase } from './ClioPhrase';

const ENGRAVING_URL = 'https://www.nga.gov/artworks/7364-clio';
const MEMORY_PHRASE = 9;

export function MuseRibbon({ onOpen }: { readonly onOpen: () => void }): JSX.Element {
  const { t } = useT();
  return (
    <button type="button" className="cx-ribbon" onClick={onOpen} aria-label={t('clio.muse.open')}>
      <span>
        <svg width="18" height="18" viewBox="0 0 6 6" fill="currentColor" aria-hidden="true">
          <path d="M2 0h2v1H2zM1 1h4v1H1zM0 2h6v2H0zM1 4h4v1H1zM2 5h2v1H2z" />
        </svg>
      </span>
    </button>
  );
}

export function MuseDrawer({ onClose }: { readonly onClose: () => void }): JSX.Element {
  const { t } = useT();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const mask = `url("${clioMask}") 0 0 / 100% 100%`;
  return (
    <aside className="cx-muse" role="dialog" aria-labelledby="muse-title">
      <div className="cx-muse-head">
        <span>{t('clio.muse.section')}</span>
        <button type="button" ref={closeRef} className="cx-box" onClick={onClose}>
          {t('app.close')}
        </button>
      </div>
      <h2 id="muse-title">{t('clio.muse.title')}</h2>
      <div className="cx-engraving" role="img" aria-label={t('clio.muse.alt')}>
        <span style={{ WebkitMask: mask, mask }} />
      </div>
      <p>{t('clio.muse.body')}</p>
      <p>
        {t('clio.muse.credit')}{' '}
        <a href={ENGRAVING_URL} target="_blank" rel="noreferrer">
          National Gallery of Art
        </a>
        .
      </p>
      <ClioPhrase initialIndex={MEMORY_PHRASE} />
    </aside>
  );
}
