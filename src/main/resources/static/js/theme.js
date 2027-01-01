// Apply the preference before the stylesheet paints, even when storage is disabled.
(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let preference;
  try { preference = localStorage.getItem('suite-theme'); } catch { /* Private browsing */ }

  function apply() {
    const dark = preference === 'night' || (preference !== 'corporate' && system.matches);
    root.dataset.theme = dark ? 'night' : 'corporate';
    const button = document.getElementById('theme');
    if (button) {
      button.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', button.title);
    }
  }
  apply();
  system.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme').onclick = () => {
      preference = root.dataset.theme === 'night' ? 'corporate' : 'night';
      apply();
      try { localStorage.setItem('suite-theme', preference); } catch { /* Use this page only */ }
    };
    const menu = document.getElementById('menuButton');
    const links = document.getElementById('links');
    const path = location.pathname.replace(/\/home$/, '/');
    for (const link of links.querySelectorAll('a')) {
      if (link.pathname === path) link.setAttribute('aria-current', 'page');
    }
    function toggle(open) {
      menu.setAttribute('aria-expanded', String(open));
      links.classList.toggle('opened', open);
    }
    menu.onclick = () => {
      toggle(!links.classList.contains('opened'));
      if (links.classList.contains('opened')) links.querySelector('a').focus();
    };
    document.addEventListener('click', e => {
      if (!menu.contains(e.target)) toggle(false);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && links.classList.contains('opened')) {
        toggle(false);
        menu.focus();
      }
    });
    document.addEventListener('focusin', e => {
      if (!links.contains(e.target) && !menu.contains(e.target)) toggle(false);
    });
  });
})();
