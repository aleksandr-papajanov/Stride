(() => {
  const root = document.documentElement;
  const preference = window.matchMedia('(prefers-color-scheme: dark)');
  const storageKey = 'stride-theme';
  let savedTheme;
  let themeButton;

  function readTheme() {
    try {
      const value = localStorage.getItem(storageKey);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  }

  function applyTheme() {
    const theme = savedTheme ?? (preference.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    if (!themeButton) return;

    const dark = theme === 'dark';
    themeButton.setAttribute('aria-pressed', String(dark));
    themeButton.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
    document.querySelector('meta[name="theme-color"]').content =
      getComputedStyle(root).getPropertyValue('--color-canvas').trim();
  }

  savedTheme = readTheme();
  applyTheme();
  preference.addEventListener('change', applyTheme);

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    savedTheme = readTheme();
    applyTheme();
  });

  document.addEventListener('DOMContentLoaded', () => {
    themeButton = document.getElementById('toggle-theme');
    applyTheme();

    themeButton.addEventListener('click', () => {
      savedTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(storageKey, savedTheme);
      } catch {
        // The current page can still change theme when storage is unavailable.
      }
      applyTheme();
    });

    document.getElementById('reload-page').addEventListener('click', () => window.location.reload());
  });
})();
