/* Painel do lojista: login, pedidos em tempo real, cardápio e dados da loja. */
(async function () {
  const { U, api } = window.PedeAi;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; };
  const views = ['vAuth', 'vSetup', 'vApp'];
  const show = v => views.forEach(x => $(x).classList.toggle('hide', x !== v));
  let store = null, products = [], orders = [], editing = null, off = null, lastIds = null, signup = false;
  const demo = api.mode === 'demo';
  $('demo').classList.toggle('hide', !demo);
  $('a-demo').classList.toggle('hide', !demo);

  /* ---- login ---- */
  $('a-switch').onclick = () => {
    signup = !signup;
    document.querySelector('#vAuth h1').textContent = signup ? 'Criar conta grátis' : 'Entrar no painel';
    $('a-go').textContent = signup ? 'Criar conta' : 'Entrar';
    $('a-switch').textContent = signup ? 'Já tenho conta' : 'Criar conta grátis';
    $('a-pass').autocomplete = signup ? 'new-password' : 'current-password';
  };
  $('fAuth').onsubmit = async e => {
    e.preventDefault(); $('a-err').textContent = '';
    const m = $('a-mail').value.trim(), p = $('a-pass').value;
    if (!/^\S+@\S+\.\S+$/.test(m)) { $('a-err').textContent = 'Digite um e-mail válido.'; return; }
    if (!demo && p.length < 8) { $('a-err').textContent = 'A senha precisa ter ao menos 8 caracteres.'; return; }
    $('a-go').disabled = true;
    try {
      const r = signup ? await api.auth.signUp(m, p) : await api.auth.signIn(m, p);
      if (signup && r && r.user && !r.session && !demo) { $('a-err').textContent = 'Conta criada. Confirme o e-mail que enviamos e depois entre.'; $('a-go').disabled = false; return; }
      await boot();
    } catch (x) { $('a-err').textContent = /Invalid login/i.test(x.message) ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar. Confira os dados e tente de novo.'; }
    $('a-go').disabled = false;
  };
  $('a-demo').onclick = async () => { await api.auth.signIn('demo@pedeai.app'); boot(); };
  $('out').onclick = async () => { if (off) off(); await api.auth.signOut(); store = null; $('who').classList.add('hide'); show('vAuth'); };
  $('reset').onclick = async () => { await api.my.resetDemo(); location.reload(); };

  /* ---- primeira loja ---- */
  $('s-nome').oninput = () => { if (!$('s-slug').dataset.touched) $('s-slug').value = U.slugify($('s-nome').value); prev(); };
  $('s-slug').oninput = () => { $('s-slug').dataset.touched = 1; $('s-slug').value = U.slugify($('s-slug').value); prev(); };
  const prev = () => { $('s-prev').textContent = $('s-slug').value ? U.storeLink($('s-slug').value) : ''; };
  $('fSetup').onsubmit = async e => {
    e.preventDefault(); const err = $('s-err'); err.textContent = '';
    const v = { name: $('s-nome').value.trim(), slug: U.slugify($('s-slug').value), whatsapp: $('s-tel').value.trim() };
    if (v.name.length < 2 || v.slug.length < 3) { err.textContent = 'Informe o nome e um endereço com ao menos 3 letras.'; return; }
    if (U.digits(v.whatsapp).length < 10) { err.textContent = 'Informe o WhatsApp com DDD.'; return; }
    try { store = await api.my.saveStore(Object.assign(v, { fee: 0, min_order: 0, open: true, color: '#3b1d6e', notice: '' })); await boot(); }
    catch (x) { err.textContent = /duplicate|unique/i.test(x.message) ? 'Esse endereço já está em uso. Escolha outro.' : 'Não foi possível criar a loja. Tente de novo.'; }
  };

  /* ---- abas ---- */
  document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('nav.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
    ['tPed', 'tCar', 'tLoja'].forEach(id => $(id).classList.toggle('hide', id !== b.dataset.t));
  });

  /* ---- pedidos ---- */
  const COLS = [['novo', 'Novos'], ['prep', 'Em preparo'], ['rota', 'Saiu para entrega'], ['ok', 'Entregues']];
  const NEXT = { novo: ['prep', 'Aceitar e preparar'], prep: ['rota', 'Saiu para entrega'], rota: ['ok', 'Marcar entregue'] };
  const MSG = { novo: 'recebemos seu pedido', prep: 'seu pedido está sendo preparado', rota: 'seu pedido saiu para entrega', ok: 'obrigado pela preferência! Volte sempre' };
  function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = .12; o.start(); o.stop(c.currentTime + .25); } catch (e) { /* sem áudio */ } }
  async function loadOrders() {
    orders = await api.my.orders();
    const ids = new Set(orders.map(o => o.id));
    if (lastIds && orders.some(o => !lastIds.has(o.id) && o.status === 'novo')) { beep(); U.toast('Novo pedido recebido'); }
    lastIds = ids; renderOrders();
  }
  function renderOrders() {
    const today = new Date().toDateString(), hoje = orders.filter(o => new Date(o.created_at).toDateString() === today);
    const v = hoje.reduce((a, o) => a + Number(o.total), 0);
    $('sN').textContent = hoje.length; $('sV').textContent = U.money(v); $('sT').textContent = hoje.length ? U.money(v / hoje.length) : '—';
    const novos = orders.filter(o => o.status === 'novo').length;
    $('badge').textContent = novos; $('badge').classList.toggle('hide', !novos);
    document.title = (novos ? '(' + novos + ') ' : '') + 'Painel da loja · Pedeaí';
    const b = $('board'); b.textContent = '';
    COLS.forEach(([k, label]) => {
      const list = orders.filter(o => o.status === k).slice(0, k === 'ok' ? 12 : 60);
      const col = el('div', 'col'), h = el('h3'); h.append(el('span', '', label), el('span', 'n', String(list.length))); col.append(h);
      if (!list.length) col.append(el('p', 'hint', k === 'novo' ? 'Aguardando pedidos. Compartilhe o link do cardápio.' : 'Nenhum pedido.'));
      list.forEach(o => col.append(card(o)));
      b.append(col);
    });
  }
  function card(o) {
    const c = el('div', 'ord ' + o.status), h = el('div', 'h');
    h.append(el('span', '', '#' + o.number + ' · ' + o.customer_name), el('span', '', U.money(o.total))); c.append(h);
    const ul = el('ul'); o.items.forEach(i => ul.append(el('li', '', i.qty + '× ' + i.name))); c.append(ul);
    const when = new Date(o.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    c.append(el('div', 'meta', when + ' · ' + (o.mode === 'entrega' ? 'Entrega: ' + o.address : 'Retirada') + ' · ' + o.payment + (o.change_for ? ' (troco p/ ' + U.money(o.change_for) + ')' : '')));
    if (o.notes) c.append(el('div', 'meta', 'Obs.: ' + o.notes));
    const a = el('div', 'acts');
    if (NEXT[o.status]) { const bt = el('button', 'btn btn-primary btn-sm', NEXT[o.status][1]); bt.type = 'button'; bt.onclick = async () => { await api.my.setStatus(o.id, NEXT[o.status][0]); loadOrders(); }; a.append(bt); }
    const w = U.waLink(o.customer_phone, 'Olá, ' + o.customer_name + '! ' + store.name + ': ' + MSG[o.status] + ' (pedido #' + o.number + ').');
    if (w) { const l = el('a', 'btn btn-wa btn-sm', 'Avisar cliente'); l.href = w; l.target = '_blank'; l.rel = 'noopener'; a.append(l); }
    const pr = el('button', 'btn btn-ghost btn-sm', 'Imprimir'); pr.type = 'button'; pr.onclick = () => ticket(o); a.append(pr);
    if (o.status === 'ok') { const d = el('button', 'btn btn-ghost btn-sm', 'Remover'); d.type = 'button'; d.onclick = async () => { await api.my.deleteOrder(o.id); loadOrders(); }; a.append(d); }
    c.append(a); return c;
  }
  function ticket(o) {
    document.querySelectorAll('.printing').forEach(n => n.remove());
    const t = el('pre', 'printing');
    t.textContent = [store.name, 'Pedido #' + o.number, new Date(o.created_at).toLocaleString('pt-BR'), '--------------------------------',
      ...o.items.map(i => i.qty + 'x ' + i.name), '--------------------------------', 'Total: ' + U.money(o.total), 'Cliente: ' + o.customer_name, o.customer_phone,
      o.mode === 'entrega' ? 'Entregar em: ' + o.address : 'RETIRADA', 'Pagamento: ' + o.payment, o.notes ? 'Obs.: ' + o.notes : ''].join('\n');
    document.body.append(t); try { window.print(); } catch (e) { U.toast('Impressão indisponível neste navegador'); }
  }
  $('openSw').onchange = async () => { store = await api.my.saveStore({ open: $('openSw').checked }); $('openTxt').textContent = store.open ? 'Aberta' : 'Fechada'; };

  /* ---- cardápio ---- */
  async function loadProducts() { products = await api.my.products(); renderProducts(); }
  function renderProducts() {
    $('cats').textContent = ''; [...new Set(products.map(p => p.category))].forEach(c => { const o = el('option'); o.value = c; $('cats').append(o); });
    const L = $('pList'); L.textContent = '';
    if (!products.length) { L.append(el('p', 'hint', 'Seu cardápio está vazio. Adicione o primeiro item acima.')); return; }
    [...new Set(products.map(p => p.category))].forEach(c => {
      L.append(el('h3', '', c)); L.lastChild.style.cssText = 'margin:14px 0 4px;font-size:1rem';
      products.filter(p => p.category === c).forEach(p => {
        const r = el('div', 'prow'), left = el('div');
        if (p.image_url && /^(https:|data:image\/)/.test(p.image_url)) { const im = el('img'); im.src = p.image_url; im.alt = ''; left.append(im); }
        left.append(el('b', '', p.name), el('span', 'hint', '  ' + U.money(p.price)));
        if (p.description) left.append(el('div', 'hint', p.description));
        const right = el('div', 'acts');
        const sw = el('label', 'sw'), cb = el('input'); cb.type = 'checkbox'; cb.checked = p.available;
        cb.onchange = async () => { products = await api.my.saveProduct({ id: p.id, category: p.category, name: p.name, price: p.price, description: p.description, image_url: p.image_url, available: cb.checked }); renderProducts(); };
        sw.append(cb, document.createTextNode('Disponível'));
        const ed = el('button', 'btn btn-ghost btn-sm', 'Editar'); ed.type = 'button'; ed.onclick = () => edit(p);
        const rm = el('button', 'btn btn-ghost btn-sm', 'Remover'); rm.type = 'button'; rm.onclick = async () => { if (!rm.dataset.sure) { rm.dataset.sure = 1; rm.textContent = 'Confirmar'; setTimeout(() => { delete rm.dataset.sure; rm.textContent = 'Remover'; }, 3000); return; } await api.my.deleteProduct(p.id); loadProducts(); };
        right.append(sw, ed, rm); r.append(left, right); L.append(r);
      });
    });
  }
  function edit(p) { editing = p; $('pTitle').textContent = 'Editar item'; $('p-go').textContent = 'Salvar item'; $('p-cancel').classList.remove('hide');
    $('p-cat').value = p.category; $('p-nome').value = p.name; $('p-pr').value = p.price; $('p-desc').value = p.description || ''; $('p-img').value = ''; $('tCar').scrollIntoView(); $('p-nome').focus(); }
  function resetForm() { editing = null; $('fProd').reset(); $('pTitle').textContent = 'Novo item'; $('p-go').textContent = 'Adicionar ao cardápio'; $('p-cancel').classList.add('hide'); }
  $('p-cancel').onclick = resetForm;
  $('fProd').onsubmit = async e => {
    e.preventDefault(); const err = $('p-err'); err.textContent = '';
    const pr = Number($('p-pr').value);
    if (!$('p-cat').value.trim() || $('p-nome').value.trim().length < 2) { err.textContent = 'Informe categoria e nome do item.'; return; }
    if (!(pr >= 0) || $('p-pr').value === '') { err.textContent = 'Informe o preço.'; return; }
    $('p-go').disabled = true;
    try {
      let img = editing ? editing.image_url : '';
      const f = $('p-img').files[0]; if (f) img = await api.my.upload(f);
      products = await api.my.saveProduct({ id: editing && editing.id, category: $('p-cat').value.trim(), name: $('p-nome').value.trim(), description: $('p-desc').value.trim(), price: Math.round(pr * 100) / 100, image_url: img, available: editing ? editing.available : true });
      resetForm(); renderProducts(); U.toast('Item salvo');
    } catch (x) { err.textContent = 'Não foi possível salvar. Tente de novo.'; }
    $('p-go').disabled = false;
  };

  /* ---- loja ---- */
  function renderStore() {
    $('who').classList.remove('hide'); $('whoName').textContent = store.name;
    $('openSw').checked = !!store.open; $('openTxt').textContent = store.open ? 'Aberta' : 'Fechada';
    $('l-nome').value = store.name; $('l-tel').value = store.whatsapp || ''; $('l-fee').value = store.fee || 0; $('l-min').value = store.min_order || 0;
    $('l-color').value = store.color || '#3b1d6e'; $('l-notice').value = store.notice || '';
    const link = U.storeLink(store.slug); $('lnk').value = link; $('see').href = link;
    try { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 }); $('qr').firstChild.setAttribute('role', 'img'); $('qr').firstChild.setAttribute('aria-label', 'QR code do cardápio'); } catch (e) { $('qr').textContent = ''; }
  }
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText($('lnk').value); U.toast('Link copiado'); } catch (e) { $('lnk').select(); U.toast('Selecione e copie o link'); } };
  $('fLoja').onsubmit = async e => {
    e.preventDefault(); const err = $('l-err'); err.textContent = '';
    if ($('l-nome').value.trim().length < 2) { err.textContent = 'Informe o nome da loja.'; return; }
    if ($('l-tel').value && U.digits($('l-tel').value).length < 10) { err.textContent = 'WhatsApp com DDD, ex.: 77 9 9999-9999.'; return; }
    try { store = await api.my.saveStore({ name: $('l-nome').value.trim(), whatsapp: $('l-tel').value.trim(), fee: Number($('l-fee').value) || 0, min_order: Number($('l-min').value) || 0, color: $('l-color').value, notice: $('l-notice').value.trim() }); renderStore(); U.toast('Alterações salvas'); }
    catch (x) { err.textContent = 'Não foi possível salvar. Tente de novo.'; }
  };

  /* ---- início ---- */
  async function boot() {
    const s = await api.auth.session();
    if (!s) { show('vAuth'); return; }
    store = await api.my.store();
    if (!store) { show('vSetup'); return; }
    show('vApp'); renderStore(); lastIds = null;
    await Promise.all([loadOrders(), loadProducts()]);
    if (off) off(); off = api.my.onOrders(loadOrders);
    clearInterval(boot.t); boot.t = setInterval(loadOrders, 20000);
  }
  boot();
})();
