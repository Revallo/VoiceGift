// Site shell: marks the page as scrolled so the capsule header turns more solid (look.css `.scrolled .top-bar`).
(() => {
  const root = document.documentElement;
  const update = () => root.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', update, { passive: true });
  update();
})();
