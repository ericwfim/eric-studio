  PS.modal = function ({ title, body, foot = '', wide = false, onOpen }) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal-box ${wide ? 'wide' : ''}">
      <div class="modal-h"><h3>${PS.esc(title)}</h3><button class="btn ghost icon" data-x>${PS.icon('x')}</button></div>
      <div class="modal-b">${body}</div>
      ${foot ? `<div class="modal-f">${foot}</div>` : ''}
    </div>`;
    let obs = null;
    const close = () => { if (obs) obs.disconnect(); bg.remove(); };
    bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-x],[data-close]')) close(); });
    document.body.appendChild(bg);
    PS.localizeDom?.(bg);
    if (onOpen) onOpen(bg, close);
    PS.localizeDom?.(bg);
    if (PS.lang === 'en' && window.MutationObserver) {
      let busy = false;
      obs = new MutationObserver(() => {
        if (busy) return;
        busy = true;
        PS.localizeDom?.(bg);
        busy = false;
      });
      obs.observe(bg, { childList: true, subtree: true, characterData: true });
    }
    return close;
  };

PS.pages = Object.create(null);
PS.esc = value => String(value ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
PS.api = async (method, url, data) => {
  const res = await fetch(url, {
    method, headers: {'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};
let timer;
PS.toast = text => {
  const box = document.querySelector('#notice');
  box.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => box.textContent = '', 3500);
};
PS.shell = (_, __, html) => {
  document.querySelector('main').innerHTML = html;
  window.scrollTo(0, 0);
};
PS.route = () => {
  const [page,id,section] = location.hash.slice(1).split('/');
  if (page === 'project' && !/^[a-f0-9-]{36}$/.test(id)) return PS.pages.projects();
  (PS.pages[page] || PS.pages.dashboard)(id, section);
};
addEventListener('hashchange', PS.route);
const root = document.documentElement;
root.dataset.theme = localStorage.theme === 'dark' ? 'dark' : 'light';
document.querySelector('#theme').onclick = () => {
  localStorage.theme = root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
};
document.querySelector('#wall').onclick = () => PS.wallpaper();
