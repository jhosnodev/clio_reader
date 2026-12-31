import { ICON_GRID_SIZE, iconPath, type IconName } from '@clio-reader/icons';

interface IconProps {
  readonly name: IconName;
  /** 16 junto a texto, 32 en barras, 48 en pantallas vacías. */
  readonly size?: 16 | 32 | 48;
}

export function Icon({ name, size = 16 }: IconProps): JSX.Element {
  return (
    <svg
      className="cx-icon"
      width={size}
      height={size}
      viewBox={`0 0 ${ICON_GRID_SIZE} ${ICON_GRID_SIZE}`}
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <path d={iconPath(name)} />
    </svg>
  );
}
