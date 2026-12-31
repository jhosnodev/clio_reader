import { useMemo } from 'react';
import type { Book, ReadingProgress, ReadingStatus } from '@clio-reader/domain';
import type { IconName } from '@clio-reader/icons';
import type { MessageKey } from '@clio-reader/i18n';
import { formatRelativeDate } from '@clio-reader/i18n';
import { getReadingStatus } from '@clio-reader/library';

import { pixelCover } from '../../covers';
import { useT } from '../../i18n';
import { Icon } from '../Icon';
import { ClioPhrase } from './ClioPhrase';
import { selectIndexBooks } from './index-books';

interface CodexHomeProps {
  readonly bookCount: number;
  readonly recentBooks: readonly Book[];
  readonly addedBooks: readonly Book[];
  readonly readingCount: number;
  readonly progressMap: ReadonlyMap<string, ReadingProgress>;
  readonly onOpen: (book: Book) => void;
  readonly onSeeCollection: () => void;
  readonly onSeeAbout: () => void;
}

export const STATUS_MARKS: Record<
  ReadingStatus,
  { readonly key: MessageKey; readonly icon: IconName }
> = {
  reading: { key: 'library.status.reading', icon: 'reading' },
  opened: { key: 'library.status.opened', icon: 'opened' },
  unread: { key: 'library.status.unread', icon: 'unread' },
};

function greetingKey(hour: number): MessageKey {
  if (hour < 6 || hour >= 20) return 'library.greeting.evening';
  return hour < 13 ? 'library.greeting.morning' : 'library.greeting.afternoon';
}

export function Greeting(): JSX.Element {
  const { t } = useT();
  const greeting = t(greetingKey(new Date().getHours()));
  return (
    <>
      <h1 className="cx-greeting" aria-label={greeting}>
        <span className="cx-cap" aria-hidden="true">
          {greeting.charAt(0)}
        </span>
        <span aria-hidden="true">{greeting.slice(1)}</span>
      </h1>
      <p className="cx-tagline">{t('library.tagline')}</p>
      <ClioPhrase />
    </>
  );
}

export function ProgressBar({ percent }: { readonly percent: number }): JSX.Element {
  const { t } = useT();
  return (
    <div className="cx-progress" role="img" aria-label={t('library.card.progress', { percent })}>
      <span style={{ width: `max(0px, calc(${percent}% - ${(percent * 36) / 100}px))` }} />
      {percent > 0 && percent < 100 && <i />}
      {percent >= 100 && <span style={{ flex: 1 }} />}
    </div>
  );
}

export function CodexHome({
  bookCount,
  recentBooks,
  addedBooks,
  readingCount,
  progressMap,
  onOpen,
  onSeeCollection,
  onSeeAbout,
}: CodexHomeProps): JSX.Element {
  const { t, tp } = useT();
  const indexBooks = useMemo(
    () => selectIndexBooks(recentBooks, addedBooks),
    [recentBooks, addedBooks],
  );
  const current = indexBooks[0];
  const percentOf = (book: Book): number =>
    Math.round((progressMap.get(book.id)?.percent ?? 0) * 100);

  return (
    <div className="cx-home">
      {current && <CurrentBook book={current} percent={percentOf(current)} onOpen={onOpen} />}
      <div className="cx-main">
        <Greeting />
        <div className="cx-index-head">
          <h2>{t('library.index.title')}</h2>
          <span>
            {tp('library.index.count', bookCount)} ·{' '}
            {tp('library.section.inProgress', readingCount)}
          </span>
          <div className="cx-divider" aria-hidden="true" />
        </div>
        <ol className="cx-index">
          {indexBooks.map((book, i) => {
            const status = getReadingStatus(book);
            const percent = percentOf(book);
            return (
              <li key={book.id}>
                <button
                  type="button"
                  className="cx-row"
                  data-missing={book.status === 'missing'}
                  onClick={() => onOpen(book)}
                >
                  <span className="cx-row-number">{i + 1}</span>
                  <img
                    className={book.coverImage ? undefined : 'cx-pixel'}
                    src={book.coverImage ?? pixelCover(book.id)}
                    alt=""
                  />
                  <span className="cx-row-text">
                    <strong>{book.title}</strong>
                    {book.author && `${book.author} · `}
                    {book.format.toUpperCase()}
                  </span>
                  <span className="cx-row-status" data-reading={status === 'reading'}>
                    <Icon name={STATUS_MARKS[status].icon} /> {t(STATUS_MARKS[status].key)}
                    {percent > 0 && (
                      <>
                        <br />
                        {percent}%
                      </>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="cx-links">
          <button type="button" className="cx-link" onClick={onSeeCollection}>
            {t('library.index.all')}
          </button>
          <button type="button" className="cx-link" onClick={onSeeAbout}>
            {t('library.nav.about')}
          </button>
        </div>
      </div>
    </div>
  );
}

function CurrentBook({
  book,
  percent,
  onOpen,
}: {
  readonly book: Book;
  readonly percent: number;
  readonly onOpen: (book: Book) => void;
}): JSX.Element {
  const { t, locale } = useT();
  const details = [
    book.author,
    percent > 0 ? `${percent}%` : undefined,
    book.lastOpenedAt
      ? t('library.card.viewed', { when: formatRelativeDate(book.lastOpenedAt, locale) })
      : t('library.card.added', { when: formatRelativeDate(book.addedAt, locale) }),
  ].filter(Boolean);
  return (
    <section className="cx-current" aria-label={t('library.section.continue')}>
      <div className="cx-current-cover">
        <img
          className={book.coverImage ? undefined : 'cx-pixel'}
          src={book.coverImage ?? pixelCover(book.id)}
          alt=""
        />
      </div>
      <h2>{book.title}</h2>
      <p>{details.join(' · ')}</p>
      {percent > 0 && <ProgressBar percent={percent} />}
      <button type="button" className="cx-btn" onClick={() => onOpen(book)}>
        {t(percent > 0 ? 'library.continue.read' : 'library.continue.start')}
      </button>
    </section>
  );
}
