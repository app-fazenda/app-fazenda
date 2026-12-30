/* Banco local (IndexedDB) + fila de envio + sincronização com o Supabase.
   Oferece a mesma interface de banco que o app.js já usa: collection().onSnapshot e doc().set. */
const Banco = (() => {
  const CFG = 'fazenda.supabase', $ = (s, e = document) => e.querySelector(s), h = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
  let idb, sb = null, mem = new Map(), ouvintes = {}, est = { pend: 0, fase: 'parado', em: ls.get('fazenda.ultima'), recusados: 0 }, aoMudar = () => { };
  const canal = 'BroadcastChannel' in self ? new BroadcastChannel('fazenda') : null;
  /* ---------- IndexedDB ---------- */
  const abreIdb = () => new Promise((ok, no) => { const r = indexedDB.open('fazenda', 1); r.onupgradeneeded = () => { r.result.createObjectStore('regs', { keyPath: 'k' }); r.result.createObjectStore('fila', { keyPath: 'k' }); r.result.createObjectStore('meta', { keyPath: 'k' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = (lojas, modo, f) => new Promise((ok, no) => { const t = idb.transaction(lojas, modo, modo === 'readwrite' ? { durability: 'strict' } : undefined); let v; t.oncomplete = () => ok(v?.result !== undefined ? v.result : v); t.onerror = t.onabort = () => no(t.error || Error('Falha ao gravar neste aparelho.')); v = f(...lojas.map(l => t.objectStore(l))); });
  const meta = async k => (await tx(['meta'], 'readonly', m => m.get(k)))?.v, poeMeta = (k, v) => tx(['meta'], 'readwrite', m => { m.put({ k, v }); });
  const fila = () => tx(['fila'], 'readonly', f => f.getAll());
  const conta = async () => { const f = await fila(); est.pend = f.filter(x => !x.erro).length; est.recusados = f.filter(x => x.erro).length; aoMudar(); };
  /* ---------- interface usada pelo app ---------- */
  const foto = c => ({ docs: [...(mem.get(c) || new Map())].map(([id, r]) => ({ id, exists: true, data: () => r })), metadata: { fromCache: false, hasPendingWrites: false } });
  const emite = cs => { for (const c of cs) for (const f of ouvintes[c] || []) f(foto(c)); };
  const poeMem = (c, id, d) => { if (!mem.has(c)) mem.set(c, new Map()); mem.get(c).set(id, d); };
  /* muitas gravações seguidas (restaurar cópia) viram um aviso só */
  const juntos = new Set(); let tj; const emiteJunto = c => { juntos.add(c); tj ??= setTimeout(() => { tj = null; const cs = [...juntos]; juntos.clear(); emite(cs); conta(); }, 40); };
  let ordem = Date.now(), gravou = 0;
  const db = {
    collection: c => ({ onSnapshot(f) { (ouvintes[c] ??= []).push(f); queueMicrotask(() => f(foto(c))); } }),
    doc: p => ({
      async set(d) {
        const i = p.indexOf('/'), col = p.slice(0, i), id = p.slice(i + 1); d = JSON.parse(JSON.stringify(d));
        await tx(['regs', 'fila'], 'readwrite', (r, f) => { // registro e fila gravam juntos ou nenhum grava
          const a = r.get(p), q = f.get(p);
          q.onsuccess = () => { const base = q.result ? q.result.base : a.result?.seq || 0; r.put({ k: p, col, id, d, seq: a.result?.seq || 0 }); f.put({ k: p, col, id, d, base, op: crypto.randomUUID(), n: ++ordem }); };
        });
        poeMem(col, id, d); gravou = Date.now(); est.pend = Math.max(1, est.pend); emiteJunto(col); canal?.postMessage([p]); logo();
      }
    })
  };
  async function carrega() { mem = new Map(); for (const r of await tx(['regs'], 'readonly', s => s.getAll())) poeMem(r.col, r.id, r.d); }
  if (canal) canal.onmessage = async () => { await carrega(); emite(Object.keys(ouvintes)); conta(); };
  /* ---------- sincronização: primeiro envia, depois baixa ---------- */
  let tm; const logo = (ms = 1200) => { clearTimeout(tm); tm = setTimeout(sincroniza, ms); };
  const falha = e => { const m = String(e?.message || e); if (/FALTA_SEGUNDO_FATOR/.test(m)) return 'codigo'; if (/SEM_LOGIN|JWT|401/.test(m) || e?.code === '42501' || e?.status === 401) return 'login'; return navigator.onLine === false ? 'offline' : 'servidor'; };
  let rodando = null, denovo = false;
  function sincroniza() {
    if (rodando) { denovo = true; return rodando; }
    const f = () => passo().catch(e => { est.fase = falha(e); est.detalhe = e?.message; });
    rodando = (navigator.locks ? navigator.locks.request('fazenda-sync', f) : f()).finally(async () => { rodando = null; await conta(); if (denovo) { denovo = false; logo(50); } });
    return rodando;
  }
  async function rpc(n, a) { const { data, error } = await sb.rpc(n, a).abortSignal(AbortSignal.timeout(30000)); if (error) throw error; return data; }
  async function passo() {
    if (!sb) return; if (navigator.onLine === false) { est.fase = 'offline'; return; }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { est.fase = localStorage.getItem('fazenda.sessao') ? 'servidor' : 'login'; return; }
    if (session.user.id !== await meta('user')) { est.fase = 'login'; return; }
    est.fase = 'enviando'; aoMudar(); let conf = 0;
    for (; ;) {
      const ps = (await fila()).filter(x => !x.erro).sort((a, b) => a.n - b.n), lote = []; let tam = 0;
      for (const p of ps) { tam += JSON.stringify(p.d).length; if (lote.length && (lote.length >= 50 || tam > 6e5)) break; lote.push(p); }
      if (!lote.length) break;
      const rs = await rpc('enviar', { ops: lote.map(p => ({ op: p.op, col: p.col, id: p.id, dados: p.d, base: p.base })) });
      const por = new Map(rs.map(r => [r.op, r])); if (!lote.every(p => por.has(p.op))) throw Error('Resposta incompleta do servidor.');
      await tx(['regs', 'fila'], 'readwrite', (r, f) => {
        for (const p of lote) {
          const x = por.get(p.op); if (x.conflito) conf++;
          const q = f.get(p.k), g = r.get(p.k);
          g.onsuccess = () => {
            const at = q.result; if (x.ok && g.result) r.put({ ...g.result, seq: Math.max(g.result.seq || 0, x.seq) });
            if (!at) return;
            if (at.op === p.op) x.ok ? f.delete(p.k) : f.put({ ...at, erro: x.erro }); else if (x.ok) f.put({ ...at, base: x.seq }); // editado de novo durante o envio
          };
        }
      });
      await conta();
    }
    for (; ;) {
      const desde = await meta('cursor') || 0, rs = await rpc('mudancas', { desde, limite: 500 }), cols = new Set(), novos = []; if (!rs.length) break;
      await tx(['regs', 'fila', 'meta'], 'readwrite', (r, f, m) => {
        for (const x of rs) { const k = `${x.col}/${x.id}`, q = f.get(k); q.onsuccess = () => { if (q.result) return; r.put({ k, col: x.col, id: x.id, d: x.dados, seq: x.seq }); novos.push(x); }; } // o que ainda vai ser enviado daqui não é sobrescrito
        m.put({ k: 'cursor', v: rs[rs.length - 1].seq });
      });
      for (const x of novos) { poeMem(x.col, x.id, x.dados); cols.add(x.col); } if (cols.size) { emite(cols); canal?.postMessage([...cols]); }
      if (rs.length < 500) break;
    }
    est.fase = 'ok'; est.em = Date.now(); ls.set('fazenda.ultima', est.em);
    if (conf) avisoConf(conf);
  }
  let avisoConf = () => { };
  setInterval(() => document.visibilityState === 'visible' && sincroniza(), 60000);
  addEventListener('online', () => logo(300)); addEventListener('offline', () => { est.fase = 'offline'; aoMudar(); });
  document.addEventListener('visibilitychange', () => logo(document.visibilityState === 'visible' ? 100 : 0));
  /* ---------- entrada ---------- */
  const tela = html => { const t = $('#tela'); t.innerHTML = `<section class="entrada">${html}<p class="erro" role="alert"></p></section>`; return t; };
  const erro = m => { const e = $('.entrada .erro'); if (e) e.textContent = m; };
  const espera = (html, f) => new Promise(ok => { const t = tela(html), fm = $('form', t); fm.onsubmit = async e => { e.preventDefault(); const b = $('button[type=submit]', fm); b.disabled = true; erro(''); try { const r = await f(Object.fromEntries(new FormData(fm))); if (r !== undefined) ok(r); } catch (x) { erro(traduz(x)); } b.disabled = false; }; });
  const traduz = x => { const m = String(x?.message || x); if (/invalid login/i.test(m)) return 'E-mail ou senha incorretos.'; if (/fetch|network|timeout|abort/i.test(m)) return 'Não consegui falar com o servidor. Confira a internet, o endereço e se o projeto não está pausado no Supabase.'; if (/invalid.*(totp|code)/i.test(m)) return 'Código incorreto ou vencido. Digite o código atual.'; if (/find the function|PGRST202/i.test(m + x?.code)) return 'O banco ainda não foi preparado. Rode o arquivo banco.sql no SQL Editor do Supabase.'; if (/email not confirmed/i.test(m)) return 'Este usuário ainda não foi confirmado no Supabase.'; if (/invalid api key/i.test(m)) return 'A chave não pertence a este projeto.'; return m; };
  function validaCfg({ url, chave }) {
    url = String(url || '').trim().replace(/\/+$/, ''); chave = String(chave || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) throw Error('O endereço tem a forma https://xxxx.supabase.co.');
    let papel = ''; if (chave.startsWith('eyJ')) try { papel = JSON.parse(atob(chave.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch { }
    if (chave.startsWith('sb_secret_') || papel === 'service_role') throw Error('Esta é a chave secreta e não pode ficar no app. Use a publicável, sb_publishable_.');
    if (!chave.startsWith('sb_publishable_') && papel !== 'anon') throw Error('Use a chave publicável, que começa com sb_publishable_.');
    return { url, chave };
  }
  const cria = c => supabase.createClient(c.url, c.chave, { auth: { storageKey: 'fazenda.sessao', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  async function precisaCodigo() { const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); if (error) throw error; return data.nextLevel === 'aal2' && data.currentLevel !== 'aal2'; }
  async function confere(codigo, factorId) { if (!factorId) { const { data, error } = await sb.auth.mfa.listFactors(); if (error) throw error; factorId = data.totp[0]?.id; } const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: String(codigo).replace(/\s/g, '') }); if (error) throw error; }
  const pedeCodigo = () => espera(`<h2>Código do autenticador</h2><form><label>Código de 6 dígitos<input id="codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label><button class="pri" type="submit">Confirmar</button></form>`, async v => { await confere(v.codigo); return true; });
  async function entra(volta) {
    await espera(`<h2>Entrar</h2><p class="nota">Use o usuário que você criou no Supabase. Só o primeiro acesso em cada aparelho precisa de internet.</p><form><label>E-mail<input id="email" name="email" type="email" autocomplete="username" required></label><label>Senha<input id="senha" name="senha" type="password" autocomplete="current-password" required></label><button class="pri" type="submit">Entrar</button></form>${window.CONFIG?.url ? '' : '<button type="button" id="troca">Trocar o endereço do Supabase</button>'}`.replace('<button type="button" id="troca">', '<button type="button" data-troca>'), async v => {
      const { data, error } = await sb.auth.signInWithPassword({ email: v.email.trim(), password: v.senha }); if (error) throw error;
      const u = await meta('user'); if (u && u !== data.user.id) { await sb.auth.signOut({ scope: 'local' }); throw Error('Este aparelho guarda dados de outro usuário. Entre com ele e use Sair em Dados antes de trocar.'); }
      return true;
    });
    if (await precisaCodigo()) await pedeCodigo();
    const { data: { session } } = await sb.auth.getSession(); await poeMeta('user', session.user.id); if (volta) return;
    tela('<p class="vazio">Baixando os dados da fazenda…</p>'); await sincroniza();
    if (est.fase !== 'ok') { await espera(`<h2>Não consegui baixar os dados</h2><form><button class="pri" type="submit">Tentar de novo</button></form><p>${h(traduz({ message: est.detalhe || 'network' }))}</p>`, async () => { await sincroniza(); if (est.fase !== 'ok') throw Error(est.detalhe || 'network'); return true; }); }
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-troca]')) { localStorage.removeItem(CFG); location.reload(); } });
  async function abrir() {
    idb = await abreIdb(); navigator.storage?.persist?.().catch(() => { });
    let c = window.CONFIG?.url ? validaCfg(window.CONFIG) : ls.get(CFG);
    if (!c) { c = await espera(`<h2>Ligar ao seu Supabase</h2><p class="nota">Copie os dois dados em Connect, no painel do projeto. É só na primeira vez em cada aparelho.</p><form><label>Endereço do projeto<input id="url" name="url" inputmode="url" autocapitalize="off" placeholder="https://xxxx.supabase.co" required></label><label>Chave publicável<input id="chave" name="chave" autocapitalize="off" autocomplete="off" placeholder="sb_publishable_…" required></label><button class="pri" type="submit">Continuar</button></form>`, async v => validaCfg(v)); ls.set(CFG, c); }
    sb = cria(c); if (!await meta('user')) await entra();
    await carrega(); await conta(); logo(200); // com dados no aparelho, abre sem esperar a rede
    return [db, { async save({ filename, data }) { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = document.createElement('a'); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return { status: 'saved' }; } }];
  }
  /* ---------- situação e botões na tela Dados ---------- */
  const hora = t => t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca';
  function estado() {
    const n = est.pend, q = n ? `${n} ${n > 1 ? 'registros' : 'registro'} por enviar` : '';
    if (est.recusados) return { pend: true, t: `${est.recusados} recusado${est.recusados > 1 ? 's' : ''} pelo servidor` };
    if (est.fase === 'login') return { pend: true, t: ['Entre de novo para sincronizar', q].filter(Boolean).join(' · ') };
    if (est.fase === 'codigo') return { pend: true, t: 'Falta o código do autenticador' };
    if (est.fase === 'offline') return { pend: n > 0, t: n ? `Sem internet · ${q}` : 'Sem internet' };
    if (est.fase === 'servidor') return { pend: true, t: ['Servidor não respondeu', q].filter(Boolean).join(' · ') };
    if (n) return { pend: true, t: q }; return { pend: false, t: est.fase === 'ok' ? 'Tudo salvo' : 'Conferindo…' };
  }
  const painel = () => { const s = estado(), p = est.fase === 'login' || est.fase === 'codigo'; return `<section><div class="cab"><h2>Sincronização</h2><div class="acoes">${p ? '<button class="pri" data-a="banco" data-i="entrar">Entrar</button>' : '<button class="pri" data-a="banco" data-i="agora">Sincronizar agora</button>'}<button data-a="banco" data-i="fatores">Dois fatores</button><button data-a="banco" data-i="outros">Desconectar outros aparelhos</button><button class="per" data-a="banco" data-i="sair">Sair deste aparelho</button></div></div><p>${h(s.t)}. Última sincronização: ${h(hora(est.em))}.</p><p class="nota">O que está por enviar existe só neste aparelho. O envio acontece com o app aberto e com internet.</p></section><section><div class="cab"><h2>Versão do app</h2><div class="acoes"><button data-a="banco" data-i="versao">Procurar atualização</button></div></div><p>Instalada neste aparelho: ${h(window.VERSAO || 'sem data')}.</p><p class="nota">O app procura versão nova sozinho e se atualiza quando você não está usando. Os dados e o que falta enviar ficam guardados.</p></section>`; };
  async function acao(i, ui) {
    if (i === 'versao') return versao(ui);
    if (i === 'agora') { await sincroniza(); ui.aviso(estado().t + '.'); }
    if (i === 'entrar') { ui.pausa(); if (est.fase === 'codigo') await pedeCodigo(); else await entra(true); est.fase = 'parado'; ui.volta(); await sincroniza(); }
    if (i === 'outros') ui.confirma('Desconectar os outros aparelhos?', 'Eles param de sincronizar em até uma hora. Os dados já baixados neles continuam lá, porque o app funciona sem internet.', 'Desconectar', async () => { const { error } = await sb.auth.signOut({ scope: 'others' }); ui.aviso(error ? traduz(error) : 'Outros aparelhos desconectados.'); });
    if (i === 'sair') { await sincroniza(); const n = est.pend + est.recusados; ui.confirma('Sair e apagar os dados deste aparelho?', n ? `Atenção: ${n} registro(s) ainda não foram enviados e serão perdidos.` : 'Tudo já está no servidor. Para usar de novo aqui, será preciso entrar com internet.', n ? 'Sair e perder os não enviados' : 'Sair', async () => { await sb.auth.signOut({ scope: 'local' }).catch(() => { }); idb.close(); await new Promise(r => { const d = indexedDB.deleteDatabase('fazenda'); d.onsuccess = d.onerror = d.onblocked = r; }); for (const k of ['fazenda.sessao', 'fazenda.ultima', 'fazenda.fila.v1', 'fazenda.copia']) localStorage.removeItem(k); location.reload(); }); }
    if (i === 'fatores') {
      const { data, error } = await sb.auth.mfa.listFactors(); if (error) return ui.aviso(traduz(error)); if (data.totp.length) return ui.aviso('Os dois fatores já estão ativos.');
      for (const f of data.all || []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
      const r = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'App da Fazenda' }); if (r.error) return ui.aviso(traduz(r.error));
      const d = ui.dialogo('Ativar dois fatores', `<p>Leia o código com um aplicativo autenticador. Guarde também a chave em lugar seguro: sem ela, se perder o autenticador, só dá para recuperar pelo painel do Supabase.</p><img alt="Código QR" width="200" height="200" style="background:#fff;padding:8px" src="${h(r.data.totp.qr_code)}"><p><code>${h(r.data.totp.secret)}</code></p><label>Código de 6 dígitos<input id="mfac" inputmode="numeric" autocomplete="one-time-code"></label><p class="erro" role="alert"></p>`, '<button class="pri" id="mfaok">Ativar</button>');
      $('#mfaok', d).onclick = async () => { try { await confere($('#mfac', d).value, r.data.id); d.close(); ui.aviso('Dois fatores ativos. Os outros aparelhos vão pedir o código.', 6000); logo(100); } catch (x) { $('.erro', d).textContent = traduz(x); } };
    }
  }
  /* ---------- app instalado: abre sem internet e se atualiza sozinho ----------
     A versão nova baixa em segundo plano e entra quando ninguém está usando: sem janela aberta, sem toque há 4 s e sem gravação há 10 s. */
  let reg, tocou = 0, viu = 0; for (const t of ['pointerdown', 'keydown', 'input']) document.addEventListener(t, () => tocou = Date.now(), true);
  const livre = () => !document.querySelector('dialog') && !$('.entrada') && Date.now() - gravou > 10000 && (document.hidden || Date.now() - tocou > 4000);
  let recarrega = false; const entraNova = () => { if (recarrega) location.reload(); else reg?.waiting?.postMessage('troca'); };
  const temNova = () => navigator.serviceWorker.controller && (recarrega || reg?.waiting);
  const vigia = () => { if (!temNova()) return; if (!$('.nova')) { const b = document.createElement('button'); b.className = 'pri nova'; b.textContent = 'Atualizar'; b.onclick = entraNova; $('#topo').append(b); } if (livre()) entraNova(); };
  const procura = async () => { viu = Date.now(); await reg.update(); const w = reg.installing; if (w) await new Promise(r => w.addEventListener('statechange', () => w.state !== 'installing' && r())); return !!reg.waiting; };
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const tinha = !!navigator.serviceWorker.controller; let ja = tinha;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!ja) { ja = true; return; } recarrega = true; if (!document.querySelector('dialog')) location.reload(); else vigia(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
      reg = r; viu = Date.now(); setInterval(vigia, 2000);
      const olha = () => { if (!document.hidden && navigator.onLine && Date.now() - viu > 300000) procura().catch(() => { }); }; document.addEventListener('visibilitychange', () => { olha(); vigia(); }); setInterval(olha, 60000);
    }).catch(() => { });
  }
  const versao = async ui => { if (!reg) return ui.aviso('Este navegador não guarda o app no aparelho.'); if (!navigator.onLine) return ui.aviso('Sem internet. Tente de novo com sinal.'); ui.aviso('Procurando versão nova…'); try { if (await procura()) entraNova(); else ui.aviso('Você já está na versão mais recente.'); } catch { ui.aviso('Não consegui verificar agora. Tente de novo.'); } };
  return { meta, poeMeta, abrir, estado, painel, acao, sincroniza, liga(f, c) { aoMudar = f; avisoConf = c; } };
})();
window.Banco = Banco;
