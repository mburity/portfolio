(() => {
  const frame = document.getElementById('portfolio-frame');
  const map = document.getElementById('portfolio-map');
  const track = document.getElementById('news-scroll-track');
  const sheet = document.getElementById('news-sheet');
  const tab = document.getElementById('news-tab');
  const panel = document.getElementById('news-panel');
  const stories = panel.querySelectorAll('.news-story');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let start = 0;
  let end = 0;
  let open = false;
  let renderFrame = 0;
  let scrollAnimation = 0;

  function setOpen(nextOpen) {
    if (open === nextOpen) return;
    open = nextOpen;
    const obscured = open ? frame : panel;
    if (obscured.contains(document.activeElement)) tab.focus({ preventScroll: true });
    frame.inert = open;
    for (const story of stories) story.inert = !open;
    sheet.toggleAttribute('data-open', open);
    tab.setAttribute('aria-expanded', String(open));
    panel.setAttribute('aria-hidden', String(!open));
  }

  function render() {
    renderFrame = 0;
    if (sheet.hidden) return;
    const position = window.scrollY;
    const progress = Math.min(1, Math.max(0, (position - start) / Math.max(1, end - start)));
    const reveal = reducedMotion.matches ? progress : 0.28 * progress + 0.72 * progress ** 2.35;
    sheet.style.setProperty('--news-reveal', reveal);
    sheet.toggleAttribute('data-at-rest', progress <= 0.001);
    setOpen(progress >= 0.998);
  }

  function requestRender() {
    if (!renderFrame) renderFrame = window.requestAnimationFrame(render);
  }

  function measure() {
    if (sheet.hidden) return;
    const root = document.documentElement;
    start = Math.max(0, frame.offsetHeight - root.clientHeight);
    frame.style.setProperty('--news-sticky-top', `${-start}px`);
    end = Math.max(start, root.scrollHeight - root.clientHeight);
    requestRender();
  }

  function cancelScrollAnimation() {
    window.cancelAnimationFrame(scrollAnimation);
    scrollAnimation = 0;
  }

  function snapTo(destination) {
    cancelScrollAnimation();
    const origin = window.scrollY;
    if (reducedMotion.matches || Math.abs(destination - origin) < 1) {
      window.scrollTo(0, destination);
      requestRender();
      return;
    }

    const started = performance.now();
    function animate(now) {
      const progress = Math.min(1, (now - started) / 280);
      const eased = 1 - (1 - progress) ** 3;
      window.scrollTo(0, origin + (destination - origin) * eased);
      requestRender();
      scrollAnimation = progress < 1 ? window.requestAnimationFrame(animate) : 0;
    }
    scrollAnimation = window.requestAnimationFrame(animate);
  }

  function syncView() {
    if (map.hidden) {
      setOpen(false);
      cancelScrollAnimation();
    }
    frame.classList.toggle('has-news', !map.hidden);
    track.hidden = map.hidden;
    sheet.hidden = map.hidden;
    measure();
  }

  tab.addEventListener('click', () => {
    measure();
    if (!open) panel.scrollTop = 0;
    snapTo(open ? start : end);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || sheet.hidden || window.scrollY <= start + 1) return;
    event.preventDefault();
    event.stopPropagation();
    snapTo(start);
  }, true);
  window.addEventListener('scroll', requestRender, { passive: true });
  window.addEventListener('resize', measure);
  window.addEventListener('wheel', cancelScrollAnimation, { passive: true });
  window.addEventListener('touchstart', cancelScrollAnimation, { passive: true });
  reducedMotion.addEventListener('change', requestRender);
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(frame);
  resizeObserver.observe(track);
  new MutationObserver(syncView).observe(map, { attributes: true, attributeFilter: ['hidden'] });
  syncView();
})();
