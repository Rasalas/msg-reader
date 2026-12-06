// Applies the saved theme before first paint so dark mode doesn't flash white.
// Mirrors ThemeManager (key msgReader_theme, JSON value); ThemeManager takes over once loaded.
try {
    var theme = JSON.parse(localStorage.getItem('msgReader_theme')) || 'system';
    var dark =
        theme === 'dark' ||
        (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.add(dark ? 'dark' : 'light');
} catch (error) {
    // Storage blocked: ThemeManager applies the theme a moment later
}
