// Item navigation is shared by product rooms and the WiFi inventory.
(() => {
  const jump = document.getElementById('jump');
  if (!jump || !document.body.dataset.room) return;
  const M = NEST_ITEMS, items = M.forRoom(document.body.dataset.room);
  const nav = document.querySelector('.nav');
  const filters = document.createElement('div');
  filters.className = 'room-filters'; filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Filter by status');
  filters.innerHTML = [['all', 'All'], ...M.statuses].map(([key, label]) =>
    `<button type="button" data-filter="${key}" aria-pressed="${key === 'all'}">${label}</button>`).join('');
  jump.before(filters); jump.setAttribute('aria-label', 'Jump to item');
  let filter = 'all', active = null, frame;
  const links = new Map();
  const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  function mark(link) {
    if (active === link) return;
    active = link;
    for (const a of links.values()) {
      a.classList.toggle('on', a === link);
      if (a === link) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
    if (!link) return;
    // Scroll only the horizontal menu, leaving the document's anchor scroll alone.
    const bar = jump.getBoundingClientRect(), chip = link.getBoundingClientRect();
    if (chip.left < bar.left + 16 || chip.right > bar.right - 16)
      jump.scrollTo({left: jump.scrollLeft + chip.left - bar.left - (bar.width - chip.width) / 2, behavior: motion()});
  }
  function spy() {
    frame = null;
    const visible = [...jump.querySelectorAll('a')].filter(a => !a.hidden);
    const line = nav.offsetHeight + jump.offsetHeight + 20;
    let current = visible[0], nearest = -Infinity;
    for (const a of visible) {
      const top = document.getElementById(a.hash.slice(1)).getBoundingClientRect().top;
      if (top <= line && top > nearest) { current = a; nearest = top; }
    }
    mark(current || null);
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(spy); }
  function refresh(event) {
    const cards = [...document.querySelectorAll('[data-item]')];
    // The menu follows the page: same order as the cards on screen, so the chip order matches the scroll order.
    const onPage = cards.map(card => items.find(item => item.id === card.dataset.item)).filter(Boolean);
    for (const item of onPage) {
      const card = cards.find(card => card.dataset.item === item.id);
      if (!card) continue;
      const status = M.status(item), id = M.slug(item.name);
      if (!card.id && !card.querySelector('[id]')) card.id = id;
      let a = links.get(item.id);
      if (!a) {
        a = document.createElement('a'); a.href = '#' + id;
        const icon = document.createElement('span'); icon.setAttribute('aria-hidden', 'true');
        if (item.boughtHTML) {
          const row = document.createElement('div'); row.innerHTML = item.boughtHTML;
          icon.textContent = row.querySelector('.ic').textContent;
        } else icon.textContent = item.ic;
        const label = document.createElement('span'); label.className = 'jump-name';
        label.textContent = card.querySelector('.item-name, .bl b')?.textContent.replace(/:$/, '') || item.name;
        const dot = document.createElement('span'); dot.className = 'jump-dot'; dot.setAttribute('aria-hidden', 'true');
        a.append(icon, label, dot); links.set(item.id, a);
      }
      a.dataset.status = status;
      a.setAttribute('aria-label', a.querySelector('.jump-name').textContent + ': ' + M.label(status));
      card.hidden = filter !== 'all' && status !== filter;
      a.hidden = card.hidden;
      a.href = '#' + id;
      jump.append(a);
    }
    for (const group of document.querySelectorAll('.status-group'))
      group.hidden = (filter !== 'all' && group.dataset.status !== filter) || (group.dataset.status === 'bought' && group.dataset.empty === 'true');
    measure();
    // Wait for measured viewport restoration before revealing the active chip.
    if(event?.type?.startsWith('nest:'))schedule(); else spy();
  }
  function measure() {
    document.documentElement.style.setProperty('--navh', nav.offsetHeight + 'px');
    document.documentElement.style.setProperty('--jumph', jump.offsetHeight + 'px');
  }
  filters.addEventListener('click', e => {
    const b = e.target.closest('[data-filter]'); if (!b) return;
    filter = b.dataset.filter;
    filters.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    refresh();
  });
  jump.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.replaceState(null, '', a.hash);
    document.getElementById(a.hash.slice(1)).scrollIntoView({behavior: motion(), block: 'start'});
    mark(a);
  });
  window.addEventListener('scroll', schedule, {passive: true});
  window.addEventListener('nest:layout', schedule);
  new ResizeObserver(schedule).observe(document.querySelector('.wrap'));
  window.addEventListener('resize', () => { measure(); schedule(); });
  new ResizeObserver(() => { measure(); schedule(); }).observe(nav);
  window.addEventListener('nest:choices', refresh);
  window.addEventListener('nest:sync', refresh);
  refresh();
  if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) requestAnimationFrame(() => target.scrollIntoView({block: 'start'}));
  }
})();
