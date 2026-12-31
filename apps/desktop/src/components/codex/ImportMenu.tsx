import { useT } from '../../i18n';
import { Popover } from './Popover';

interface ImportMenuProps {
  readonly label: string;
  readonly onImportFiles: () => void;
  readonly onImportFolder: () => void;
}

export function ImportMenu({ label, onImportFiles, onImportFolder }: ImportMenuProps): JSX.Element {
  const { t } = useT();
  return (
    <Popover className="cx-btn" label={label} trigger={label}>
      {(close) => (
        <>
          {(
            [
              ['library.import.files', onImportFiles],
              ['library.import.folder', onImportFolder],
            ] as const
          ).map(([key, action]) => (
            <button
              key={key}
              type="button"
              className="cx-option"
              onClick={() => {
                close();
                action();
              }}
            >
              {t(key)}
            </button>
          ))}
        </>
      )}
    </Popover>
  );
}
