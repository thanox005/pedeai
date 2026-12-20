/* Camada de dados do Pedeaí.
 * Duas implementações com a mesma interface:
 *  - supabase: produção (banco, login, tempo real, regras RLS no servidor)
 *  - demo: localStorage, para apresentar o produto sem nenhum servidor
 * As páginas só falam com window.PedeAi.api. */
(function () {
  const cfg = window.PEDEAI_CONFIG || {};
  const live = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);

  const U = {
    money: n => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
    digits: s => String(s || '').replace(/\D/g, ''),
    waLink(tel, txt) {
      const n = U.digits(tel);
      if (n.length < 10) return '';
      return 'https://wa.me/' + (n.startsWith('55') ? n : '55' + n) + '?text=' + encodeURIComponent(txt);
    },
    slugify: s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40),
    siteUrl() {
      if (cfg.siteUrl) return cfg.siteUrl.replace(/\/$/, '');
      return location.origin + location.pathname.replace(/\/[^/]*$/, '');
    },
    storeLink(slug) { return U.siteUrl() + '/loja.html?s=' + encodeURIComponent(slug); },
    toast(msg) {
      let t = document.getElementById('toast');
      if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
      t.textContent = msg; t.classList.add('on');
      clearTimeout(U._t); U._t = setTimeout(() => t.classList.remove('on'), 2600);
    },
    /* Regras de validação compartilhadas com o servidor (a função create_order repete todas). */
    orderError(o, store, sub) {
      if (!store.open) return 'A loja está fechada agora.';
      if (!o.items.length) return 'Escolha ao menos um item.';
      if (store.min_order > 0 && sub < store.min_order) return 'O pedido mínimo é ' + U.money(store.min_order) + '. Faltam ' + U.money(store.min_order - sub) + '.';
      if (!o.name || o.name.trim().length < 2) return 'Informe seu nome.';
      if (U.digits(o.phone).length < 10) return 'Informe seu WhatsApp com DDD.';
      if (o.mode === 'entrega' && (!o.address || o.address.trim().length < 6)) return 'Informe o endereço de entrega.';
      return '';
    }
  };

  /* ---------------------------------------------------------------- DEMO */
  function demoApi() {
    const KEY = 'pedeai.demo.v2';
    const seed = () => ({
      user: null, counter: 2,
      store: { id: 's1', slug: 'demo', name: 'Marmitaria da Rosa', whatsapp: '', fee: 5, min_order: 20, open: true, color: '#3b1d6e',
        notice: 'Seg a sáb, 11h às 14h30 e 18h às 22h. Entregamos no centro e bairros próximos.' },
      products: [
        { id: 'p1', category: 'Marmitas', name: 'Marmita executiva', description: 'Arroz, feijão, bife acebolado, salada e farofa', price: 22, available: true, image_url: '' },
        { id: 'p2', category: 'Marmitas', name: 'Marmita fitness', description: 'Frango grelhado, legumes e batata-doce', price: 26, available: true, image_url: '' },
        { id: 'p3', category: 'Lanches', name: 'X-Burger', description: 'Pão, hambúrguer, queijo, alface e tomate', price: 18, available: true, image_url: '' },
        { id: 'p4', category: 'Lanches', name: 'X-Frango', description: 'Filé de frango empanado, queijo e maionese da casa', price: 17, available: true, image_url: '' },
        { id: 'p5', category: 'Bebidas', name: 'Suco natural 500 ml', description: 'Laranja, maracujá ou abacaxi', price: 8, available: true, image_url: '' },
        { id: 'p6', category: 'Bebidas', name: 'Refrigerante lata', description: '', price: 6, available: true, image_url: '' },
        { id: 'p7', category: 'Bebidas', name: 'Água sem gás', description: 'Esgotado hoje', price: 3, available: false, image_url: '' }],
      orders: [
        { id: 'o-ex1', number: 1, created_at: new Date(Date.now() - 6 * 60000).toISOString(), status: 'novo', customer_name: 'Exemplo: Carlos', customer_phone: '77999990001', mode: 'entrega', address: 'Rua das Acácias, 120, Centro', payment: 'Pix', change_for: null, notes: 'Sem cebola', subtotal: 44, fee: 5, total: 49, items: [{ name: 'Marmita executiva', qty: 2, unit_price: 22 }] },
        { id: 'o-ex2', number: 2, created_at: new Date(Date.now() - 22 * 60000).toISOString(), status: 'prep', customer_name: 'Exemplo: Juliana', customer_phone: '77999990002', mode: 'retirada', address: '', payment: 'Dinheiro', change_for: 50, notes: '', subtotal: 24, fee: 0, total: 24, items: [{ name: 'X-Burger', qty: 1, unit_price: 18 }, { name: 'Refrigerante lata', qty: 1, unit_price: 6 }] }]
    });
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { return seed(); } };
    const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* sem armazenamento: segue em memória */ } };
    let mem = load();
    const st = () => { mem = load(); return mem; };

    return {
      mode: 'demo',
      async getStore(slug) {
        const s = st(); /* demo: uma loja só; o slug é ignorado para funcionar em qualquer endereço */
        return { store: s.store, products: s.products };
      },
      async createOrder(slug, o) {
        const s = st();
        const lines = [];
        for (const it of o.items) {
          const p = s.products.find(x => x.id === it.id && x.available);
          if (!p) return { error: 'Um item ficou indisponível. Atualize o cardápio.' };
          lines.push({ name: p.name, qty: Math.min(50, Math.max(1, it.qty | 0)), unit_price: p.price });
        }
        const sub = lines.reduce((a, l) => a + l.qty * l.unit_price, 0);
        const msg = U.orderError(o, s.store, sub);
        if (msg) return { error: msg };
        const fee = o.mode === 'entrega' ? Number(s.store.fee) || 0 : 0;
        s.counter += 1;
        const ord = { id: 'o' + Date.now(), number: s.counter, created_at: new Date().toISOString(), status: 'novo',
          customer_name: o.name.trim().slice(0, 80), customer_phone: o.phone.trim().slice(0, 30), mode: o.mode,
          address: o.mode === 'entrega' ? o.address.trim().slice(0, 200) : '', payment: o.payment,
          change_for: o.change_for || null, notes: (o.notes || '').trim().slice(0, 300), subtotal: sub, fee, total: sub + fee, items: lines };
        s.orders.unshift(ord); save(s);
        return { number: ord.number, total: ord.total, store: s.store, order: ord };
      },
      auth: {
        async session() { return st().user; },
        async signIn(email) { const s = st(); s.user = { email: email || 'demo@pedeai.app' }; save(s); return { user: s.user }; },
        async signUp(email) { return this.signIn(email); },
        async signOut() { const s = st(); s.user = null; save(s); }
      },
      my: {
        async store() { return st().store; },
        async saveStore(v) { const s = st(); s.store = Object.assign({}, s.store, v); save(s); return s.store; },
        async products() { return st().products; },
        async saveProduct(p) {
          const s = st();
          if (p.id) s.products = s.products.map(x => x.id === p.id ? Object.assign({}, x, p) : x);
          else s.products.push(Object.assign({ id: 'p' + Date.now(), available: true, image_url: '' }, p));
          save(s); return s.products;
        },
        async deleteProduct(id) { const s = st(); s.products = s.products.filter(x => x.id !== id); save(s); },
        async orders() { return st().orders; },
        async setStatus(id, status) { const s = st(); const o = s.orders.find(x => x.id === id); if (o) o.status = status; save(s); },
        async deleteOrder(id) { const s = st(); s.orders = s.orders.filter(x => x.id !== id); save(s); },
        onOrders(cb) { const h = e => { if (e.key === KEY) cb(); }; addEventListener('storage', h); return () => removeEventListener('storage', h); },
        async upload(file) { return resizeToDataUrl(file, 480); },
        async resetDemo() { localStorage.removeItem(KEY); mem = seed(); }
      }
    };
  }

  function resizeToDataUrl(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.src = url;
    });
  }

  /* ------------------------------------------------------------ SUPABASE */
  function liveApi() {
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
    const norm = o => Object.assign({}, o, { items: (o.order_items || o.items || []).map(i => ({ name: i.name, qty: i.qty, unit_price: Number(i.unit_price) })) });
    let myStoreId = null;
    const mine = async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return null;
      const { data } = await sb.from('stores').select('*').eq('owner_id', user.id).maybeSingle();
      myStoreId = data ? data.id : null; return data;
    };
    return {
      mode: 'live',
      _sb: sb,
      async getStore(slug) {
        const { data: store } = await sb.from('stores').select('id,slug,name,whatsapp,fee,min_order,open,color,notice').eq('slug', slug).maybeSingle();
        if (!store) return null;
        const { data: products } = await sb.from('products').select('*').eq('store_id', store.id).order('position').order('name');
        return { store, products: products || [] };
      },
      async createOrder(slug, o) {
        const { data, error } = await sb.rpc('create_order', {
          p_slug: slug, p_name: o.name, p_phone: o.phone, p_mode: o.mode, p_address: o.address || '',
          p_payment: o.payment, p_change: o.change_for || null, p_notes: o.notes || '',
          p_items: o.items.map(i => ({ id: i.id, qty: i.qty }))
        });
        if (error) return { error: (error.message || 'Não foi possível enviar o pedido.').replace(/^.*?PEDEAI:\s*/, '').replace(/(\d)\.(\d{2})/g, '$1,$2').trim() };
        return data;
      },
      auth: {
        async session() { const { data } = await sb.auth.getSession(); return data.session ? { email: data.session.user.email } : null; },
        async signIn(email, pass) { const { data, error } = await sb.auth.signInWithPassword({ email, password: pass }); if (error) throw error; return data; },
        async signUp(email, pass) { const { data, error } = await sb.auth.signUp({ email, password: pass }); if (error) throw error; return data; },
        async signOut() { await sb.auth.signOut(); }
      },
      my: {
        store: mine,
        async saveStore(v) {
          const { data: { user } } = await sb.auth.getUser();
          const cur = await mine();
          const q = cur ? sb.from('stores').update(v).eq('id', cur.id) : sb.from('stores').insert(Object.assign({ owner_id: user.id }, v));
          const { data, error } = await q.select().single();
          if (error) throw error; myStoreId = data.id; return data;
        },
        async products() { if (!myStoreId) await mine(); const { data } = await sb.from('products').select('*').eq('store_id', myStoreId).order('position').order('name'); return data || []; },
        async saveProduct(p) {
          if (!myStoreId) await mine();
          const row = { category: p.category, name: p.name, description: p.description || '', price: p.price, available: p.available !== false, image_url: p.image_url || '' };
          const { error } = p.id ? await sb.from('products').update(row).eq('id', p.id) : await sb.from('products').insert(Object.assign({ store_id: myStoreId }, row));
          if (error) throw error; return this.products();
        },
        async deleteProduct(id) { await sb.from('products').delete().eq('id', id); },
        async orders() {
          if (!myStoreId) await mine();
          const { data } = await sb.from('orders').select('*, order_items(name,qty,unit_price)').eq('store_id', myStoreId).order('created_at', { ascending: false }).limit(150);
          return (data || []).map(norm);
        },
        async setStatus(id, status) { await sb.from('orders').update({ status }).eq('id', id); },
        async deleteOrder(id) { await sb.from('orders').delete().eq('id', id); },
        onOrders(cb) {
          const ch = sb.channel('orders-' + myStoreId).on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: 'store_id=eq.' + myStoreId }, cb).subscribe();
          return () => sb.removeChannel(ch);
        },
        async upload(file) {
          const { data: { user } } = await sb.auth.getUser();
          const path = user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.jpg';
          const blob = await new Promise(async (res, rej) => { try { const d = await resizeToDataUrl(file, 900); res(await (await fetch(d)).blob()); } catch (e) { rej(e); } });
          const { error } = await sb.storage.from('produtos').upload(path, blob, { contentType: 'image/jpeg' });
          if (error) throw error;
          return sb.storage.from('produtos').getPublicUrl(path).data.publicUrl;
        }
      }
    };
  }

  const api = live ? liveApi() : demoApi();
  window.PedeAi = { U, api, sb: api._sb || null };
})();
