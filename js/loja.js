/* Vitrine pública da loja: cardápio, carrinho e pedido. */
(async function () {
  const { U, api } = window.PedeAi;
  const $ = id => document.getElementById(id);
  const slug = (new URLSearchParams(location.search).get('s') || 'demo').toLowerCase();
  const CART = 'pedeai.cart.' + slug;
  let store, products, cart = {};
  try { cart = JSON.parse(localStorage.getItem(CART)) || {}; } catch (e) { /* sem carrinho salvo */ }
  const saveCart = () => { try { localStorage.setItem(CART, JSON.stringify(cart)); } catch (e) { /* ignora */ } };

  const text = (el, t) => { el.textContent = t; return el; };
  const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; };

  function inkFor(hex) { /* texto claro ou escuro conforme a cor da loja */
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff';
    const n = parseInt(m[1], 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255));
    return l > 150 ? '#1d1530' : '#fff';
  }

  const data = await api.getStore(slug);
  if (!data) {
    text($('nome'), 'Loja não encontrada');
    text($('aviso'), 'Confira o link com a loja. Ele deve terminar com ?s= e o nome da loja.');
    return;
  }
  store = data.store; products = data.products;
  document.title = store.name + ' · Cardápio';
  document.documentElement.style.setProperty('--store', store.color || '#3b1d6e');
  document.documentElement.style.setProperty('--store-ink', inkFor(store.color));
  document.querySelector('meta[name=theme-color]').content = store.color || '#3b1d6e';
  text($('nome'), store.name); text($('aviso'), store.notice || '');
  $('closed').classList.toggle('hide', !!store.open);
  const chips = $('chips');
  chips.append(el('span', 'chip', store.open ? 'Aberto agora' : 'Fechado'));
  if (Number(store.fee) > 0) chips.append(el('span', 'chip', 'Entrega ' + U.money(store.fee)));
  if (Number(store.min_order) > 0) chips.append(el('span', 'chip', 'Mínimo ' + U.money(store.min_order)));

  const byId = id => products.find(p => p.id === id);
  cart = Object.fromEntries(Object.entries(cart).filter(([id, q]) => { const p = byId(id); return p && p.available && q > 0; }));

  function totals() {
    const lines = Object.entries(cart).map(([id, q]) => ({ p: byId(id), q })).filter(l => l.p);
    const sub = lines.reduce((a, l) => a + l.p.price * l.q, 0);
    const entrega = $('k-modo').value === 'entrega';
    const fee = entrega && sub > 0 ? Number(store.fee) || 0 : 0;
    return { lines, sub, fee, total: sub + fee, entrega, count: lines.reduce((a, l) => a + l.q, 0) };
  }

  /* ---- cardápio ---- */
  function renderMenu() {
    const menu = $('menu'), cats = $('cats'); menu.textContent = ''; cats.textContent = '';
    const names = [...new Set(products.map(p => p.category))];
    if (!names.length) menu.append(el('p', 'hint', 'Esta loja ainda não cadastrou itens.'));
    names.forEach((c, i) => {
      const a = el('a', '', c); a.href = '#c' + i; cats.append(a);
      const sec = el('section', 'cat'); const h = el('h2', '', c); h.id = 'c' + i; sec.append(h);
      products.filter(p => p.category === c).forEach(p => {
        const row = el('div', 'prod' + (p.available ? '' : ' off'));
        const info = el('div'); info.append(el('div', 'nm', p.name));
        if (p.description) info.append(el('div', 'ds', p.description));
        info.append(el('div', 'pr', U.money(p.price)));
        const side = el('div', 'side');
        if (p.image_url && /^(https:|data:image\/)/.test(p.image_url)) { const im = el('img'); im.src = p.image_url; im.alt = ''; im.loading = 'lazy'; side.append(im); }
        if (!p.available) side.append(el('span', 'pill pill-warn', 'Indisponível'));
        else {
          const q = cart[p.id] || 0, s = el('div', 'step');
          if (q) {
            const m = el('button', '', '−'); m.type = 'button'; m.setAttribute('aria-label', 'Tirar ' + p.name);
            m.onclick = () => { cart[p.id] = q - 1; if (!cart[p.id]) delete cart[p.id]; update(); };
            s.append(m, el('span', '', String(q)));
          }
          const a2 = el('button', 'plus', '+'); a2.type = 'button'; a2.setAttribute('aria-label', 'Adicionar ' + p.name);
          a2.onclick = () => { cart[p.id] = Math.min(50, q + 1); update(); };
          s.append(a2); side.append(s);
        }
        row.append(info, side); sec.append(row);
      });
      menu.append(sec);
    });
  }

  function update() {
    saveCart(); const t = totals();
    const y = scrollY; renderMenu(); scrollTo(0, y);
    $('bar').classList.toggle('hide', !t.count);
    $('barN').textContent = 'Ver pedido · ' + t.count + (t.count === 1 ? ' item' : ' itens');
    $('barT').textContent = U.money(t.sub);
    renderResumo(t);
  }

  function renderResumo(t) {
    const r = $('resumo'); r.textContent = '';
    t.lines.forEach(l => { const d = el('div', 'line'); d.append(el('span', '', l.q + '× ' + l.p.name), el('span', '', U.money(l.p.price * l.q))); r.append(d); });
    if (t.entrega && t.sub > 0) { const d = el('div', 'line'); d.append(el('span', '', 'Taxa de entrega'), el('span', '', U.money(t.fee))); r.append(d); }
    const d = el('div', 'line tot'); d.append(el('span', '', 'Total'), el('span', '', U.money(t.total))); r.append(d);
    $('l-end').classList.toggle('hide', !t.entrega);
    $('l-troco').classList.toggle('hide', $('k-pag').value !== 'Dinheiro');
  }

  /* ---- pedido ---- */
  const dlg = $('dlg');
  $('open').onclick = () => { renderResumo(totals()); $('form').classList.remove('hide'); $('done').classList.add('hide'); dlg.showModal(); };
  $('x').onclick = () => dlg.close();
  ['k-modo', 'k-pag'].forEach(id => $(id).addEventListener('change', () => { renderResumo(totals()); $('bar').querySelector('#barT').textContent = U.money(totals().sub); }));
  try { const me = JSON.parse(localStorage.getItem('pedeai.cliente') || '{}'); if (me.n) $('k-nome').value = me.n; if (me.t) $('k-tel').value = me.t; if (me.e) $('k-end').value = me.e; } catch (e) { /* ignora */ }

  function mensagem(num, o, t) {
    let m = '*Pedido #' + num + ' · ' + store.name + '*\n\n';
    t.lines.forEach(l => { m += l.q + '× ' + l.p.name + ' — ' + U.money(l.p.price * l.q) + '\n'; });
    m += '\nSubtotal: ' + U.money(t.sub) + '\n';
    if (t.entrega) m += 'Entrega: ' + U.money(t.fee) + '\n';
    m += '*Total: ' + U.money(t.total) + '*\n\n';
    m += 'Nome: ' + o.name + '\n' + (t.entrega ? 'Endereço: ' + o.address + '\n' : 'Retirada na loja\n') + 'Pagamento: ' + o.payment;
    if (o.payment === 'Dinheiro' && o.change_for) m += ' (troco para ' + U.money(o.change_for) + ')';
    if (o.notes) m += '\nObs.: ' + o.notes;
    return m;
  }

  $('form').addEventListener('submit', async e => {
    e.preventDefault();
    const t = totals(), btn = $('send'), err = $('err'); err.textContent = '';
    const o = { name: $('k-nome').value, phone: $('k-tel').value, mode: $('k-modo').value, address: $('k-end').value, payment: $('k-pag').value,
      change_for: $('k-pag').value === 'Dinheiro' && $('k-troco').value ? Number($('k-troco').value) : null, notes: $('k-obs').value,
      items: t.lines.map(l => ({ id: l.p.id, qty: l.q })) };
    const msg = U.orderError(o, store, t.sub);
    if (msg) { err.textContent = msg; return; }
    btn.disabled = true; btn.textContent = 'Enviando…';
    let r; try { r = await api.createOrder(slug, o); } catch (x) { r = { error: 'Sem conexão. Tente de novo.' }; }
    btn.disabled = false; btn.textContent = 'Confirmar pedido';
    if (!r || r.error) { err.textContent = (r && r.error) || 'Não foi possível enviar o pedido.'; return; }
    try { localStorage.setItem('pedeai.cliente', JSON.stringify({ n: o.name, t: o.phone, e: o.address })); } catch (x) { /* ignora */ }
    $('dnum').textContent = '#' + r.number;
    const link = U.waLink(store.whatsapp, mensagem(r.number, o, t));
    const a = $('dwa'), nw = $('dnowa');
    if (link) { a.href = link; a.classList.remove('hide'); nw.classList.add('hide'); }
    else { a.classList.add('hide'); text(nw, 'Modo demonstração: a loja ainda não cadastrou um WhatsApp. No produto real, este botão abre a conversa com a loja com o pedido pronto.'); nw.classList.remove('hide'); }
    cart = {}; saveCart(); update();
    $('form').classList.add('hide'); $('done').classList.remove('hide');
  });
  $('dnew').onclick = () => dlg.close();
  update();
})();
