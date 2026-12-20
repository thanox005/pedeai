/* Pedeaí · Administração
 * Segurança: o painel só mostra dados se o servidor autorizar (admin listado + 2 etapas, aal2).
 * Toda leitura/escrita passa por funções RPC com admin_guard(). Nada aqui é confiado ao navegador.
 * Renderização apenas com textContent (sem innerHTML) para evitar XSS vindo de nomes de loja. */
(function () {
  'use strict';
  const { U, sb } = window.PedeAi;
  const $ = id => document.getElementById(id);
  const IDLE_MS = 15 * 60 * 1000;
  const MRR_PRICE = 59;

  // não permitir que a página rode dentro de iframe (clickjacking)
  if (window.top !== window.self) { document.documentElement.innerHTML = ''; return; }

  const views = ['vMsg', 'vLogin', 'vEnroll', 'vChallenge', 'vApp'];
  function show(v) {
    views.forEach(x => $(x).classList.toggle('hide', x !== v));
    $('who').classList.toggle('hide', v !== 'vApp');
  }
  function msg(t, p) { $('msgT').textContent = t; $('msgP').textContent = p || ''; show('vMsg'); }

  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  const fmtDate = d => d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Bahia' }) : '—';
  const fmtDT = d => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Bahia', dateStyle: 'short', timeStyle: 'short' }) : '—';
  const daysFrom = d => d ? Math.ceil((new Date(d) - Date.now()) / 864e5) : null;
  const PLANOS = { trial: 'Em teste', basic: 'Ativo', pro: 'Pro', suspended: 'Suspenso' };

  if (!sb) { msg('Indisponível', 'O banco de dados não está configurado neste ambiente.'); return; }

  /* ---------- sessão inativa ---------- */
  let idleT = null, inApp = false;
  function bump() {
    if (!inApp) return;
    clearTimeout(idleT);
    idleT = setTimeout(async () => { await signOut('Sessão encerrada por inatividade.'); }, IDLE_MS);
  }
  ['click', 'keydown', 'touchstart', 'mousemove'].forEach(ev => document.addEventListener(ev, bump, { passive: true }));

  async function signOut(why) {
    inApp = false; clearTimeout(idleT);
    try { await sb.auth.signOut(); } catch (e) { /* ignora */ }
    if (why) { msg('Você saiu', why); setTimeout(route, 1200); } else route();
  }

  /* ---------- roteamento ---------- */
  async function route() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { show('vLogin'); return; }
    const { data: st, error } = await sb.rpc('admin_status');
    if (error || !st || !st.listed) {
      // resposta genérica: não revela se a conta existe nem por que foi negada
      inApp = false;
      msg('Acesso negado', 'Esta conta não tem permissão de administração.');
      const b = el('button', 'Sair', 'btn btn-ghost'); b.type = 'button'; b.onclick = () => signOut();
      $('msgP').after(b); b.id = 'denyOut';
      return;
    }
    const old = $('denyOut'); if (old) old.remove();
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.currentLevel === 'aal2') return startApp(session);
    if (aal && aal.nextLevel === 'aal2') { $('c-code').value = ''; show('vChallenge'); $('c-code').focus(); return; }
    return startEnroll();
  }

  /* ---------- login ---------- */
  $('fLogin').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('l-err'); err.textContent = '';
    const email = $('l-mail').value.trim(), password = $('l-pass').value;
    if (!email || !password) { err.textContent = 'Informe e-mail e senha.'; return; }
    $('l-go').disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email, password });
    $('l-go').disabled = false;
    $('l-pass').value = '';
    if (error) { err.textContent = 'E-mail ou senha incorretos.'; return; }
    route();
  });

  /* ---------- MFA: cadastro ---------- */
  let enrollFactor = null;
  async function startEnroll() {
    $('e-err').textContent = ''; $('e-code').value = '';
    // remove fatores não verificados deixados por tentativas anteriores
    const { data: f } = await sb.auth.mfa.listFactors();
    for (const x of ((f && f.all) || [])) if (x.factor_type === 'totp' && x.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Pedeaí admin' });
    if (error) { msg('Não foi possível iniciar a verificação', 'Confirme se o MFA (TOTP) está ativado no Supabase Auth. ' + error.message); return; }
    enrollFactor = data.id;
    $('qrImg').src = data.totp.qr_code;           // data: URI
    $('qrSecret').textContent = data.totp.secret;
    show('vEnroll'); $('e-code').focus();
  }
  $('fEnroll').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('e-err'); err.textContent = '';
    const code = $('e-code').value.replace(/\D/g, '');
    if (code.length !== 6) { err.textContent = 'Digite os 6 dígitos.'; return; }
    const ch = await sb.auth.mfa.challenge({ factorId: enrollFactor });
    if (ch.error) { err.textContent = 'Erro: ' + ch.error.message; return; }
    const v = await sb.auth.mfa.verify({ factorId: enrollFactor, challengeId: ch.data.id, code });
    if (v.error) { err.textContent = 'Código incorreto. Confira a hora do celular e tente de novo.'; return; }
    route();
  });

  /* ---------- MFA: desafio ---------- */
  $('fChallenge').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('c-err'); err.textContent = '';
    const code = $('c-code').value.replace(/\D/g, '');
    if (code.length !== 6) { err.textContent = 'Digite os 6 dígitos.'; return; }
    const { data: f } = await sb.auth.mfa.listFactors();
    const fac = ((f && f.totp) || [])[0];
    if (!fac) { err.textContent = 'Nenhum autenticador encontrado.'; return; }
    const ch = await sb.auth.mfa.challenge({ factorId: fac.id });
    if (ch.error) { err.textContent = 'Erro: ' + ch.error.message; return; }
    const v = await sb.auth.mfa.verify({ factorId: fac.id, challengeId: ch.data.id, code });
    $('c-code').value = '';
    if (v.error) { err.textContent = 'Código incorreto ou expirado.'; return; }
    route();
  });
  $('c-out').onclick = () => signOut();
  $('out').onclick = () => signOut();

  /* ---------- app ---------- */
  let stores = [], loaded = {};
  async function startApp(session) {
    inApp = true; bump();
    $('whoMail').textContent = session.user.email || '';
    show('vApp');
    await sb.rpc('admin_register_access');               // trilha de auditoria (deduplicada no servidor)
    loaded = {};
    await loadTab('tVis');
  }

  // erro de autorização no servidor: volta ao roteamento (sessão rebaixada/expirada)
  function guardErr(error) {
    if (!error) return false;
    if (error.code === '42501' || /não autorizado|not authorized|JWT/i.test(error.message || '')) { route(); return true; }
    U.toast('Erro: ' + error.message);
    return true;
  }

  document.querySelectorAll('nav.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('nav.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    ['tVis', 'tLojas', 'tSeg', 'tLog'].forEach(t => $(t).classList.toggle('hide', t !== b.dataset.t));
    loadTab(b.dataset.t);
  }));

  async function loadTab(t) {
    if (t === 'tVis') return loadVis();
    if (t === 'tLojas') return loadStores();
    if (t === 'tSeg') return loadSeg();
    if (t === 'tLog') return loadLog();
  }

  /* ----- visão geral ----- */
  function kpi(label, value, sub, cls) {
    const d = el('div', null, 'kpi' + (cls ? ' ' + cls : ''));
    d.append(el('span', label), el('b', value), el('small', sub || ''));
    return d;
  }
  async function loadVis() {
    const [o, s] = await Promise.all([sb.rpc('admin_overview'), sb.rpc('admin_series', { p_days: 30 })]);
    if (o.error) return guardErr(o.error);
    const d = o.data || {}, pl = d.por_plano || {};
    const pagos = (pl.basic || 0) + (pl.pro || 0);
    const k = $('kpis'); k.textContent = '';
    k.append(
      kpi('Lojas', d.lojas ?? 0, (pl.trial || 0) + ' em teste · ' + pagos + ' pagas · ' + (pl.suspended || 0) + ' suspensas'),
      kpi('MRR estimado', U.money(pagos * MRR_PRICE), pagos + ' × ' + U.money(MRR_PRICE)),
      kpi('Vendas hoje', U.money(d.vendas_hoje), (d.pedidos_hoje || 0) + ' pedidos'),
      kpi('Vendas 7 dias', U.money(d.vendas_7d), (d.pedidos_7d || 0) + ' pedidos'),
      kpi('Vendas 30 dias', U.money(d.vendas_30d), (d.pedidos_30d || 0) + ' pedidos'),
      kpi('Cadastros 7 dias', d.cadastros_7d ?? 0, (d.lojas_ativas_7d || 0) + ' lojas com pedido na semana'),
      kpi('Testes vencendo (3 dias)', d.testes_vencendo_3d ?? 0, 'hora de falar com o dono', d.testes_vencendo_3d ? 'warn' : ''),
      kpi('Testes vencidos', d.testes_vencidos ?? 0, 'sem decisão', d.testes_vencidos ? 'bad' : ''),
      kpi('Lojas sem produtos', d.lojas_sem_itens ?? 0, 'precisam de ajuda para montar', d.lojas_sem_itens ? 'warn' : '')
    );
    const rows = (s.data || []);
    bars($('chV'), rows.map(r => ({ l: r.dia, v: Number(r.vendas) })), true);
    bars($('chP'), rows.map(r => ({ l: r.dia, v: Number(r.pedidos) })), false);
    const top = $('top'); top.textContent = '';
    const t = d.top_lojas_30d || [];
    if (!t.length) top.append(el('p', 'Ainda sem vendas no período.', 'muted'));
    else {
      const ol = el('ol'); ol.style.margin = '0'; ol.style.paddingLeft = '20px';
      t.slice(0, 5).forEach(x => ol.append(el('li', (x.name || x.slug) + ' — ' + U.money(x.vendas) + ' em ' + x.pedidos + ' pedidos')));
      top.append(ol);
    }
  }

  const NS = 'http://www.w3.org/2000/svg';
  function bars(host, pts, money) {
    host.textContent = '';
    const W = 560, H = 190, pad = { l: 8, r: 8, t: 14, b: 22 };
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'chart');
    svg.setAttribute('role', 'img');
    const total = pts.reduce((a, p) => a + p.v, 0);
    svg.setAttribute('aria-label', 'Gráfico dos últimos 30 dias. Total: ' + (money ? U.money(total) : total));
    const max = Math.max(1, ...pts.map(p => p.v));
    const bw = (W - pad.l - pad.r) / Math.max(1, pts.length);
    pts.forEach((p, i) => {
      const h = Math.round((H - pad.t - pad.b) * p.v / max);
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', pad.l + i * bw + 1.5); r.setAttribute('width', Math.max(2, bw - 3));
      r.setAttribute('y', H - pad.b - h); r.setAttribute('height', h);
      r.setAttribute('rx', 3); r.setAttribute('fill', p.v ? '#3b1d6e' : '#e3e0ec');
      if (!p.v) { r.setAttribute('height', 2); r.setAttribute('y', H - pad.b - 2); }
      const tt = document.createElementNS(NS, 'title');
      tt.textContent = fmtDate(p.l + 'T12:00:00') + ': ' + (money ? U.money(p.v) : p.v);
      r.append(tt); svg.append(r);
    });
    [[0, pts[0]], [pts.length - 1, pts[pts.length - 1]]].forEach(([i, p], n) => {
      if (!p) return;
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', n ? W - pad.r : pad.l); t.setAttribute('y', H - 6); t.setAttribute('text-anchor', n ? 'end' : 'start');
      t.textContent = fmtDate(p.l + 'T12:00:00'); svg.append(t);
    });
    const m = document.createElementNS(NS, 'text');
    m.setAttribute('x', pad.l); m.setAttribute('y', 10); m.textContent = 'máx. ' + (money ? U.money(max) : max);
    svg.append(m);
    host.append(svg);
  }

  /* ----- lojas ----- */
  function flagsOf(s) {
    const f = [];
    if (s.plan === 'trial') {
      const dd = daysFrom(s.trial_ends_at);
      if (dd !== null && dd < 0) f.push(['Teste vencido', 'bad']);
      else if (dd !== null && dd <= 3) f.push(['Teste acaba em ' + dd + 'd', 'warn']);
    }
    if (!s.itens) f.push(['Sem produtos', 'warn']);
    else if (s.plan !== 'suspended' && !s.pedidos_30d) f.push(['Sem pedidos em 30d', 'info']);
    if (s.plan === 'suspended') f.push(['Fora do ar', 'bad']);
    return f;
  }
  async function loadStores() {
    const { data, error } = await sb.rpc('admin_stores');
    if (error) return guardErr(error);
    stores = data || [];
    renderStores();
  }
  function renderStores() {
    const q = $('q').value.trim().toLowerCase(), pf = $('fPlano').value, at = $('fAtencao').checked;
    const list = stores.filter(s => {
      if (pf && s.plan !== pf) return false;
      if (at && !flagsOf(s).some(f => f[1] !== 'info')) return false;
      if (!q) return true;
      return [s.name, s.slug, s.dono_email, s.whatsapp].join(' ').toLowerCase().includes(q);
    });
    $('count').textContent = list.length + ' de ' + stores.length + ' lojas';
    const tb = $('rows'); tb.textContent = '';
    if (!list.length) {
      const tr = el('tr'); const td = el('td', 'Nenhuma loja encontrada.', 'muted'); td.colSpan = 9; tr.append(td); tb.append(tr); return;
    }
    list.forEach(s => {
      const tr = el('tr'); tr.tabIndex = 0;
      const c1 = el('td'); c1.append(el('b', s.name), el('div', '/' + s.slug, 'muted'));
      const fl = el('div', null, 'flags'); flagsOf(s).forEach(f => fl.append(el('span', f[0], 'pill pill-' + f[1]))); c1.append(fl);
      const pc = s.plan === 'suspended' ? 'bad' : s.plan === 'trial' ? 'warn' : 'ok';
      const c2 = el('td'); c2.append(el('span', PLANOS[s.plan] || s.plan, 'pill pill-' + pc));
      const dd = daysFrom(s.trial_ends_at);
      const c3 = el('td', s.plan === 'trial' ? fmtDate(s.trial_ends_at) + (dd !== null ? ' (' + dd + 'd)' : '') : '—');
      const c4 = el('td'); c4.append(el('div', s.dono_email || '—'), el('div', s.whatsapp || '', 'muted'));
      tr.append(c1, c2, c3, c4, el('td', fmtDT(s.last_sign_in_at)),
        el('td', String(s.itens), 'n'), el('td', String(s.pedidos_30d), 'n'), el('td', U.money(s.vendas_30d), 'n'), el('td', fmtDT(s.ultimo_pedido)));
      const open = () => openStore(s.id);
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      tb.append(tr);
    });
  }
  ['q', 'fPlano', 'fAtencao'].forEach(id => $(id).addEventListener('input', renderStores));
  $('reload').onclick = loadStores;

  $('csv').onclick = () => {
    const cols = ['name', 'slug', 'plan', 'trial_ends_at', 'dono_email', 'whatsapp', 'itens', 'pedidos_30d', 'vendas_30d', 'ultimo_pedido', 'created_at'];
    const safe = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = '\ufeff' + cols.join(',') + '\n' + stores.map(s => cols.map(c => safe(s[c])).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'lojas-pedeai.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  /* ----- detalhe da loja ----- */
  let cur = null;
  async function openStore(id) {
    const { data, error } = await sb.rpc('admin_store_detail', { p_store: id });
    if (error) return guardErr(error);
    cur = data.loja;
    const l = cur;
    $('dName').textContent = l.name;
    const info = $('dInfo'); info.textContent = '';
    const row = (k, v) => { const d = el('div'); d.append(el('small', k), document.createTextNode(v ?? '—')); info.append(d); };
    row('Endereço', '/' + l.slug); row('Dono', l.dono_email); row('WhatsApp', l.whatsapp);
    row('Cadastro', fmtDate(l.created_at)); row('Último acesso', fmtDT(l.ultimo_acesso));
    row('Aberta agora', l.open ? 'Sim' : 'Não'); row('Teste até', fmtDate(l.trial_ends_at));
    const ps = Object.entries(data.por_status || {}).map(([k, v]) => k + ': ' + v).join(' · ');
    row('Pedidos por status', ps || 'nenhum');
    const mv = (data.mais_vendidos_30d || []).slice(0, 3).map(x => x.name + ' (' + x.qtd + ')').join(', ');
    row('Mais vendidos (30d)', mv || '—');
    const links = $('dLinks'); links.textContent = '';
    const a1 = el('a', 'Abrir cardápio', 'btn btn-ghost btn-sm'); a1.href = 'loja.html?s=' + encodeURIComponent(l.slug); a1.target = '_blank'; a1.rel = 'noopener';
    links.append(a1);
    const wa = U.digits(l.whatsapp || '');
    if (wa) { const a2 = el('a', 'Chamar no WhatsApp', 'btn btn-ghost btn-sm'); a2.href = U.waLink(wa, 'Olá! Aqui é do Pedeaí.'); a2.target = '_blank'; a2.rel = 'noopener'; links.append(a2); }
    $('d-plan').value = l.plan; $('d-ext').value = '0'; $('d-nota').value = ''; $('d-err').textContent = ''; $('n-txt').value = '';
    $('d-save').disabled = l.slug === 'demo';
    renderHist(data.historico || []);
    if (!$('dlg').open) $('dlg').showModal();
  }
  function renderHist(h) {
    const box = $('dHist'); box.textContent = '';
    if (!h.length) { box.append(el('p', 'Sem registros.', 'muted')); return; }
    h.forEach(x => {
      const d = el('div'); d.append(el('b', fmtDT(x.at) + ' · ' + x.action), el('div', (x.admin_email || '') + ' ' + (x.detail ? JSON.stringify(x.detail) : ''), 'muted'));
      box.append(d);
    });
  }
  $('dClose').onclick = () => $('dlg').close();

  $('fPlan').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('d-err'); err.textContent = '';
    if (!cur) return;
    const plan = $('d-plan').value, ext = +$('d-ext').value, nota = $('d-nota').value.trim();
    if (plan === 'suspended' && !confirm('Suspender "' + cur.name + '"? O cardápio sai do ar para os clientes.')) return;
    if (plan !== cur.plan && !nota) { err.textContent = 'Escreva o motivo da mudança de plano.'; return; }
    $('d-save').disabled = true;
    const { error } = await sb.rpc('admin_set_plan', { p_store: cur.id, p_plan: plan, p_extend_days: ext, p_note: nota || null });
    $('d-save').disabled = false;
    if (error) { err.textContent = error.message; return; }
    U.toast('Alteração salva e registrada.');
    const id = cur.id; await loadStores(); await openStore(id);
  });
  $('fNota').addEventListener('submit', async e => {
    e.preventDefault();
    const t = $('n-txt').value.trim(); if (!t || !cur) return;
    const { error } = await sb.rpc('admin_add_note', { p_store: cur.id, p_note: t });
    if (error) { $('d-err').textContent = error.message; return; }
    U.toast('Nota registrada.'); await openStore(cur.id);
  });

  /* ----- segurança ----- */
  async function loadSeg() {
    const { data, error } = await sb.rpc('admin_security');
    if (error) return guardErr(error);
    const host = $('seg'); host.textContent = '';
    const k = el('div', null, 'kpis');
    k.append(
      kpi('Contas de usuários', data.usuarios_total ?? 0, (data.usuarios_sem_confirmar || 0) + ' sem e-mail confirmado', data.usuarios_sem_confirmar ? 'warn' : ''),
      kpi('Cadastros em 24h', data.cadastros_24h ?? 0, 'picos podem indicar abuso', (data.cadastros_24h || 0) > 20 ? 'warn' : ''),
      kpi('Telefones com muitos pedidos (24h)', data.telefones_muitos_pedidos_24h ?? 0, 'possível spam', data.telefones_muitos_pedidos_24h ? 'warn' : ''),
      kpi('Lojas suspensas', data.lojas_suspensas ?? 0, ''),
      kpi('Ações de admin (24h)', data.atos_admin_24h ?? 0, (data.acessos_admin_24h || 0) + ' acessos ao painel')
    );
    host.append(k);
    const c1 = el('div', null, 'card'); c1.append(el('h2', 'Administradores'));
    const ul = el('ul'); (data.admins || []).forEach(a => ul.append(el('li', (a.email || '—') + ' · último acesso ' + fmtDT(a.last_sign_in_at))));
    c1.append(ul);
    const c2 = el('div', null, 'card'); c2.style.marginTop = '14px'; c2.append(el('h2', 'Como este painel é protegido'));
    const ul2 = el('ul', null, 'secure');
    ['Só entra quem está na lista de administradores E confirmou o código do autenticador (2 etapas).',
      'As tabelas de administração são fechadas ao público; o acesso é feito só por funções que checam a permissão a cada chamada.',
      'Cada acesso e cada alteração (plano, teste, nota) fica no registro, que não pode ser editado nem apagado.',
      'Nome, telefone e endereço dos clientes finais nunca aparecem aqui (LGPD: só dados agregados).',
      'A sessão é encerrada após 15 minutos sem uso.',
      'Para dar ou tirar acesso de administrador: veja docs/ADMIN.md.'
    ].forEach(t => { const li = el('li'); li.append(el('span', '✓', 'ok'), el('span', t)); ul2.append(li); });
    c2.append(ul2);
    host.append(c1, c2);
  }

  /* ----- registro ----- */
  async function loadLog() {
    const { data, error } = await sb.rpc('admin_log_list', { p_limit: 200 });
    if (error) return guardErr(error);
    const tb = $('logRows'); tb.textContent = '';
    (data || []).forEach(x => {
      const tr = el('tr'); tr.style.cursor = 'default';
      tr.append(el('td', fmtDT(x.at)), el('td', x.admin_email || '—'), el('td', x.action), el('td', x.loja || '—'), el('td', x.detail ? JSON.stringify(x.detail) : ''));
      tb.append(tr);
    });
    if (!(data || []).length) { const tr = el('tr'); const td = el('td', 'Sem registros.', 'muted'); td.colSpan = 5; tr.append(td); tb.append(tr); }
  }

  // se a sessão cair em outra aba ou expirar
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && inApp) { inApp = false; route(); } });

  msg('Carregando', 'Verificando sessão…');
  route();
})();
