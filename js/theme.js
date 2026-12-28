// Aspetto dell'app: automatico (segue il telefono), scuro o chiaro. I colori stanno in css/style.css.
// Lo stesso calcolo è ripetuto nello script in cima a index.html, per non far lampeggiare la pagina.

const WALL = { dark: '#060E1F', light: '#F1EDE3' };
const system = window.matchMedia('(prefers-color-scheme: light)');
let choice = 'auto';
let statusBar = false;     // la schermata iniziale è sempre scura: la barra di stato si adegua quando finisce

function paint() {
  const theme = choice === 'light' || choice === 'dark' ? choice : (system.matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = theme;
  if (statusBar) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', WALL[theme]);
}
system.addEventListener('change', paint);

export function applyTheme(value) {
  choice = value || 'auto';
  paint();
}

/** Finita la schermata iniziale, la barra di stato del telefono prende il colore del tema. */
export function themeStatusBar() {
  statusBar = true;
  paint();
}
