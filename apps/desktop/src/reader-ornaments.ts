const OPENING_HEADING_MAX = 80;
const DROP_CAP_MIN_TEXT = 160;
const LATIN_START = /^\p{Script=Latin}/u;
const FONT_TIMEOUT_MS = 1500;

/**
 * Marca el título y el primer párrafo de un capítulo para darles letra gótica y capitular.
 * Solo añade clases: las notas y los marcadores se anclan por posición en el texto.
 */
export function decorateOpening(chapter: ParentNode): void {
  const heading = chapter.querySelector('h1, h2, h3');
  if (!heading) return;
  const title = heading.textContent?.trim() ?? '';
  if (title.length === 0 || title.length > OPENING_HEADING_MAX) return;
  heading.classList.add('r-opening');

  const paragraph = [...chapter.querySelectorAll('p')].find(
    (p) =>
      heading.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING &&
      !heading.contains(p) &&
      (p.textContent ?? '').trim().length > 0,
  );
  const text = paragraph?.textContent?.trim() ?? '';
  if (!paragraph || text.length < DROP_CAP_MIN_TEXT || !LATIN_START.test(text)) return;
  if (paragraph.closest('blockquote, li, table, aside') || paragraph.querySelector('img, svg')) {
    return;
  }
  paragraph.classList.add('r-dropcap');
}

/** Espera las fuentes antes de medir la página: si llegan después, se pierde la posición. */
export async function loadReadingFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  const fonts = ['Fraunces', 'Hanken Grotesk', 'Jersey 15', 'Jacquard 24'].map((family) =>
    document.fonts.load(`20px '${family}'`),
  );
  await Promise.race([
    Promise.allSettled(fonts),
    new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS)),
  ]);
}
