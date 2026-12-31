import { useT } from '../../i18n';
import { Icon } from '../Icon';
import { Popover } from './Popover';

interface ImportMenuProps {
  readonly label: string;
  readonly onImportFiles: () => void;
  readonly onImportFolder: () => void;
}

export function ImportMenu({ label, onImportFiles, onImportFolder }: ImportMenuProps): JSX.Element {
  const { t } = useT();
  return (
    <Popover
      className="cx-btn"
      label={label}
      trigger={
        <>
          <Icon name="import" />
          {label}
        </>
      }
    >
      {(close) => (
        <>
          {(
            [
              ['library.import.files', 'file', onImportFiles],
              ['library.import.folder', 'folder', onImportFolder],
            ] as const
          ).map(([key, icon, action]) => (
            <button
              key={key}
              type="button"
              className="cx-option"
              onClick={() => {
                close();
                action();
              }}
            >
              <Icon name={icon} />
              {t(key)}
            </button>
          ))}
        </>
      )}
    </Popover>
  );
}
