import type { IconName } from '@clio-reader/icons';
import type { Locale, MessageKey } from '@clio-reader/i18n';

import { useT } from '../../i18n';
import { PALETTES, readableAccent, resolvePaletteTokens, type ThemePalette } from '../../themes';
import { BrandIcon } from '../BrandIcon';
import { Icon } from '../Icon';
import { ImportMenu } from './ImportMenu';
import { Popover } from './Popover';

export type ViewId = 'home' | 'collection' | 'bookmarks' | 'notes' | 'about';

interface CodexHeaderProps {
  readonly active: ViewId;
  readonly theme: 'dark' | 'light';
  readonly paletteId: string;
  readonly locale: Locale;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly onChange: (view: ViewId) => void;
  readonly onToggleTheme: () => void;
  readonly onSetPalette: (id: string) => void;
  readonly onSetLocale: (locale: Locale) => void;
  readonly onOpenFeedback: () => void;
  readonly onImportFiles: () => void;
  readonly onImportFolder: () => void;
}

const NAV_ITEMS: readonly {
  readonly id: ViewId;
  readonly icon: IconName;
  readonly labelKey: MessageKey;
}[] = [
  { id: 'home', icon: 'home', labelKey: 'library.rail.home' },
  { id: 'collection', icon: 'collection', labelKey: 'library.rail.collection' },
  { id: 'bookmarks', icon: 'bookmark', labelKey: 'library.rail.bookmarks' },
  { id: 'notes', icon: 'notes', labelKey: 'library.rail.notes' },
];

const MODES = [
  { id: 'light', icon: 'sun', labelKey: 'library.nav.modeLight' },
  { id: 'dark', icon: 'moon', labelKey: 'library.nav.modeDark' },
] as const;

const LOCALES: readonly { readonly id: Locale; readonly label: string }[] = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'English' },
];

function swatchMode(palette: ThemePalette, theme: 'dark' | 'light'): 'dark' | 'light' {
  return theme === 'light' && palette.light ? 'light' : 'dark';
}

export function CodexHeader({
  active,
  theme,
  paletteId,
  locale,
  query,
  onQueryChange,
  onChange,
  onToggleTheme,
  onSetPalette,
  onSetLocale,
  onOpenFeedback,
  onImportFiles,
  onImportFolder,
}: CodexHeaderProps): JSX.Element {
  const { t } = useT();
  return (
    <header className="cx-header">
      <BrandIcon color="var(--cx-accent)" size={56} />
      <nav className="cx-nav" aria-label={t('library.nav.label')}>
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={active === item.id ? 'page' : undefined}
            onClick={() => onChange(item.id)}
          >
            <Icon name={item.icon} />
            {t(item.labelKey)}
          </button>
        ))}
      </nav>
      <label className="cx-search">
        <Icon name="search" />
        <input
          type="search"
          aria-label={t('library.search.placeholder')}
          placeholder={t('library.search.placeholder')}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </label>
      <Popover
        className="cx-box"
        label={t('library.rail.themeSelect')}
        trigger={
          <>
            <Icon name="theme" />
            {t('library.rail.theme')}
          </>
        }
      >
        {(close) => (
          <>
            <div className="cx-themes">
              {PALETTES.map((palette) => (
                <button
                  key={palette.id}
                  type="button"
                  className="cx-option"
                  aria-pressed={palette.id === paletteId}
                  onClick={() => {
                    onSetPalette(palette.id);
                    close();
                  }}
                >
                  <span
                    className="cx-swatch"
                    aria-hidden="true"
                    style={{
                      background: resolvePaletteTokens(palette, swatchMode(palette, theme))[
                        'ink-950'
                      ],
                    }}
                  >
                    <span
                      style={{
                        background: readableAccent(palette, swatchMode(palette, theme)).color,
                      }}
                    />
                  </span>
                  {palette.name}
                </button>
              ))}
            </div>
            <p className="cx-popover-title">{t('library.nav.mode')}</p>
            <div className="cx-themes">
              {MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  className="cx-option"
                  aria-pressed={theme === mode.id}
                  onClick={() => {
                    if (theme !== mode.id) onToggleTheme();
                  }}
                >
                  <Icon name={mode.icon} />
                  {t(mode.labelKey)}
                </button>
              ))}
            </div>
          </>
        )}
      </Popover>
      <Popover
        className="cx-box"
        label={t('library.rail.languageSelect')}
        trigger={
          <>
            <Icon name="language" />
            {locale.toUpperCase()}
          </>
        }
      >
        {(close) =>
          LOCALES.map((option) => (
            <button
              key={option.id}
              type="button"
              className="cx-option"
              aria-pressed={locale === option.id}
              onClick={() => {
                onSetLocale(option.id);
                close();
              }}
            >
              {option.label}
            </button>
          ))
        }
      </Popover>
      <button
        type="button"
        className="cx-box"
        onClick={onOpenFeedback}
        aria-label={t('feedback.title')}
        title={t('feedback.title')}
      >
        <Icon name="comment" />
      </button>
      <ImportMenu
        label={t('library.import')}
        onImportFiles={onImportFiles}
        onImportFolder={onImportFolder}
      />
    </header>
  );
}
