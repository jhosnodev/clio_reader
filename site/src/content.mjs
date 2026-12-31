export const SITE_URL = 'https://jhosnodev.github.io/clio_reader/';
export const REPO_URL = 'https://github.com/jhosnodev/clio_reader';

export const PLATFORMS = [
  { id: 'windows', match: (name) => /\.exe$/i.test(name) },
  { id: 'appimage', match: (name) => /\.appimage$/i.test(name) },
  { id: 'deb', match: (name) => /\.deb$/i.test(name) },
];

/* `path` es la carpeta de cada idioma: el inglés vive en la raíz. */
export const LOCALES = {
  en: {
    path: '',
    dateLocale: 'en-US',
    ogLocale: 'en_US',
    title: 'Clio Reader: free EPUB, PDF, CBZ and Markdown reader',
    description:
      'Free, open source reader for Windows and Linux. Read EPUB, PDF, CBZ and Markdown offline, with no account, and export your notes to Obsidian.',
    ogAlt: 'Clio, the muse of history, sitting by a pink lake at dawn',
    skip: 'Skip to content',
    navLabel: 'Sections',
    nav: { files: 'Downloads', notes: "What's new", install: 'Install', verify: 'Verify' },
    github: 'View on GitHub',
    githubShort: 'GitHub',
    switchTo: { lang: 'es', label: 'ES', name: 'Leer en español' },
    greeting: 'Good morning',
    h1: 'Clio Reader, an EPUB, PDF, CBZ and Markdown reader for Windows and Linux',
    lead: 'Your library under the gaze of Clio: no accounts, no cloud, and your notes ready for Obsidian.',
    heroWindows: 'Download for Windows',
    heroLinux: 'Download for Linux',
    clioAlt: 'Clio, the muse of history, sitting with her tablet and two books at her feet',
    signsAlt: 'Behind Clio, a post with traffic signs: one of them forbids clouds',
    shelf: {
      title: 'Your shelf',
      note: '6 books',
      text: 'A book with no cover? Clio gives it one in pixels, and it is always the same.',
      phraseHint: 'Phrase in Digicode. Press to read it.',
      phraseNext: 'Press for another phrase.',
      phrases: [
        'What you read, I remember.',
        'Every story returns to its keeper.',
        'Before the cloud there was memory.',
        'Read like someone crossing a river.',
        'There is no hurry on page one.',
        'From papyrus to pixel, the same thirst.',
        'This library needs no signal.',
        'Your books sleep on your machine.',
      ],
      books: [
        ['tormenta', 'Frankenstein', 'Mary Shelley'],
        ['seta', "Alice's Adventures in Wonderland", 'Lewis Carroll'],
        ['columna', 'Meditations', 'Marcus Aurelius'],
        ['barco', 'The Odyssey', 'Homer'],
        ['molino', 'Don Quixote', 'Miguel de Cervantes'],
        ['gato', 'A Christmas Carol', 'Charles Dickens'],
      ],
    },
    read: {
      title: 'Read and annotate',
      note: 'EPUB, PDF, CBZ and Markdown',
      shotAlt: 'The Clio reader open at chapter 1 of Frankenstein, with one sentence highlighted',
      features: [
        [
          'notes',
          'Notes anchored to the text',
          'Write next to the sentence that stopped you. The note takes you back to that exact spot.',
        ],
        ['highlight', 'Six colors to highlight', 'In EPUB and Markdown.'],
        [
          'export',
          'From Clio to Obsidian',
          'One Markdown file per book, kept up to date in your vault. It all happens on your computer.',
        ],
        [
          'theme',
          'Eleven themes',
          'Change the color of the whole library. The page can be paper, sepia or night.',
        ],
      ],
    },
    files: {
      title: 'Download Clio',
      latest: (tag) => `${tag}, latest version`,
      yourSystem: 'Your system',
      download: 'Download',
      missing: 'Not in this version',
      checksums: 'Every version ships with its checksum file:',
      noMac: 'There is no macOS version yet.',
      platforms: {
        windows: [
          'Windows',
          'EXE',
          'NSIS installer, 64-bit',
          'The usual way on Windows: run it and follow the steps.',
        ],
        appimage: [
          'Linux',
          'AppImage',
          'Runs without installing, 64-bit',
          'One file that works on almost every distribution.',
        ],
        deb: [
          'Linux',
          'DEB',
          'Debian, Ubuntu and derivatives, 64-bit',
          'A regular package for Debian-based systems.',
        ],
      },
    },
    notes: {
      title: "What's new",
      note: 'From GitHub Releases',
      published: 'Published on',
      link: 'Full notes on GitHub',
      feat: 'New',
      fix: 'Fixed',
      empty: 'This version has no notes.',
      language: 'Release notes are written in Spanish.',
    },
    install: {
      title: 'Install Clio',
      note: 'One minute, no account',
      copy: 'Copy',
      copied: 'Copied',
      windows: ['NSIS installer', 'Run it and follow the steps. You do not need an account.'],
      appimage: ['Any Linux, 64-bit', 'Nothing to install: make it executable and open it.'],
      deb: ['Debian, Ubuntu, 64-bit', "Installs it with your system's package manager."],
    },
    verify: {
      title: 'Verify the download',
      note: 'Optional, recommended',
      heading: 'Check that the file you got is the one that was published.',
      text: 'Download SHA256SUMS.txt into the same folder as the file and run the command for your system. If the hash matches, the file is intact.',
      windows:
        'On Windows, compare the hash it prints with the line for the same file in SHA256SUMS.txt.',
    },
    faq: {
      title: 'Questions',
      note: 'What people usually ask',
      items: [
        [
          'What is Clio Reader?',
          'Clio Reader is a desktop application to read and organize digital books. It keeps your library, notes and progress on your computer, and it works offline.',
        ],
        ['Is it free?', 'Yes. Clio Reader is free and open source, under the MIT license.'],
        [
          'Which formats does it open?',
          'EPUB, PDF, CBZ and Markdown. It does not open DRM-protected books.',
        ],
        [
          'Do I need an account?',
          'No. There is no sign-up and no cloud: download the app, import your files and read.',
        ],
        [
          'Which systems does it run on?',
          'Windows, with an EXE installer, and Linux, with an AppImage or a DEB package, all 64-bit. There is no macOS version yet.',
        ],
        [
          'How do I take my notes to Obsidian?',
          'Clio exports the notes, highlights and bookmarks of each book as Markdown. With the <a href="https://github.com/jhosnodev/clio_plugin">Clio plugin</a>, your vault stays up to date on its own.',
        ],
      ],
    },
    history: { title: 'Earlier versions', note: 'Every file' },
    footer: {
      about: 'Clio Reader is a local, open source application.',
      digicode:
        'It uses Digicode, the alphabet from Digimon. This is an independent project, not affiliated with the owners of Digimon.',
      engraving:
        'The image of Clio comes from <a href="https://www.nga.gov/artworks/7364-clio">an engraving by Hendrick Goltzius</a>, around 1592, in the public domain.',
      lab: 'A jhosno lab',
    },
  },
  es: {
    path: 'es/',
    dateLocale: 'es',
    ogLocale: 'es_ES',
    title: 'Clio Reader: lector gratis de EPUB, PDF, CBZ y Markdown',
    description:
      'Lector gratis y de código abierto para Windows y Linux. Lee EPUB, PDF, CBZ y Markdown sin conexión y sin cuenta, y lleva tus notas a Obsidian.',
    ogAlt: 'Clío, la musa de la historia, sentada junto a un lago rosa al amanecer',
    skip: 'Saltar al contenido',
    navLabel: 'Secciones',
    nav: { files: 'Descargas', notes: 'Novedades', install: 'Instalar', verify: 'Verificar' },
    github: 'Ver en GitHub',
    githubShort: 'GitHub',
    switchTo: { lang: 'en', label: 'EN', name: 'Read in English' },
    greeting: 'Buenos días',
    h1: 'Clio Reader, lector de EPUB, PDF, CBZ y Markdown para Windows y Linux',
    lead: 'Tu biblioteca bajo la mirada de Clio: sin cuentas, sin nube y con tus notas listas para Obsidian.',
    heroWindows: 'Descargar para Windows',
    heroLinux: 'Descargar para Linux',
    clioAlt: 'Clío, la musa de la historia, sentada con su tablilla y dos libros a los pies',
    signsAlt: 'Detrás de Clío, un poste con señales de tráfico: una de ellas prohíbe las nubes',
    shelf: {
      title: 'Tu estante',
      note: '6 libros',
      text: '¿Un libro sin portada? Clio le pone una en píxel, y siempre será la misma.',
      phraseHint: 'Frase en Digicode. Pulsa para leerla.',
      phraseNext: 'Pulsa para ver otra frase.',
      phrases: [
        'Las montañas también se leen de lejos.',
        'Lo que lees, yo lo recuerdo.',
        'Antes de la nube hubo memoria.',
        'Lee como quien cruza un río.',
        'No hay prisa en la página uno.',
        'Del papiro al píxel, la misma sed.',
        'Esta biblioteca no necesita señal.',
        'Tus libros duermen en tu máquina.',
      ],
      books: [
        ['tormenta', 'Frankenstein', 'Mary Shelley'],
        ['seta', 'Alicia en el país de las maravillas', 'Lewis Carroll'],
        ['columna', 'Meditaciones', 'Marco Aurelio'],
        ['barco', 'La Odisea', 'Homero'],
        ['molino', 'Don Quijote de la Mancha', 'Miguel de Cervantes'],
        ['gato', 'Canción de Navidad', 'Charles Dickens'],
      ],
    },
    read: {
      title: 'Lee y anota',
      note: 'EPUB, PDF, CBZ y Markdown',
      shotAlt:
        'El lector de Clio abierto en el capítulo 1 de Frankenstein, con una frase resaltada',
      features: [
        [
          'notes',
          'Notas ancladas al texto',
          'Escribe junto a la frase que te detuvo. Al volver, la nota te lleva al punto exacto.',
        ],
        ['highlight', 'Seis colores para resaltar', 'En EPUB y Markdown.'],
        [
          'export',
          'De Clio a Obsidian',
          'Un archivo Markdown por libro, al día en tu vault. Todo ocurre en tu equipo.',
        ],
        [
          'theme',
          'Once temas',
          'Cambia el color de toda la biblioteca. La hoja puede ser papel, sepia o noche.',
        ],
      ],
    },
    files: {
      title: 'Descargar Clio',
      latest: (tag) => `${tag}, última versión`,
      yourSystem: 'Tu sistema',
      download: 'Descargar',
      missing: 'No está en esta versión',
      checksums: 'Cada versión trae su archivo de verificación:',
      noMac: 'Todavía no hay versión para macOS.',
      platforms: {
        windows: [
          'Windows',
          'EXE',
          'Instalador NSIS, 64 bits',
          'Lo habitual en Windows: ejecútalo y sigue los pasos.',
        ],
        appimage: [
          'Linux',
          'AppImage',
          'Se ejecuta sin instalar, 64 bits',
          'Un solo archivo que funciona en casi todas las distribuciones.',
        ],
        deb: [
          'Linux',
          'DEB',
          'Debian, Ubuntu y derivadas, 64 bits',
          'Un paquete normal para sistemas basados en Debian.',
        ],
      },
    },
    notes: {
      title: 'Novedades',
      note: 'Desde GitHub Releases',
      published: 'Publicada el',
      link: 'Notas completas en GitHub',
      feat: 'Nuevo',
      fix: 'Corregido',
      empty: 'Esta versión no tiene notas.',
      language: '',
    },
    install: {
      title: 'Instalar Clio',
      note: 'Un minuto, sin cuenta',
      copy: 'Copiar',
      copied: 'Copiado',
      windows: ['Instalador NSIS', 'Ejecútalo y sigue los pasos. No necesitas cuenta.'],
      appimage: [
        'Cualquier Linux, 64 bits',
        'Nada que instalar: dale permiso de ejecución y ábrelo.',
      ],
      deb: ['Debian, Ubuntu, 64 bits', 'Lo instala con el gestor de paquetes de tu sistema.'],
    },
    verify: {
      title: 'Verificar la descarga',
      note: 'Opcional, recomendado',
      heading: 'Comprueba que el archivo que bajaste es el que se publicó.',
      text: 'Descarga SHA256SUMS.txt en la misma carpeta que el archivo y ejecuta el comando de tu sistema. Si el hash coincide, el archivo está intacto.',
      windows:
        'En Windows, compara el hash que aparece con la línea del mismo archivo en SHA256SUMS.txt.',
    },
    faq: {
      title: 'Preguntas',
      note: 'Lo que suele preguntarse',
      items: [
        [
          '¿Qué es Clio Reader?',
          'Clio Reader es una aplicación de escritorio para leer y organizar libros digitales. Guarda la biblioteca, las notas y el progreso en tu equipo, y funciona sin conexión.',
        ],
        ['¿Es gratis?', 'Sí. Clio Reader es gratis y de código abierto, con licencia MIT.'],
        ['¿Qué formatos abre?', 'EPUB, PDF, CBZ y Markdown. No abre libros con DRM.'],
        [
          '¿Necesito una cuenta?',
          'No. No hay registro ni nube: descargas la app, importas tus archivos y lees.',
        ],
        [
          '¿En qué sistemas funciona?',
          'En Windows, con un instalador EXE, y en Linux, con AppImage o paquete DEB, todos de 64 bits. Todavía no hay versión para macOS.',
        ],
        [
          '¿Cómo llevo mis notas a Obsidian?',
          'Clio exporta las notas, los resaltados y los marcadores de cada libro como Markdown. Con el <a href="https://github.com/jhosnodev/clio_plugin">plugin de Clio</a>, tu vault se mantiene al día solo.',
        ],
      ],
    },
    history: { title: 'Versiones anteriores', note: 'Todos los archivos' },
    footer: {
      about: 'Clio Reader es una aplicación local y de código abierto.',
      digicode:
        'Usa Digicode, el alfabeto de Digimon. Es un proyecto independiente, sin relación con los titulares de Digimon.',
      engraving:
        'La imagen de Clío viene de <a href="https://www.nga.gov/artworks/7364-clio">un grabado de Hendrick Goltzius</a>, hacia 1592, de dominio público.',
      lab: 'Un lab de jhosno',
    },
  },
};
