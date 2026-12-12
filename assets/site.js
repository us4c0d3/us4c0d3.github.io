const theme = document.querySelector('#theme');
function setDark(on) {
  document.documentElement.classList.toggle('dark', on);
  theme.setAttribute('aria-pressed', String(on));
}
theme.onclick = () => {
  setDark(!document.documentElement.classList.contains('dark'));
  localStorage.setItem('theme', document.documentElement.className);
};

const headings = [...document.querySelectorAll('.prose :is(h1,h2)[id]')];
if (headings.length) {
  const toc = document.querySelector('#toc');
  toc.hidden = false;
  const links = headings.map(heading => {
    const link = document.createElement('a');
    link.href = '#' + heading.id;
    link.textContent = heading.textContent;
    toc.append(link);
    return link;
  });
  function updateToc() {
    const end = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    const index = end ? headings.length - 1 : headings.findLastIndex(h => h.getBoundingClientRect().top <= 80);
    links.forEach((link, i) => {
      if (i === Math.max(0, index)) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', updateToc, {passive: true});
  updateToc();
}

if (document.querySelector('.archive')) {
  function filterArchive() {
    const links = [...document.querySelectorAll('.tags a')];
    const current = links.find(link => link.hash === location.hash) || links[0];
    const tag = decodeURIComponent(current.hash.slice(1));
    for (const link of links) {
      if (link === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    for (const entry of document.querySelectorAll('[data-tags]')) {
      entry.hidden = tag !== 'all' && !entry.dataset.tags.split(' ').includes(tag);
    }
  }
  window.addEventListener('hashchange', filterArchive);
  filterArchive();
}

try { setDark(localStorage.getItem('theme') === 'dark'); } catch { /* Storage unavailable. */ }
