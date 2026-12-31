import { useState } from 'react';
import { CLIO_PHRASES, nextPhraseIndex, toDigicode } from '@clio-reader/i18n';

import { useT } from '../../i18n';

export function ClioPhrase({ initialIndex }: { readonly initialIndex?: number }): JSX.Element {
  const { t, locale } = useT();
  const phrases = CLIO_PHRASES[locale];
  const [index, setIndex] = useState(() => initialIndex ?? nextPhraseIndex(null, phrases.length));
  const [open, setOpen] = useState(false);
  const phrase = phrases[index] ?? '';

  const handleClick = (): void => {
    if (open) setIndex(nextPhraseIndex(index, phrases.length));
    setOpen(!open);
  };

  return (
    <button
      type="button"
      className="cx-phrase"
      data-open={open}
      onClick={handleClick}
      aria-label={t(open ? 'clio.phrase.next' : 'clio.phrase.decipher', { phrase })}
    >
      {open ? phrase : toDigicode(phrase)}
    </button>
  );
}
