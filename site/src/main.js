(() => {
  const LANG_KEY = 'clio-lang';
  const COPIED_MS = 1600;
  const root = document.documentElement;

  function remember(lang) {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      return;
    }
  }

  function remembered() {
    try {
      return localStorage.getItem(LANG_KEY);
    } catch {
      return 'unavailable';
    }
  }

  /* Primera visita a la raíz con el navegador en español: se abre la página en español. */
  function setupLanguage() {
    const link = document.querySelector('.bar__lang');
    const target = link.dataset.lang;
    const prefersTarget = navigator.language?.toLowerCase().startsWith(target);
    if (root.lang === 'en' && prefersTarget && !remembered()) {
      window.location.replace(link.href + window.location.hash);
      return;
    }
    link.addEventListener('click', () => remember(target));
  }

  function detectOs() {
    const platform = navigator.userAgentData?.platform || navigator.platform || '';
    const agent = navigator.userAgent;
    if (/android|iphone|ipad|ipod/i.test(agent)) return null;
    if (/win/i.test(platform)) return 'windows';
    if (/linux/i.test(platform)) return 'linux';
    return null;
  }

  function markSystem() {
    const os = detectOs();
    if (!os) return;
    const card = document.querySelector(
      `[data-platform="${os === 'windows' ? 'windows' : 'appimage'}"] .chip`,
    );
    if (card) card.hidden = false;
    const action = document.querySelector(`.pitch__actions [data-os="${os}"]`);
    action.parentElement.prepend(action);
  }

  function setupCopy() {
    if (!navigator.clipboard) return;
    for (const button of document.querySelectorAll('.copy')) {
      const label = button.textContent;
      button.hidden = false;
      button.addEventListener('click', async () => {
        const command = button.closest('.code').querySelector('code').textContent;
        try {
          await navigator.clipboard.writeText(command);
        } catch {
          return;
        }
        button.textContent = document.body.dataset.copied;
        setTimeout(() => {
          button.textContent = label;
        }, COPIED_MS);
      });
    }
  }

  function toDigicode(text) {
    return text
      .normalize('NFD')
      .replace(/[^A-Za-z ]/g, '')
      .replace(/ +/g, ' ')
      .trim();
  }

  function setupPhrase() {
    const button = document.querySelector('.phrase');
    const phrases = JSON.parse(button.dataset.phrases);
    let index = Math.floor(Math.random() * phrases.length);
    let open = false;
    const paint = () => {
      button.classList.toggle('is-open', open);
      button.textContent = open ? phrases[index] : toDigicode(phrases[index]);
      const hint = open ? button.dataset.next : button.dataset.hint;
      button.setAttribute('aria-label', `${phrases[index]} ${hint}`);
    };
    button.addEventListener('click', () => {
      if (open) index = (index + 1) % phrases.length;
      open = !open;
      paint();
    });
    paint();
  }

  setupLanguage();
  markSystem();
  setupCopy();
  setupPhrase();
})();
