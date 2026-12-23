/* Motor de cálculo do App da Fazenda. Sem tela e sem banco: recebe os registros (S) e devolve saldos, contas e custos.
   Nada calculado aqui é gravado, exceto a foto do custo no fechamento da lavoura. */
const Core = (() => {
  const CATS_INSUMO = ['Sementes', 'Fertilizantes', 'Defensivos', 'Biológicos', 'Combustível', 'Peças', 'Outros insumos'];
  const CATS_COE = ['Sementes', 'Fertilizantes', 'Defensivos', 'Biológicos', 'Outros insumos', 'Máquinas', 'Serviços', 'Mão de obra', 'Energia', 'Despesas gerais'];
  const CATS_LANC = ['Serviços', 'Mão de obra', 'Energia', 'Manutenção', 'Despesas gerais', 'Impostos e taxas', 'Arrendamento', 'Máquina ou benfeitoria', 'Venda de gado', 'Outros'];
  const r2 = x => { const s = x < 0 ? -1 : 1; return s * Math.round(Math.abs(x) * 100 + 1e-7) / 100; };
  const vivos = a => (a || []).filter(x => !x.cancelado);
  const soma = (a, f) => a.reduce((t, x) => t + (+f(x) || 0), 0);
  const dia = d => Math.floor(Date.parse(d + 'T00:00:00Z') / 864e5);
  const deDia = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const maisDias = (d, n) => deDia(dia(d) + n);
  const maisMeses = (d, n) => {
    const [y, m, dd] = d.split('-').map(Number), t = y * 12 + m - 1 + n, yy = Math.floor(t / 12), mm = t % 12;
    const ult = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
    return `${yy}-${String(mm + 1).padStart(2, '0')}-${String(Math.min(dd, ult)).padStart(2, '0')}`;
  };

  /* ---------- estoque: custo médio ponderado, na ordem das datas ---------- */
  function estoque(S) {
    const ev = [];
    for (const c of vivos(S.compras)) {
      const base = soma(c.itens, i => i.valor);
      c.itens.forEach((i, n) => i.itemId && ev.push({ d: c.data, o: 0, id: c.id + n, item: i.itemId, q: +i.qtd, v: +i.valor + (base ? (+c.frete || 0) * i.valor / base : 0), lote: i.lote, validade: i.validade, local: c.local, tipo: 'Compra', ref: c.id }));
    }
    for (const a of vivos(S.ajustes)) ev.push({ d: a.data, o: a.qtd >= 0 ? 0 : 1, id: a.id, item: a.itemId, q: +a.qtd, v: a.qtd > 0 && a.custo != null && a.custo !== '' ? a.qtd * a.custo : null, lote: a.lote, validade: a.validade, local: a.local, tipo: a.motivo || 'Ajuste', ref: a.id });
    for (const a of vivos(S.atividades)) (a.insumos || []).forEach((i, n) => i.itemId && ev.push({ d: a.data, o: 1, id: a.id + n, item: i.itemId, q: -i.qtd, tipo: a.tipo, ref: a.id, lav: a.lavouraId }));
    for (const a of vivos(S.abastecimentos)) if (a.itemId) ev.push({ d: a.data, o: 1, id: a.id, item: a.itemId, q: -a.litros, tipo: 'Abastecimento', ref: a.id });
    ev.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o || (a.id < b.id ? -1 : 1));
    const itens = {}, saida = {};
    for (const e of ev) {
      const t = itens[e.item] ??= { saldo: 0, medio: 0, movs: [], lotes: [], negativo: false };
      if (e.q >= 0) {
        const v = e.v == null ? e.q * t.medio : e.v;
        if (e.q > 0) t.medio = t.saldo > 0 ? (t.saldo * t.medio + v) / (t.saldo + e.q) : v / e.q;
        t.saldo += e.q; e.valor = v;
        t.lotes.push({ lote: e.lote || '', validade: e.validade || '', local: e.local || '', qtd: e.q });
      } else {
        e.valor = e.q * t.medio; t.saldo += e.q;
        (saida[e.ref] ??= []).push({ item: e.item, q: -e.q, valor: -e.valor });
      }
      if (Math.abs(t.saldo) < 1e-6) t.saldo = 0;
      e.saldo = t.saldo; t.movs.push(e);
    }
    for (const t of Object.values(itens)) {
      t.valor = Math.max(0, t.saldo) * t.medio; t.negativo = t.saldo < 0;
      let gasto = soma(t.lotes, l => l.qtd) - Math.max(0, t.saldo);
      t.lotes.sort((a, b) => (a.validade || '9') < (b.validade || '9') ? -1 : 1);
      for (const l of t.lotes) { const u = Math.min(l.qtd, gasto); l.qtd -= u; gasto -= u; }
      t.lotes = t.lotes.filter(l => l.qtd > 1e-6);
    }
    return { itens, saida };
  }

  /* ---------- contas ---------- */
  function valorEntrega(v, e) { const b = r2(e.sacas * v.preco); return r2(b - r2(b * (v.funrural || 0) / 100) - (+e.descontos || 0)); }
  function titulos(S) {
    const t = [], pg = {};
    for (const b of vivos(S.baixas)) (pg[b.ref] ??= []).push(b);
    const add = (tipo, col, o, p, desc, pessoaId, centro) => {
      const key = `${col}/${o.id}/${p.id}`, bs = pg[key] || [], pago = r2(soma(bs, b => b.valor));
      t.push({ key, tipo, col, id: o.id, desc, pessoaId, venc: p.venc, valor: r2(+p.valor), pago, aberto: r2(p.valor - pago), baixas: bs, data: o.data, centro, doc: o.numero || '' });
    };
    const n = (o, i) => o.parcelas.length > 1 ? ` (${i + 1}/${o.parcelas.length})` : '';
    for (const c of vivos(S.compras)) (c.parcelas || []).forEach((p, i) => add('pagar', 'compras', c, p, `Compra${c.numero ? ' NF ' + c.numero : ''}${n(c, i)}`, c.pessoaId, 'Insumos'));
    for (const l of vivos(S.lancamentos)) (l.parcelas || []).forEach((p, i) => add(l.tipo === 'receita' ? 'receber' : 'pagar', 'lancamentos', l, p, l.descricao + n(l, i), l.pessoaId, l.categoria));
    for (const m of vivos(S.manutencoes)) (m.parcelas || []).forEach((p, i) => add('pagar', 'manutencoes', m, p, m.descricao + n(m, i), m.pessoaId, 'Manutenção'));
    for (const v of vivos(S.vendas)) (v.entregas || []).forEach(e => add('receber', 'vendas', v, { id: e.id, venc: e.venc, valor: valorEntrega(v, e) }, `Entrega de ${e.sacas} sc`, v.pessoaId, 'Venda de grãos'));
    return t.sort((a, b) => a.venc < b.venc ? -1 : a.venc > b.venc ? 1 : 0);
  }
  const caixaBaixa = b => r2((+b.valor || 0) + (+b.juros || 0) + (+b.multa || 0) - (+b.desconto || 0));
  function saldos(S, T) {
    const tp = Object.fromEntries(T.map(t => [t.key, t.tipo])), s = {};
    for (const c of vivos(S.contas)) s[c.id] = +c.saldoInicial || 0;
    for (const b of vivos(S.baixas)) if (tp[b.ref]) s[b.contaId] = (s[b.contaId] || 0) + (tp[b.ref] === 'receber' ? 1 : -1) * caixaBaixa(b);
    for (const k in s) s[k] = r2(s[k]);
    return { porConta: s, total: r2(soma(Object.values(s), x => x)) };
  }
  function fluxo(S, T, hoje, meses = 12) {
    const m0 = hoje.slice(0, 7), out = [], tp = Object.fromEntries(T.map(t => [t.key, t.tipo]));
    let saldo = saldos(S, T).total;
    for (let i = 0; i < meses; i++) {
      const m = maisMeses(m0 + '-01', i).slice(0, 7);
      const ab = T.filter(t => t.aberto > 0 && (i ? t.venc.slice(0, 7) === m : t.venc.slice(0, 7) <= m));
      const ent = r2(soma(ab.filter(t => t.tipo === 'receber'), t => t.aberto)), sai = r2(soma(ab.filter(t => t.tipo === 'pagar'), t => t.aberto));
      saldo = r2(saldo + ent - sai); out.push({ mes: m, ent, sai, saldo });
    }
    const real = [];
    for (let i = meses - 1; i >= 0; i--) {
      const m = maisMeses(m0 + '-01', -i).slice(0, 7), bs = vivos(S.baixas).filter(b => b.data.slice(0, 7) === m && tp[b.ref]);
      real.push({ mes: m, ent: r2(soma(bs.filter(b => tp[b.ref] === 'receber'), caixaBaixa)), sai: r2(soma(bs.filter(b => tp[b.ref] === 'pagar'), caixaBaixa)) });
    }
    return { previsto: out, realizado: real };
  }

  /* ---------- máquinas ---------- */
  function leituras(S, m) {
    const l = [];
    if (m.horimetro != null && m.horimetro !== '') l.push({ d: m.horimetroData || m.dataCompra || '1900-01-01', h: +m.horimetro });
    for (const c of ['abastecimentos', 'manutencoes']) for (const a of vivos(S[c])) if (a.maquinaId === m.id && a.horimetro) l.push({ d: a.data, h: +a.horimetro });
    return l.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.h - b.h);
  }
  const depHora = m => m.vidaUtil > 0 ? Math.max(0, (m.valor || 0) - (m.residual || 0)) / m.vidaUtil : 0;
  function horaMaquina(S, E, m, de, ate) {
    const na = d => d >= de && d <= ate;
    const ab = vivos(S.abastecimentos).filter(a => a.maquinaId === m.id && na(a.data));
    const diesel = soma(ab, a => soma(E.saida[a.id] || [], x => x.valor)), litros = soma(ab, a => a.litros);
    const manut = soma(vivos(S.manutencoes).filter(x => x.maquinaId === m.id && na(x.data)), x => x.valor)
      + soma(vivos(S.lancamentos).filter(l => l.tipo !== 'receita' && l.centro === 'maquina' && l.maquinaId === m.id && na(l.data)), l => l.valor);
    const L = leituras(S, m), antes = L.filter(x => x.d < de).pop(), dentro = L.filter(x => na(x.d));
    const ini = antes || dentro[0], fim = dentro[dentro.length - 1];
    const hh = ini && fim ? Math.max(0, fim.h - ini.h) : 0, ha = soma(vivos(S.atividades).filter(a => a.maquinaId === m.id && na(a.data)), a => a.horas);
    const horas = Math.max(hh, ha), dep = depHora(m);
    const real = horas >= 20 && diesel + manut > 0, op = real ? (diesel + manut) / horas : +m.custoHora || (horas > 0 ? (diesel + manut) / horas : 0);
    return { horas, diesel, manut, litros, op, dep, total: op + dep, lh: horas ? litros / horas : 0, estimado: !real, horimetro: L.length ? Math.max(...L.map(x => x.h)) : null };
  }
  function manutencoesDevidas(S, hoje) {
    const out = [];
    for (const m of vivos(S.maquinas)) for (const p of m.planos || []) {
      const L = leituras(S, m), h = L.length ? Math.max(...L.map(x => x.h)) : 0;
      const ult = vivos(S.manutencoes).filter(x => x.maquinaId === m.id && x.plano === p.nome).sort((a, b) => a.data < b.data ? 1 : -1)[0];
      const h0 = ult ? +ult.horimetro || 0 : +m.horimetro || 0, d0 = ult ? ult.data : m.horimetroData || hoje;
      const fh = p.cadaHoras ? h0 + +p.cadaHoras - h : null, fd = p.cadaMeses ? dia(maisMeses(d0, +p.cadaMeses)) - dia(hoje) : null;
      if ((fh != null && fh <= p.cadaHoras * .1) || (fd != null && fd <= 15)) out.push({ m, p, fh, fd, vencida: (fh != null && fh < 0) || (fd != null && fd < 0) });
    }
    return out;
  }

  /* ---------- colheita ---------- */
  function liquido(c) {
    const up = +c.umidadePadrao || 14, u = +c.umidade || 0, f = u > up ? (100 - u) / (100 - up) : 1;
    return Math.max(0, c.bruto * f * (1 - (+c.impureza || 0) / 100));
  }
  function graos(S, lavId) {
    const kg = soma(vivos(S.cargas).filter(c => c.lavouraId === lavId), liquido), porLocal = {};
    for (const c of vivos(S.cargas)) if (c.lavouraId === lavId) porLocal[c.local || 'Sem local'] = (porLocal[c.local || 'Sem local'] || 0) + liquido(c) / 60;
    let ent = 0;
    for (const v of vivos(S.vendas)) if (v.lavouraId === lavId) for (const e of v.entregas || []) { ent += +e.sacas; const k = e.local || 'Sem local'; porLocal[k] = (porLocal[k] || 0) - e.sacas; }
    for (const q of vivos(S.quebras)) if (q.lavouraId === lavId) { ent += +q.sacas; const k = q.local || 'Sem local'; porLocal[k] = (porLocal[k] || 0) - q.sacas; }
    return { kg, sacas: kg / 60, saiu: ent, saldo: kg / 60 - ent, porLocal };
  }

  /* ---------- rateios dos custos compartilhados ---------- */
  function rateios(S, hoje, cfg = {}) {
    const out = {}, lavs = vivos(S.lavouras), sobra = [];
    const put = (id, cat, v, ref) => { if (v) (out[id] ??= []).push({ cat, valor: v, ref }); };
    const mes = d => { const a = d.slice(0, 7) + '-01'; return [a, maisDias(maisMeses(a, 1), -1)]; };
    const ocup = (l, a, b) => { if (!l.plantio) return 0; const i = Math.max(dia(l.plantio), dia(a)), f = Math.min(dia(l.fim || hoje), dia(b)); return Math.max(0, f - i + 1) * l.area; };
    const ativ = (a, b) => vivos(S.atividades).filter(x => x.data >= a && x.data <= b);
    const divide = (v, cat, pesos, ref) => { const t = soma(pesos, p => p[1]); if (!t) return false; pesos.forEach(([id, p]) => put(id, cat, v * p / t, ref)); return true; };
    const geral = (v, cat, a, b, ref) => {
      const pc = cfg.geralLavouras == null || cfg.geralLavouras === '' ? 100 : +cfg.geralLavouras;
      if (!divide(v * pc / 100, cat, lavs.map(l => [l.id, ocup(l, a, b)]), ref)) sobra.push({ valor: v, ref });
      else if (pc < 100) sobra.push({ valor: v * (100 - pc) / 100, ref });
    };
    for (const l of vivos(S.lancamentos)) {
      if (l.tipo === 'receita') continue;
      const v = +l.valor, [a, b] = mes(l.data), cat = CATS_COE.includes(l.categoria) ? l.categoria : 'Despesas gerais';
      if (l.centro === 'lavoura') put(l.lavouraId, cat, v, l.id);
      else if (l.centro === 'pivo') {
        const at = ativ(a, b), por = f => lavs.map(x => [x.id, soma(at.filter(q => q.lavouraId === x.id), f)]);
        divide(v, 'Energia', por(q => q.kwh), l.id) || divide(v, 'Energia', por(q => (q.mm || 0) * (q.area || 0)), l.id) || geral(v, 'Energia', a, b, l.id);
      } else if (l.centro === 'mao') {
        const cap = +cfg.horasMes || 220, at = ativ(a, b).filter(q => q.horas > 0), hs = soma(at, q => q.horas), usado = v * Math.min(1, hs / cap);
        divide(usado, 'Mão de obra', lavs.map(x => [x.id, soma(at.filter(q => q.lavouraId === x.id), q => q.horas)]), l.id);
        if (v - usado > .004) geral(v - usado, 'Mão de obra', a, b, l.id);
      } else if (l.centro === 'geral') geral(v, cat, a, b, l.id);
    }
    return { out, sobra };
  }

  /* ---------- custo da lavoura ---------- */
  function custo(S, E, R, lav, hoje, cfg = {}) {
    if (lav.fechamento) return { ...lav.fechamento, fechada: true };
    const c = {}, item = Object.fromEntries((S.itens || []).map(i => [i.id, i])), at = vivos(S.atividades).filter(a => a.lavouraId === lav.id);
    const add = (k, v) => c[k] = (c[k] || 0) + v;
    const datas = at.map(a => a.data).sort(), fechar = !!lav._fechando;
    const de = fechar && datas.length ? datas[0] : maisMeses(hoje, -12), ate = hoje, hm = {};
    let dep = 0;
    for (const a of at) {
      for (const x of E.saida[a.id] || []) { const k = item[x.item]?.categoria; add(CATS_COE.includes(k) ? k : 'Outros insumos', x.valor); }
      const m = a.maquinaId && a.horas > 0 && (S.maquinas || []).find(q => q.id === a.maquinaId);
      if (m) { const h = hm[m.id] ??= horaMaquina(S, E, m, de, ate); add('Máquinas', a.horas * h.op); dep += a.horas * h.dep; }
    }
    for (const x of R.out[lav.id] || []) add(x.cat, x.valor);
    const coe = soma(Object.values(c), v => v), cot = coe + dep;
    const meses = lav.plantio ? Math.max(0, (dia(lav.fim || hoje) - dia(lav.plantio)) / 30.4) : 0;
    const terra = (+lav.terraHa || 0) * lav.area, capital = coe / 2 * (+cfg.taxaCapital || 0) / 100 * meses / 12, ct = cot + terra + capital;
    const sacas = graos(S, lav.id).sacas, ha = +lav.area || 0;
    return { cats: c, coe, dep, cot, terra, capital, ct, sacas, area: ha, fechada: false };
  }
  function resultado(S, lav, k) {
    const vs = vivos(S.vendas).filter(v => v.lavouraId === lav.id), sv = soma(vs, v => v.sacas), rv = soma(vs, v => v.sacas * v.preco);
    const pm = sv ? rv / sv : null, pr = pm ?? (+lav.precoRef || null), sc = k.sacas, prod = k.area ? sc / k.area : 0, coeHa = k.area ? k.cot / k.area : 0;
    return {
      sacasHa: prod, custoHa: coeHa, custoSaca: sc > 0 ? k.cot / sc : null, precoMedio: pm, preco: pr, vendidas: sv,
      margemHa: pr != null && sc > 0 ? prod * pr - coeHa : null, equilibrio: pr ? coeHa / pr : null,
      esperado: !sc && lav.metaSacas ? k.area && k.cot / (lav.metaSacas * k.area) : null
    };
  }

  /* ---------- alertas agronômicos ---------- */
  function alertasAtividade(S, a) {
    const out = [], item = Object.fromEntries((S.itens || []).map(i => [i.id, i]));
    const ant = vivos(S.atividades).filter(x => x.id !== a.id && x.lavouraId === a.lavouraId && x.data <= a.data).sort((x, y) => x.data < y.data ? 1 : -1);
    const moa = i => String(item[i.itemId]?.moa || '').trim().toUpperCase();
    for (const i of a.insumos || []) {
      const it = item[i.itemId]; if (!it) continue;
      if (moa(i)) {
        const u = ant.find(x => (x.insumos || []).some(q => item[q.itemId]?.categoria === it.categoria && moa(q)));
        if (u && u.insumos.some(q => moa(q) === moa(i))) out.push(`${it.nome}: mesmo grupo de modo de ação (${it.moa}) da aplicação de ${u.data.split('-').reverse().join('/')}.`);
      }
    }
    return out;
  }
  function carencia(S, lavId, data) {
    const out = [];
    for (const a of vivos(S.atividades)) if (a.lavouraId === lavId && a.data <= data) for (const i of a.insumos || []) {
      const it = (S.itens || []).find(x => x.id === i.itemId);
      if (it?.carencia > 0 && maisDias(a.data, +it.carencia) > data) out.push(`${it.nome}: carência até ${maisDias(a.data, +it.carencia).split('-').reverse().join('/')}.`);
    }
    return out;
  }

  /* ---------- parcelas ---------- */
  function parcelar(total, n, venc1, novoId) {
    n = Math.max(1, Math.floor(n) || 1); const c = Math.round(total * 100), b = Math.floor(c / n);
    return Array.from({ length: n }, (_, i) => ({ id: novoId(), venc: maisMeses(venc1, i), valor: (b + (i < c - b * n ? 1 : 0)) / 100 }));
  }

  /* ---------- arquivos: XML da NF-e e OFX ---------- */
  function lerNFe(txt, Parser) {
    const d = new Parser().parseFromString(txt, 'text/xml'), g = (el, n) => el?.getElementsByTagNameNS('*', n)[0], tx = (el, n) => g(el, n)?.textContent?.trim() || '';
    const inf = g(d, 'infNFe'); if (!inf) throw Error('Este arquivo não é o XML de uma NF-e.');
    const em = g(inf, 'emit'), ide = g(inf, 'ide'), tot = g(inf, 'ICMSTot');
    const itens = [...inf.getElementsByTagNameNS('*', 'det')].map(x => {
      const p = g(x, 'prod'), ra = g(p, 'rastro');
      return { cod: tx(p, 'cProd'), nome: tx(p, 'xProd'), un: tx(p, 'uCom'), qtd: +tx(p, 'qCom'), valor: r2(+tx(p, 'vProd') - (+tx(p, 'vDesc') || 0)), lote: ra ? tx(ra, 'nLote') : '', validade: ra ? tx(ra, 'dVal') : '' };
    });
    const total = +tx(tot, 'vNF') || r2(soma(itens, i => i.valor));
    const dup = [...inf.getElementsByTagNameNS('*', 'dup')].map(x => ({ venc: tx(x, 'dVenc'), valor: +tx(x, 'vDup') })).filter(x => x.venc && x.valor);
    return { chave: (inf.getAttribute('Id') || '').replace(/\D/g, ''), numero: tx(ide, 'nNF'), data: (tx(ide, 'dhEmi') || tx(ide, 'dEmi')).slice(0, 10), emitente: { nome: tx(em, 'xNome'), doc: tx(em, 'CNPJ') || tx(em, 'CPF') }, itens, total, encargos: r2(total - soma(itens, i => i.valor)), dup };
  }
  /* "GLIFOSATO 480 GL 20 L" -> 20, quando a nota vem em embalagem e o estoque em L ou kg */
  function fatorEmbalagem(nome, unNota, unItem) {
    const u = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, ''), a = u(unNota), b = u(unItem), eq = { LT: 'L', LTS: 'L', LITRO: 'L', LITROS: 'L', KGS: 'KG', QUILO: 'KG', TON: 'T', TN: 'T' }, A = eq[a] || a, B = eq[b] || b;
    if (A === B) return 1; if (A === 'T' && B === 'KG') return 1000;
    const re = /(\d+(?:[.,]\d+)?)\s*(LTS?|L|KGS?|KG|ML|G)\b/gi; let m, f = null;
    while ((m = re.exec(nome))) { let q = +m[2 - 1].replace(',', '.'), x = m[2].toUpperCase(); x = eq[x] || x; if (x === 'ML') { q /= 1000; x = 'L'; } if (x === 'G') { q /= 1000; x = 'KG'; } if (x === B && q > 0) f = q; }
    return f || 1;
  }
  function lerOFX(t) {
    const g = (b, k) => (b.match(new RegExp(`<${k}>([^<\\r\\n]*)`, 'i')) || [])[1]?.trim() || '';
    const tx = t.split(/<STMTTRN>/i).slice(1).map(b => { b = b.split(/<\/STMTTRN>/i)[0]; const d = g(b, 'DTPOSTED'), v = g(b, 'TRNAMT'); return { fitid: g(b, 'FITID') || d + v, data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, valor: +(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v), memo: g(b, 'MEMO') || g(b, 'NAME') }; }).filter(x => /^\d{4}-\d\d-\d\d$/.test(x.data) && x.valor);
    if (!tx.length) throw Error('Nenhum lançamento encontrado neste arquivo OFX.');
    return tx;
  }
  function conciliar(S, T, contaId) {
    const bs = vivos(S.baixas).filter(b => b.contaId === contaId), tp = Object.fromEntries(T.map(t => [t.key, t])), vis = new Set(), usadas = new Set(bs.filter(b => b.fitid).map(b => b.id)), usT = new Set(), out = [];
    for (const x of vivos(S.extratos).filter(e => e.contaId === contaId)) for (const t of x.txs) {
      if (vis.has(t.fitid)) continue; vis.add(t.fitid);
      const ok = bs.find(b => b.fitid === t.fitid); if (ok) { out.push({ t, ok }); continue; }
      const tipo = t.valor > 0 ? 'receber' : 'pagar', v = Math.abs(t.valor), perto = (d, n) => Math.abs(dia(d) - dia(t.data)) <= n;
      const b = bs.find(b => !usadas.has(b.id) && tp[b.ref]?.tipo === tipo && Math.abs(caixaBaixa(b) - v) < .005 && perto(b.data, 3)); if (b) { usadas.add(b.id); out.push({ t, baixa: b }); continue; }
      const q = T.find(q => !usT.has(q.key) && q.tipo === tipo && Math.abs(q.aberto - v) < .005 && perto(q.venc, 10)); if (q) usT.add(q.key);
      out.push({ t, titulo: q });
    }
    return out.sort((a, b) => a.t.data < b.t.data ? 1 : -1);
  }
  /* livro-caixa: regime de caixa, pela data do pagamento */
  function livroCaixa(S, T, ano) {
    const tp = Object.fromEntries(T.map(t => [t.key, t])); let saldo = 0;
    return vivos(S.baixas).filter(b => b.data.startsWith(String(ano)) && tp[b.ref] && tp[b.ref].centro !== 'Pessoal').filter(b => { const o = tp[b.ref]; const l = o.col === 'lancamentos' && S.lancamentos.find(x => x.id === o.id); return !(l && l.centro === 'pessoal'); })
      .sort((a, b) => a.data < b.data ? -1 : 1).map(b => { const t = tp[b.ref], v = caixaBaixa(b), e = t.tipo === 'receber' ? v : 0, s = e ? 0 : v; saldo = r2(saldo + e - s); return { data: b.data, desc: t.desc, doc: t.doc, pessoaId: t.pessoaId, contaId: b.contaId, categoria: t.centro, receita: e, despesa: s, saldo }; });
  }
  const receitaBruta = (S, ano) => {
    const T = titulos(S); let v = 0;
    for (const b of vivos(S.baixas)) if (b.data.startsWith(String(ano))) {
      const t = T.find(q => q.key === b.ref); if (!t || t.tipo !== 'receber' || !t.valor) continue;
      if (t.col === 'vendas') { const o = S.vendas.find(x => x.id === t.id), e = o.entregas.find(x => t.key.endsWith('/' + x.id)); v += b.valor * (e.sacas * o.preco) / t.valor; }
      else { const o = S.lancamentos.find(x => x.id === t.id); if (o.centro !== 'pessoal') v += +b.valor; }
    }
    return r2(v);
  };
  return { CATS_INSUMO, CATS_COE, CATS_LANC, r2, vivos, soma, dia, maisDias, maisMeses, estoque, titulos, valorEntrega, caixaBaixa, saldos, fluxo, leituras, depHora, horaMaquina, manutencoesDevidas, liquido, graos, rateios, custo, resultado, alertasAtividade, carencia, parcelar, lerNFe, fatorEmbalagem, lerOFX, conciliar, livroCaixa, receitaBruta };
})();
if (typeof module !== 'undefined') module.exports = Core;
