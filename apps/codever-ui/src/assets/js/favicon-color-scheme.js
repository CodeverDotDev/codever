// Use a favicon that fits the browser's light or dark color scheme.
// Loaded as a file, not inline, so the Content Security Policy can forbid
// inline scripts.
if (
  document.getElementById('favicon').href !== 'assets/logo/logo-green.svg'
) {
  if (
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: no-preference)').matches
  ) {
    document.getElementById('favicon').href = 'assets/logo/logo-blue.svg';
  }
  if (
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    document.getElementById('favicon').href =
      'assets/logo/logo-white.svg';
  }
  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', (e) => {
      const newColorScheme = e.matches ? 'dark' : 'light';
      if (newColorScheme == 'dark') {
        document.getElementById('favicon').href =
          'assets/logo/logo-white.svg';
      }
      if (newColorScheme == 'light') {
        document.getElementById('favicon').href =
          'assets/logo/logo-black.svg';
      }
    });
}
