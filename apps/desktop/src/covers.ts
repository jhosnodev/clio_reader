import barco from './assets/codex/covers/barco.png';
import columna from './assets/codex/covers/columna.png';
import gato from './assets/codex/covers/gato.png';
import molino from './assets/codex/covers/molino.png';
import seta from './assets/codex/covers/seta.png';
import tormenta from './assets/codex/covers/tormenta.png';

const PIXEL_COVERS = [tormenta, seta, columna, barco, molino, gato] as const;

function hashId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

/** Portada en píxel para un libro sin imagen: siempre la misma para el mismo libro. */
export function pixelCover(bookId: string): string {
  return PIXEL_COVERS[hashId(bookId) % PIXEL_COVERS.length] as string;
}
