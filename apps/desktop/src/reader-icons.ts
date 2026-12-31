import { iconSvg, isIconName, type IconName } from '@clio-reader/icons';

export function setIcon(host: Element, name: IconName): void {
  host.setAttribute('data-icon', name);
  host.innerHTML = iconSvg(name);
}

/** Dibuja los iconos declarados en el HTML con `data-icon="nombre"`. */
export function mountIcons(root: ParentNode): void {
  for (const host of root.querySelectorAll('[data-icon]')) {
    const name = host.getAttribute('data-icon') ?? '';
    if (isIconName(name)) setIcon(host, name);
  }
}

export function starIcon(star: number, rank: number): IconName {
  if (rank >= star) return 'star';
  return rank >= star - 0.5 ? 'star-half' : 'star-empty';
}

export function paintStars(container: Element, rank: number): void {
  for (const button of container.querySelectorAll<HTMLElement>('.star-btn')) {
    const icon = starIcon(Number(button.dataset.star), rank);
    if (button.dataset.icon !== icon) setIcon(button, icon);
    button.setAttribute('aria-checked', String(icon !== 'star-empty'));
  }
}
