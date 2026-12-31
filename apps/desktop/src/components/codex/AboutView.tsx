import { useEffect, useState } from 'react';
import type { MessageKey } from '@clio-reader/i18n';

import { useT } from '../../i18n';

const REPOSITORY_URL = 'https://github.com/jhosnodev/clio_reader/issues';
const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

const CREDITS: readonly { readonly title: MessageKey; readonly body: MessageKey }[] = [
  { title: 'about.digicode.title', body: 'about.digicode.body' },
  { title: 'about.independent.title', body: 'about.independent.body' },
  { title: 'about.font.title', body: 'about.font.body' },
  { title: 'about.phrases.title', body: 'about.phrases.body' },
  { title: 'about.image.title', body: 'about.image.body' },
  { title: 'about.credits.title', body: 'about.credits.body' },
];

export function AboutView(): JSX.Element {
  const { t } = useT();
  const [version, setVersion] = useState('');

  useEffect(() => {
    let cancelled = false;
    window.electronAPI
      .getAppInfo()
      .then((info) => {
        if (!cancelled) setVersion(info.version);
      })
      .catch((err) => console.error('Error leyendo la versión de la app:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="cx-about">
      <div>
        {version && <p>{t('about.version', { version })}</p>}
        {CREDITS.map((credit) => (
          <article key={credit.title}>
            <h2>{t(credit.title)}</h2>
            <p>{t(credit.body)}</p>
          </article>
        ))}
        <p style={{ marginTop: 16 }}>
          {t('about.rights')}{' '}
          <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          .
        </p>
      </div>
      <section>
        <h2>{t('about.key.title')}</h2>
        <p>{t('about.key.body')}</p>
        <ul className="cx-key">
          {ALPHABET.map((letter) => (
            <li key={letter}>
              <span aria-hidden="true">{letter}</span>
              {letter}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
