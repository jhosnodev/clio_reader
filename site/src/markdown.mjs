export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function inlineMarkdown(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https:[^)\s]+)\)/g, '<a href="$2">$1</a>');
}

/** Markdown básico de las notas de versión. Los títulos empiezan en h3: el h2 es de la sección. */
export function renderMarkdown(body) {
  const html = [];
  let items = [];
  let paragraph = [];

  const flush = () => {
    if (items.length > 0) html.push(`<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`);
    if (paragraph.length > 0) html.push(`<p>${inlineMarkdown(paragraph.join(' '))}</p>`);
    items = [];
    paragraph = [];
  };

  for (const raw of String(body ?? '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const item = /^\s*[-*]\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      const level = Math.min(4, Math.max(3, heading[1].length + 1));
      html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
    } else if (item) {
      if (paragraph.length > 0) flush();
      items.push(inlineMarkdown(item[1]));
    } else if (line.trim() === '') {
      flush();
    } else {
      if (items.length > 0) flush();
      paragraph.push(line.trim());
    }
  }
  flush();
  return html.join('\n');
}

const COMMIT = /^\s*[-*]\s+(feat|fix)(?:\([^)]*\))?!?:\s+(.+)$/;

/**
 * Novedades y correcciones de unas notas hechas con mensajes de commit, sin sus prefijos.
 * Devuelve listas vacías si las notas no siguen ese formato.
 */
export function releaseHighlights(body) {
  const highlights = { feat: [], fix: [] };
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const [, type, text] = COMMIT.exec(line) ?? [];
    if (type) highlights[type].push(inlineMarkdown(text.charAt(0).toUpperCase() + text.slice(1)));
  }
  return highlights;
}
