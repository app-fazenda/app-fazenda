/* Motor de cálculo do App da Fazenda. Sem tela e sem banco: recebe os registros (S) e devolve saldos, contas e custos.
   Nada calculado aqui é gravado, exceto a foto do custo no fechamento da lavoura. */
const Core = (() => {
  /* seções, classes e categorias da planilha "Plan vs Realizado" */
  const SECOES = ['Preparo de solo', 'Plantio: semente e tratamento', 'Adubação de plantio', 'Adubação de cobertura', 'Defensivos', 'Colheita', 'Irrigação', 'Outros'];
  const CLASSES = ['Semente', 'Tratamento de semente', 'Fertilizante', 'Herbicida', 'Inseticida', 'Fungicida', 'Foliar/Nutrição', 'Adjuvante', 'Inoculante', 'Lona', 'Combustível', 'Outros insumos'];
  const CLASSES_LINHA = ['Operação de trator', ...CLASSES.filter(c => c !== 'Combustível'), 'Máquina terceirizada', 'Mão de obra', 'Pessoal fixo', 'Colheita', 'Irrigação', 'Idas à fazenda', 'Outros'];
  const DEFENSIVOS = ['Herbicida', 'Inseticida', 'Fungicida', 'Foliar/Nutrição', 'Adjuvante'];
  const CAT = { 'Semente': 'Sementes e tratamento', 'Tratamento de semente': 'Sementes e tratamento', 'Fertilizante': 'Fertilizantes', 'Herbicida': 'Herbicidas', 'Inseticida': 'Inseticidas', 'Fungicida': 'Fungicidas', 'Foliar/Nutrição': 'Foliares e nutrição', 'Adjuvante': 'Adjuvantes', 'Inoculante': 'Foliares e nutrição', 'Lona': 'Lonas', 'Máquina terceirizada': 'Aluguel de máquinas', 'Idas à fazenda': 'Idas à fazenda', 'Operação de trator': 'Operações de trator', 'Colheita': 'Colheita', 'Mão de obra': 'Mão de obra (diaristas)', 'Pessoal fixo': 'Pessoal fixo', 'Irrigação': 'Irrigação' };
  const CATS_COE = ['Operações de trator', 'Aluguel de máquinas', 'Sementes e tratamento', 'Fertilizantes', 'Herbicidas', 'Inseticidas', 'Fungicidas', 'Foliares e nutrição', 'Adjuvantes', 'Colheita', 'Mão de obra (diaristas)', 'Pessoal fixo', 'Irrigação', 'Lonas', 'Idas à fazenda', 'Outros'];
  const CATS_LANC = ['Colheita', 'Máquina terceirizada', 'Mão de obra', 'Pessoal fixo', 'Energia', 'Manutenção do pivô', 'Serviços', 'Frete', 'Manutenção', 'Despesas gerais', 'Impostos e taxas', 'Arrendamento', 'Máquina ou benfeitoria', 'Venda de gado', 'Lona', 'Idas à fazenda', 'Outros'];
  /* dois modelos de planilha: grãos em sacas (feijão 2026) e silagem em toneladas (milho 2022/23) */
  const SEC_SIL = ['Preparo de solo e plantio', 'Semente e tratamento', 'Adubação de plantio', 'Adubação de cobertura', 'Capina química e mecânica', 'Inseticidas', 'Fungicidas', 'Foliares e outros', 'Operacional', 'Irrigação', 'Outros'];
  const MODELOS = {
    graos: { nome: 'Grãos, em sacas', secoes: SECOES, un: 'sc', por: 'saca', kg: 60, rateio: true, tipos: { 'Preparo do solo': 0, 'Plantio': 1, 'Adubação': 3, 'Fertirrigação': 3, 'Pulverização': 4, 'Quimigação': 4, 'Capina': 4, 'Colheita': 5, 'Irrigação': 6 }, ops: ['Preparo do solo', 'Plantio', 'Adubação', 'Adubação', 'Pulverização', 'Colheita', 'Irrigação', 'Outra'], de: [0, 1, 2, 3, 4, 4, 4, 4, 5, 6, 7] },
    silagem: { nome: 'Silagem, em toneladas', secoes: SEC_SIL, un: 't', por: 'tonelada', kg: 1000, rateio: false, tipos: { 'Preparo do solo': 0, 'Plantio': 0, 'Adubação': 3, 'Fertirrigação': 3, 'Pulverização': 4, 'Quimigação': 4, 'Capina': 4, 'Colheita': 8, 'Irrigação': 9 }, ops: ['Preparo do solo', 'Plantio', 'Adubação', 'Adubação', 'Pulverização', 'Pulverização', 'Pulverização', 'Pulverização', 'Colheita', 'Irrigação', 'Outra'], de: [0, 0, 2, 3, 4, 8, 9, 10] }
  };
  const mod = lav => MODELOS[lav?.modelo] || MODELOS.graos;
  /* seção gravada em um modelo, lida no outro: nada some se a lavoura trocar de modelo */
  const secao = (lav, x) => { const m = mod(lav); if (m.secoes.includes(x)) return x; const i = (m === MODELOS.graos ? SEC_SIL : SECOES).indexOf(x); return m.secoes[i < 0 ? m.secoes.length - 1 : m.de[i]]; };
  /* categoria do gasto -> [classe, seção em grãos, seção em silagem] */
  const LANC = { 'Colheita': ['Colheita', 5, 8], 'Frete': ['Colheita', 5, 8], 'Máquina terceirizada': ['Máquina terceirizada', 5, 8], 'Mão de obra': ['Mão de obra', 7, 8], 'Pessoal fixo': ['Pessoal fixo', 7, 10], 'Energia': ['Irrigação', 6, 9], 'Manutenção do pivô': ['Irrigação', 6, 9], 'Lona': ['Lona', 7, 10], 'Idas à fazenda': ['Idas à fazenda', 7, 10] };
  const secLanc = (cat, lav) => mod(lav).secoes[(LANC[cat] || ['', 7, 10])[mod(lav) === MODELOS.graos ? 1 : 2]];
  const etapaDe = (tipo, lav) => { const m = mod(lav); return m.secoes[m.tipos[tipo] ?? m.secoes.length - 1]; };
  const classeItem = i => i?.classe || { 'Sementes': 'Semente', 'Fertilizantes': 'Fertilizante', 'Combustível': 'Combustível' }[i?.categoria] || 'Outros insumos';
  const secInsumo = (classe, etapa, lav) => {
    const m = mod(lav), x = m.secoes, e = x.indexOf(secao(lav, etapa)), sil = m !== MODELOS.graos;
    if (classe === 'Fertilizante') return x[e <= 2 ? (e === 0 && !sil ? 3 : 2) : 3];
    if (classe === 'Semente' || classe === 'Tratamento de semente') return x[1];
    if (classe === 'Lona') return x[x.length - 1];
    if (!sil) return DEFENSIVOS.includes(classe) ? x[4] : x[e];
    return { 'Herbicida': x[4], 'Inseticida': x[5], 'Fungicida': x[6], 'Foliar/Nutrição': x[7], 'Inoculante': x[7], 'Adjuvante': x[e >= 4 && e <= 7 ? e : 4] }[classe] || x[e];
  };
  /* hora do trator como na planilha: litros/h x preço do diesel + % de manutenção */
  const horaTrator = (l, p = '') => +l['trLh' + p] > 0 && +l['trDiesel' + p] > 0 ? l['trLh' + p] * l['trDiesel' + p] * (1 + (+l['trManut' + p] || 0) / 100) : null;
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
    for (const a of vivos(S.atividades)) (a.insumos || []).forEach((i, n) => i.itemId && +i.qtd > 0 && ev.push({ d: a.data, o: 1, id: a.id + n, n, item: i.itemId, q: -i.qtd, tipo: a.titulo || a.tipo, ref: a.id, lav: a.lavouraId }));
    for (const a of vivos(S.abastecimentos)) if (a.itemId) ev.push({ d: a.data, o: 1, id: a.id, item: a.itemId, q: -a.litros, tipo: 'Abastecimento', ref: a.id });
    ev.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o || (a.id < b.id ? -1 : 1));
    const itens = {}, saida = {}, pend = {};
    for (const e of ev) {
      const t = itens[e.item] ??= { saldo: 0, medio: 0, movs: [], lotes: [], negativo: false };
      const pe = pend[e.item] ??= [];
      if (e.q >= 0) {
        const v = e.v == null ? e.q * t.medio : e.v, un = e.q > 0 ? v / e.q : 0;
        let resta = e.q; // produto usado antes de a nota sair: a compra que cobre a falta dá o preço
        while (pe.length && resta > 1e-9) { const p = pe[0], x = Math.min(p.q, resta); p.reg.valor += x * (un - p.prov); if (e.v == null) p.reg.semPreco = true; else p.reg.semPreco = false; p.q -= x; resta -= x; if (p.q < 1e-9) pe.shift(); }
        if (e.q > 0) t.medio = t.saldo > 0 ? (t.saldo * t.medio + v) / (t.saldo + e.q) : un;
        if (e.q > 0 && e.v == null && !t.medio) t.semPreco = true; else if (e.v > 0) t.semPreco = false;
        t.saldo += e.q; e.valor = v;
        t.lotes.push({ lote: e.lote || '', validade: e.validade || '', local: e.local || '', qtd: e.q });
      } else {
        const q = -e.q, a = Math.min(q, Math.max(0, t.saldo)), falta = q - a, reg = { item: e.item, n: e.n, q, valor: q * t.medio, semPreco: !!t.semPreco || (falta > 1e-9 && !t.medio) };
        if (falta > 1e-9) pe.push({ reg, q: falta, prov: t.medio });
        t.saldo += e.q; e.reg = reg; (saida[e.ref] ??= []).push(reg);
      }
      if (Math.abs(t.saldo) < 1e-6) t.saldo = 0;
      e.saldo = t.saldo; t.movs.push(e);
    }
    for (const t of Object.values(itens)) {
      for (const m of t.movs) if (m.reg) m.valor = -m.reg.valor;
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
      const key = `${col}/${o.id}/${p.id}`, bs = pg[key] || [], pago = o.quitado ? r2(+p.valor) : r2(soma(bs, b => b.valor));
      t.push({ key, tipo, col, id: o.id, desc, pessoaId, venc: p.venc, valor: r2(+p.valor), pago, aberto: r2(p.valor - pago), baixas: bs, quitado: !!o.quitado, data: o.data, centro, doc: p.nf || o.numero || '' });
    };
    const n = (o, i) => o.parcelas[i].rot ? ` · ${o.parcelas[i].rot}` : o.parcelas.length > 1 ? ` (${i + 1}/${o.parcelas.length})` : '';
    for (const c of vivos(S.compras)) (c.parcelas || []).forEach((p, i) => add('pagar', 'compras', c, p, `Compra${c.numero ? ' NF ' + c.numero : ''}${n(c, i)}`, c.pessoaId, 'Insumos'));
    for (const l of vivos(S.lancamentos)) (l.parcelas || []).forEach((p, i) => add(l.tipo === 'receita' ? 'receber' : 'pagar', 'lancamentos', l, p, l.descricao + n(l, i), l.pessoaId, l.categoria));
    for (const m of vivos(S.manutencoes)) (m.parcelas || []).forEach((p, i) => add('pagar', 'manutencoes', m, p, m.descricao + n(m, i), m.pessoaId, 'Manutenção'));
    for (const v of vivos(S.vendas)) (v.entregas || []).forEach(e => add('receber', 'vendas', v, { id: e.id, nf: e.nf, venc: e.venc, valor: valorEntrega(v, e) }, `Entrega de ${e.sacas} ${mod((S.lavouras || []).find(l => l.id === v.lavouraId)).un}`, v.pessoaId, 'Venda de grãos'));
    return t.sort((a, b) => a.venc < b.venc ? -1 : a.venc > b.venc ? 1 : 0);
  }
  const caixaBaixa = b => r2((+b.valor || 0) + (+b.juros || 0) + (+b.multa || 0) - (+b.desconto || 0));
  function saldos(S, T) {
    const tp = Object.fromEntries(T.map(t => [t.key, t.tipo])), s = {};
    for (const c of vivos(S.contas)) s[c.id] = +c.saldoInicial || 0;
    for (const b of vivos(S.baixas)) if (tp[b.ref] && b.contaId !== 'transito') s[b.contaId] = (s[b.contaId] || 0) + (tp[b.ref] === 'receber' ? 1 : -1) * caixaBaixa(b);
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
      const m = maisMeses(m0 + '-01', -i).slice(0, 7), bs = vivos(S.baixas).filter(b => b.contaId !== 'transito' && b.data.slice(0, 7) === m && tp[b.ref]);
      real.push({ mes: m, ent: r2(soma(bs.filter(b => tp[b.ref] === 'receber'), caixaBaixa)), sai: r2(soma(bs.filter(b => tp[b.ref] === 'pagar'), caixaBaixa)) });
    }
    return { previsto: out, realizado: real };
  }

  /* ---------- máquinas ---------- */
  function leituras(S, m) {
    const l = [];
    if (m.horimetro != null && m.horimetro !== '') l.push({ d: m.horimetroData || m.dataCompra || '1900-01-01', h: +m.horimetro });
    for (const c of ['abastecimentos', 'manutencoes']) for (const a of vivos(S[c])) if (a.maquinaId === m.id && a.horimetro) l.push({ d: a.data, h: +a.horimetro });
    for (const a of vivos(S.atividades)) if (a.maquinaId === m.id) { if (a.hIni) l.push({ d: a.data, h: +a.hIni }); if (a.hFim) l.push({ d: a.dataFim || a.data, h: +a.hFim }); }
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
  function revisoes(S, hoje) {
    const out = [];
    for (const m of vivos(S.maquinas)) for (const p of m.planos || []) {
      const L = leituras(S, m), h = L.length ? Math.max(...L.map(x => x.h)) : 0;
      const ult = vivos(S.manutencoes).filter(x => x.maquinaId === m.id && x.plano === p.nome).sort((a, b) => a.data < b.data ? 1 : -1)[0];
      const h0 = ult ? +ult.horimetro || 0 : +m.horimetro || 0, d0 = ult ? ult.data : m.horimetroData || hoje;
      const data = p.cadaMeses ? maisMeses(d0, +p.cadaMeses) : '', fh = p.cadaHoras ? h0 + +p.cadaHoras - h : null, fd = data ? dia(data) - dia(hoje) : null;
      out.push({ m, p, fh, fd, data: ult || m.horimetroData ? data : '', perto: (fh != null && fh <= p.cadaHoras * .1) || (fd != null && fd <= 15), vencida: (fh != null && fh < 0) || (fd != null && fd < 0) });
    }
    return out;
  }
  const manutencoesDevidas = (S, hoje) => revisoes(S, hoje).filter(x => x.perto);

  /* ---------- acerto do funcionário ---------- */
  /* vale, empréstimo e INSS retido saem do que ele recebe, mas continuam sendo custo; falta reduz o custo */
  function acerto(f) {
    const n = k => +f[k] || 0, bruto = r2(n('salario') + n('extras') - n('faltas')), guia = r2(n('encargos') + n('inss'));
    return { bruto, guia, liquido: r2(bruto - n('vale') - n('emp') - n('inss')), custo: r2(bruto + n('encargos')) };
  }
  /* partes em % pela área; a última fecha em 100 */
  function partesArea(ls) {
    const t = soma(ls, l => l.area); let resto = 100;
    return t ? ls.map((l, i) => { const pct = i === ls.length - 1 ? r2(resto) : r2(l.area / t * 100); resto -= pct; return { lavouraId: l.id, pct }; }) : [];
  }

  /* ---------- o que ficou faltando em uma atividade ---------- */
  const COM_INSUMO = ['Plantio', 'Adubação', 'Fertirrigação', 'Pulverização', 'Quimigação'];
  function pendencias(S, E, a, nova) {
    const o = [], nm = id => (S.itens || []).find(i => i.id === id)?.nome || 'insumo', ins = a.insumos || [], pr = new Set();
    if (a.maquinaId && !(+a.horas > 0)) o.push('horas da máquina');
    if (COM_INSUMO.includes(a.tipo) && !ins.length) o.push('insumos aplicados');
    ins.forEach((i, n) => {
      if (!i.itemId) return; if (!(+i.qtd > 0)) return o.push('quantidade de ' + nm(i.itemId));
      const g = !nova && (E.saida[a.id] || []).find(q => q.n === n); if (nova ? !(E.itens[i.itemId]?.medio > 0) : g?.semPreco && !(g.valor > 0)) pr.add('preço de ' + nm(i.itemId));
    });
    return [...o, ...pr];
  }

  /* a mesma atividade em outra lavoura, com quantidades e horas na proporção da área */
  function copiaAtividade(S, a, para, area, data) {
    const k = +a.area > 0 ? area / a.area : 1, q4 = x => Math.round(x * 1e4) / 1e4, tal = (S.talhoes || []).find(t => t.id === para.talhaoId), seco = !!tal && !tal.irrigado;
    if (seco && a.tipo === 'Irrigação') throw Error('Esta área é de sequeiro: não dá para copiar uma irrigação.');
    const troca = seco && { 'Fertirrigação': 'Adubação', 'Quimigação': 'Pulverização' }[a.tipo], tipo = troca || a.tipo;
    return { lavouraId: para.id, tipo, etapa: troca ? etapaDe(tipo, para) : secao(para, a.etapa || etapaDe(tipo, para)), titulo: a.titulo || '', data, area, operador: a.operador || '', obs: a.obs || '', ...(troca ? {} : { maquinaId: a.maquinaId || '', horas: +a.horas > 0 ? r2(a.horas * k) : '', ...(seco ? {} : { mm: a.mm ?? '', kwh: +a.kwh > 0 ? r2(a.kwh * k) : '' }) }),
      insumos: (a.insumos || []).map(i => ({ itemId: i.itemId, classe: i.classe || '', qtd: +i.qtd > 0 ? q4(i.qtd * k) : '', dose: +i.qtd > 0 && +a.area > 0 ? q4(i.qtd / a.area) : i.dose ?? '' })) };
  }

  /* ---------- colheita ---------- */
  function liquido(c, lav) {
    if (lav?.modelo === 'silagem') return +c.bruto || 0; // pesa a massa verde como sai do campo
    const up = +c.umidadePadrao || 14, u = +c.umidade || 0, f = u > up ? (100 - u) / (100 - up) : 1;
    return Math.max(0, c.bruto * f * (1 - (+c.impureza || 0) / 100));
  }
  /* sem a perda medida, vale a orçada */
  const perdaDe = l => +(l?.perda === '' || l?.perda == null ? l?.perdaP : l.perda) || 0;
  /* "sacas" é a quantidade na unidade da lavoura: sacas de 60 kg, ou toneladas já descontada a perda ao curtir */
  function graos(S, lavId) {
    const lav = (S.lavouras || []).find(l => l.id === lavId), un = mod(lav).kg, fica = lav?.modelo === 'silagem' ? 1 - perdaDe(lav) / 100 : 1;
    const kg = soma(vivos(S.cargas).filter(c => c.lavouraId === lavId), c => liquido(c, lav)), porLocal = {};
    for (const c of vivos(S.cargas)) if (c.lavouraId === lavId) porLocal[c.local || 'Sem local'] = (porLocal[c.local || 'Sem local'] || 0) + liquido(c, lav) / un * fica;
    let ent = 0;
    for (const v of vivos(S.vendas)) if (v.lavouraId === lavId) for (const e of v.entregas || []) { ent += +e.sacas; const k = e.local || 'Sem local'; porLocal[k] = (porLocal[k] || 0) - e.sacas; }
    for (const q of vivos(S.quebras)) if (q.lavouraId === lavId) { ent += +q.sacas; const k = q.local || 'Sem local'; porLocal[k] = (porLocal[k] || 0) - q.sacas; }
    const sacas = kg / un * fica; return { kg, bruto: kg / un, sacas, saiu: ent, saldo: sacas - ent, porLocal };
  }

  /* ---------- rateios dos custos compartilhados ---------- */
  function rateios(S, hoje, cfg = {}) {
    const out = {}, lavs = vivos(S.lavouras), sobra = [];
    const put = (id, cat, v, ref) => { if (v) (out[id] ??= []).push({ cat, valor: v, ref }); };
    const mes = d => { const a = d.slice(0, 7) + '-01'; return [a, maisDias(maisMeses(a, 1), -1)]; };
    const ocup = (l, a, b) => { if (!l.plantio) return 0; const i = Math.max(dia(l.plantio), dia(a)), f = Math.min(dia(l.fim || hoje), dia(b)); return Math.max(0, f - i + 1) * l.area; };
    const ativ = (a, b) => vivos(S.atividades).filter(x => x.data >= a && x.data <= b);
    const divide = (v, cat, pesos, ref) => { const t = soma(pesos, p => p[1]); if (!t) return false; pesos.forEach(([id, p]) => put(id, cat, v * p / t, ref)); return true; };
    /* energia e irrigação nunca vão para lavoura de sequeiro */
    const irrigada = l => { const t = (S.talhoes || []).find(t => t.id === l.talhaoId); return t ? !!t.irrigado : true; }, irr = lavs.filter(irrigada);
    const geral = (v, cat, a, b, ref) => {
      const pc = cfg.geralLavouras == null || cfg.geralLavouras === '' ? 100 : +cfg.geralLavouras;
      if (!divide(v * pc / 100, cat, lavs.map(l => [l.id, ocup(l, a, b)]), ref)) sobra.push({ valor: v, ref });
      else if (pc < 100) sobra.push({ valor: v * (100 - pc) / 100, ref });
    };
    for (const l of vivos(S.lancamentos)) {
      if (l.tipo === 'receita') continue;
      const v = +l.valor, [a, b] = mes(l.data), cat = CATS_COE.includes(l.categoria) ? l.categoria : 'Despesas gerais';
      if (l.centro === 'lavoura') put(l.lavouraId, cat, v, l.id);
      else if (l.centro === 'divide') { for (const p of l.div || []) { const x = v * (+p.pct || 0) / 100; if (p.lavouraId && p.lavouraId !== '_pec') put(p.lavouraId, cat, x, l.id); else if (x) sobra.push({ valor: x, ref: l.id }); } }
      else if (l.centro === 'pivo') {
        const at = ativ(a, b), por = f => irr.map(x => [x.id, soma(at.filter(q => q.lavouraId === x.id), f)]);
        divide(v, 'Energia', por(q => q.kwh), l.id) || divide(v, 'Energia', por(q => (q.mm || 0) * (q.area || 0)), l.id) || divide(v, 'Energia', irr.map(x => [x.id, ocup(x, a, b)]), l.id) || sobra.push({ valor: v, ref: l.id });
      } else if (l.centro === 'mao') {
        const cap = +l.folha?.horas || +cfg.horasMes || 220, tds = ativ(a, b).filter(q => q.horas > 0), quem = l.folha ? norm((S.pessoas || []).find(p => p.id === l.pessoaId)?.nome).split(' ')[0] : '', dele = quem ? tds.filter(q => norm(q.operador).split(' ')[0] === quem) : [], at = dele.length ? dele : tds, hs = soma(at, q => q.horas), usado = v * Math.min(1, hs / cap);
        divide(usado, 'Mão de obra', lavs.map(x => [x.id, soma(at.filter(q => q.lavouraId === x.id), q => q.horas)]), l.id);
        if (v - usado > .004) geral(v - usado, 'Mão de obra', a, b, l.id);
      } else if (l.centro === 'geral') geral(v, cat, a, b, l.id);
    }
    return { out, sobra };
  }

  /* ---------- linhas realizadas: cada operação, insumo e gasto da lavoura ---------- */
  function linhas(S, E, R, lav, hoje) {
    const out = [], item = Object.fromEntries((S.itens || []).map(i => [i.id, i])), at = vivos(S.atividades).filter(a => a.lavouraId === lav.id), hm = {}, fixa = horaTrator(lav);
    const datas = at.map(a => a.data).sort(), de = lav._fechando && datas.length ? datas[0] : maisMeses(hoje, -12);
    for (const a of at) {
      const etapa = a.etapa ? secao(lav, a.etapa) : etapaDe(a.tipo, lav), ins = (a.insumos || []).map((x, n) => ({ x, n, classe: x.classe || classeItem(item[x.itemId]) }));
      const m = a.maquinaId && a.horas > 0 && (S.maquinas || []).find(q => q.id === a.maquinaId);
      if (m) { const h = hm[m.id] ??= horaMaquina(S, E, m, de, hoje); out.push({ secao: etapa, classe: 'Operação de trator', desc: 'Trator: ' + (a.titulo || a.tipo), un: 'h', qtd: +a.horas, valor: a.horas * (fixa ?? h.op), dep: a.horas * h.dep, orcId: a.orcId, data: a.data, ref: 'atividades:' + a.id, obs: a.obs || '', rateio: !mod(lav).rateio ? [] : [...new Set(ins.map(i => i.classe).filter(c => DEFENSIVOS.includes(c) && c !== 'Adjuvante'))] }); }
      for (const { x, n, classe } of ins) { const e = (E.saida[a.id] || []).find(q => q.n === n); out.push({ secao: secInsumo(classe, etapa, lav), classe, desc: item[x.itemId]?.nome || 'Insumo', un: item[x.itemId]?.unidade || '', qtd: +x.qtd, valor: e?.valor || 0, semPreco: !!e?.semPreco && !(e.valor > 0), itemId: x.itemId, orcId: x.orcId, data: a.data, ref: 'atividades:' + a.id, obs: m ? '' : a.obs || '' }); }
    }
    for (const x of R.out[lav.id] || []) {
      const l = S.lancamentos.find(q => q.id === x.ref); if (!l) continue;
      const dir = l.centro === 'lavoura', cat = l.centro === 'pivo' ? 'Energia' : l.centro === 'mao' ? 'Pessoal fixo' : dir || l.centro === 'divide' ? l.categoria : 'Outros', sec = dir && l.etapa ? secao(lav, l.etapa) : secLanc(cat, lav);
      out.push({ secao: sec, classe: cat === 'Serviços' && sec === SECOES[5] ? 'Colheita' : (LANC[cat] || ['Outros'])[0], desc: l.descricao, un: l.folha ? 'mês' : dir ? l.un || 'R$' : 'rateio', qtd: l.folha ? (l.valor ? x.valor / l.valor : 0) : dir ? +l.qtd || (l.un ? 0 : 1) : 1, valor: x.valor, folha: !!l.folha, orcId: dir ? l.orcId : null, data: l.data, ref: 'lancamentos:' + l.id, obs: l.obs || '' });
    }
    return out;
  }
  /* soma por categoria; o trator das pulverizações é dividido entre as classes aplicadas (adjuvante não recebe) */
  function porCategoria(ls) {
    const c = {}, trat = {}, add = (k, v) => c[k] = (c[k] || 0) + v;
    for (const l of ls) if (l.classe === 'Operação de trator' && l.secao === SECOES[4] && l.rateio?.length) for (const k of l.rateio) { add(CAT[k], l.valor / l.rateio.length); trat[k] = (trat[k] || 0) + l.valor / l.rateio.length; } else add(CAT[l.classe] || 'Outros', l.valor);
    return { cats: c, trat };
  }
  function orcado(S, lav) {
    const h = horaTrator(lav, 'P') ?? horaTrator(lav) ?? 0, ls = vivos(S.orcamentos).filter(o => o.lavouraId === lav.id).map(o => { const un = o.classe === 'Operação de trator' && (o.unit === '' || o.unit == null) ? h : +o.unit || 0; return { ...o, secao: CLASSES.includes(o.classe) && !mod(lav).secoes.includes(o.secao) ? secInsumo(o.classe, o.secao, lav) : secao(lav, o.secao), unit: un, qtd: +o.qtd || 0, valor: (+o.qtd || 0) * un }; }).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
    for (const l of ls) if (l.classe === 'Operação de trator') l.rateio = !mod(lav).rateio ? [] : [...new Set(ls.filter(q => q.op && q.op === l.op && DEFENSIVOS.includes(q.classe) && q.classe !== 'Adjuvante').map(q => q.classe))];
    return ls;
  }
  function custo(S, E, R, lav, hoje, cfg = {}) {
    if (lav.fechamento) return { ...lav.fechamento, fechada: true };
    const ls = linhas(S, E, R, lav, hoje), { cats } = porCategoria(ls), dep = soma(ls, l => l.dep);
    const coe = soma(ls, l => l.valor), cot = coe + dep;
    const meses = lav.plantio ? Math.max(0, (dia(lav.fim || hoje) - dia(lav.plantio)) / 30.4) : 0;
    const terra = (+lav.terraHa || 0) * lav.area, capital = coe / 2 * (+cfg.taxaCapital || 0) / 100 * meses / 12, ct = cot + terra + capital;
    const g = graos(S, lav.id); return { cats, coe, dep, cot, terra, capital, ct, sacas: g.sacas, bruto: g.bruto, area: +lav.area || 0, linhas: ls, fechada: false };
  }
  const metaLiq = lav => (+lav.metaSacas || 0) * (lav.modelo === 'silagem' ? 1 - (+lav.perdaP || 0) / 100 : 1);
  function resultado(S, lav, k) {
    const vs = vivos(S.vendas).filter(v => v.lavouraId === lav.id), sv = soma(vs, v => v.sacas), rv = soma(vs, v => v.sacas * v.preco * (1 - (+v.funrural || 0) / 100));
    const inf = +lav.precoReal > 0 ? lav.precoReal * (1 - (+lav.descVenda || 0) / 100) : null, pm = sv ? rv / sv : null, pr = pm ?? inf ?? (+lav.precoRef || null), sc = k.sacas, prod = k.area ? sc / k.area : 0, coeHa = k.area ? k.cot / k.area : 0;
    return {
      sacasHa: prod, custoHa: coeHa, custoSaca: sc > 0 ? k.cot / sc : null, precoMedio: pm ?? inf, preco: pr, vendidas: sv,
      margemHa: pr != null && sc > 0 ? prod * pr - coeHa : null, equilibrio: pr ? coeHa / pr : null,
      esperado: !sc && lav.metaSacas ? k.area && k.cot / (metaLiq(lav) * k.area) : null
    };
  }
  /* ---------- a planilha: orçado e realizado lado a lado ---------- */
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function planilha(S, lav, k) {
    const P = orcado(S, lav), L = k.linhas || [], aR = +lav.area || 0, aP = +lav.areaPlan || aR, por = new Map(P.map(p => [p.id, []])), soltas = [];
    for (const l of L) if (l.orcId && por.has(l.orcId)) por.get(l.orcId).push(l); else soltas.push(l);
    const livres = [];
    for (const l of soltas) { const fo = l.folha && P.find(p => p.classe === 'Pessoal fixo' && p.un === 'mês'); if (fo) { por.get(fo.id).push(l); continue; } const p = P.find(p => !por.get(p.id).length && p.secao === l.secao && p.un === l.un && (l.itemId ? p.itemId === l.itemId : l.classe !== 'Operação de trator' && norm(p.desc) === norm(l.desc))); p ? por.get(p.id).push(l) : livres.push(l); }
    const mk = (p, ls) => { const q = soma(ls, l => l.qtd), v = soma(ls, l => l.valor), b = p || ls[0]; return { id: p?.id, secao: b.secao, desc: b.desc, classe: b.classe, un: b.un, data: ls[0]?.data || b.data || '', op: p?.op, obs: p?.obs || '', ls, semPreco: ls.some(l => l.semPreco), naoOrcada: !p, rateioR: ls[0]?.rateio || [], rateioP: p?.rateio || [], ordem: p ? p.ordem || 0 : null, r: { qtd: q, dose: aR ? q / aR : 0, unit: q ? v / q : 0, ha: aR ? v / aR : 0, total: v }, p: p ? { qtd: p.qtd, dose: aP ? p.qtd / aP : 0, unit: p.unit, ha: aP ? p.valor / aP : 0, total: p.valor } : { qtd: 0, dose: 0, unit: 0, ha: 0, total: 0 } }; };
    const rows = [...P.map(p => mk(p, por.get(p.id))), ...livres.map(l => mk(null, [l]))];
    const secoes = mod(lav).secoes.map(nome => { const rs = rows.filter(r => r.secao === nome).sort((a, b) => a.ordem != null && b.ordem != null ? a.ordem - b.ordem : a.data < b.data ? -1 : a.data > b.data ? 1 : 0); return { nome, rows: rs, r: soma(rs, x => x.r.total), p: soma(rs, x => x.p.total) }; }).filter(s => s.rows.length);
    const cr = porCategoria(L), cp = porCategoria(P), tR = soma(secoes, s => s.r), tP = soma(secoes, s => s.p);
    const defs = DEFENSIVOS.map(c => { const pr = soma(L.filter(l => l.classe === c), l => l.valor), pp = soma(P.filter(l => l.classe === c), l => l.valor); return { classe: c, prodR: pr, tratR: cr.trat[c] || 0, prodP: pp, tratP: cp.trat[c] || 0 }; }).filter(d => d.prodR || d.prodP);
    const res = resultado(S, lav, k), meses = +lav.meses || (lav.plantio && lav.fim ? (dia(lav.fim) - dia(lav.plantio)) / 30.4 : 0);
    const sil = lav.modelo === 'silagem', sim = (custo, ha, sc, preco, bruto, perda, verde) => { const rec = sc * (preco || 0), lu = rec - custo; return { custo, receita: rec, lucro: lu, pct: custo ? lu / custo : 0, mes: meses ? lu / meses : 0, ha: ha ? custo / ha : 0, saca: sc ? custo / sc : 0, eq: preco && ha ? custo / ha / preco : 0, prod: ha ? sc / ha : 0, preco: preco || 0, sacas: sc, pctMes: custo && meses ? lu / meses / custo : 0, bruto, brutoHa: ha ? bruto / ha : 0, perda: (+perda || 0) / 100, verde: +verde || 0, recVerde: bruto * (+verde || 0) }; };
    return { modelo: sil ? 'silagem' : 'graos', un: mod(lav).un, por: mod(lav).por, metaCusto: +lav.metaCusto || 0, ordemCats: CATS_COE.filter(c => !['Aluguel de máquinas', 'Lonas', 'Idas à fazenda'].includes(c) || cr.cats[c] || cp.cats[c]), catDe: x => x.classe === 'Operação de trator' && x.secao === SECOES[4] && (x.rateioR.length || x.rateioP.length) ? null : CAT[x.classe] || 'Outros', secoes, rows, defs, catsR: cr.cats, catsP: cp.cats, tR, tP, aR, aP, meses, temOrc: P.length > 0, R: sim(tR, aR, k.sacas, res.precoMedio, k.bruto ?? k.sacas, perdaDe(lav), lav.precoVerde), P: sim(tP, aP, metaLiq(lav) * aP, +lav.precoRef || 0, (+lav.metaSacas || 0) * aP, lav.perdaP, lav.precoVerdeP) };
  }

  /* ---------- alertas agronômicos ---------- */
  function alertasAtividade(S, a) {
    const out = [], item = Object.fromEntries((S.itens || []).map(i => [i.id, i]));
    const ant = vivos(S.atividades).filter(x => x.id !== a.id && x.lavouraId === a.lavouraId && x.data <= a.data).sort((x, y) => x.data < y.data ? 1 : -1);
    const moa = i => String(item[i.itemId]?.moa || '').trim().toUpperCase();
    for (const i of a.insumos || []) {
      const it = item[i.itemId]; if (!it) continue;
      if (moa(i)) {
        const u = ant.find(x => (x.insumos || []).some(q => classeItem(item[q.itemId]) === classeItem(it) && moa(q)));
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
    return { chave: (inf.getAttribute('Id') || '').replace(/\D/g, ''), numero: tx(ide, 'nNF'), data: (tx(ide, 'dhEmi') || tx(ide, 'dEmi')).slice(0, 10), emitente: { nome: tx(em, 'xNome'), doc: tx(em, 'CNPJ') || tx(em, 'CPF') }, itens, total, encargos: r2(total - soma(itens, i => i.valor)), dup, dest: tx(g(inf, 'dest'), 'CNPJ') || tx(g(inf, 'dest'), 'CPF'), entrada: tx(ide, 'tpNF') === '0', devolucao: tx(ide, 'finNFe') === '4' };
  }
  /* XML de cancelamento: devolve a chave da nota cancelada */
  function lerCancelamento(txt, Parser) {
    const d = new Parser().parseFromString(txt, 'text/xml'), g = n => d.getElementsByTagNameNS('*', n)[0]?.textContent?.trim() || '', t = g('tpEvento');
    return t === '110111' || t === '110112' ? g('chNFe').replace(/\D/g, '') : '';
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
  /* regime de caixa. Venda entra pelo bruto e a retenção sai como despesa; quitado antes do app só entra com a data do pagamento */
  const PROPRIO = ['Pessoal fixo', 'Impostos e taxas'];
  function livroCaixa(S, T, ano) {
    const out = [], a = String(ano), cf = (S.config || []).find(c => c.id === 'main') || {}, ps = Object.fromEntries((S.pessoas || []).map(p => [p.id, p])), dono = String(cf.doc || '');
    for (const t of T) {
      const l = t.col === 'lancamentos' ? S.lancamentos.find(x => x.id === t.id) : null; if (t.centro === 'Pessoal' || l?.centro === 'pessoal') continue;
      const pg = t.quitado ? (() => { const o = (S[t.col] || []).find(x => x.id === t.id); return o?.quitadoEm ? [{ data: o.quitadoEm, valor: t.valor, contaId: o.quitadoConta, id: 'q' }] : []; })() : t.baixas;
      const proprio = !t.pessoaId && PROPRIO.includes(l?.categoria), pes = ps[t.pessoaId];
      const base = { ref: t.key, doc: t.doc, pessoaId: t.pessoaId, pessoa: pes?.nome || (proprio ? cf.lcNome || 'Próprio produtor' : ''), partic: proprio ? dono : pes?.doc || '', proprio, categoria: t.centro, origem: `${t.col}:${t.id}`, tipoDoc: l?.tipoDoc || (t.col === 'compras' ? '1' : l?.categoria === 'Energia' ? '2' : l?.categoria === 'Pessoal fixo' ? '5' : l?.categoria === 'Mão de obra' ? '3' : t.doc ? '1' : '6') };
      for (const b of pg) if (b.data.startsWith(a)) {
        const v = caixaBaixa(b), e = t.tipo === 'receber'; let bruto = v;
        if (e && t.col === 'vendas' && t.valor > 0) { const o = S.vendas.find(x => x.id === t.id), en = o.entregas.find(x => t.key.endsWith('/' + x.id)); bruto = r2(v + r2(b.valor / t.valor * (r2(en.sacas * o.preco) - t.valor))); }
        out.push({ ...base, data: b.data, desc: t.desc, contaId: b.contaId, receita: e ? bruto : 0, despesa: e ? 0 : v, o: e ? 0 : 1 });
        if (bruto - v > .004) out.push({ ...base, data: b.data, desc: `Retenções na venda (Funrural e descontos)${t.doc ? ' NF ' + t.doc : ''}`, contaId: 'transito', receita: 0, despesa: r2(bruto - v), o: 0 });
      }
    }
    let saldo = 0; return out.sort((x, y) => x.data < y.data ? -1 : x.data > y.data ? 1 : x.o - y.o).map(({ o, ...x }) => { saldo = r2(saldo + x.receita - x.despesa); return { ...x, saldo }; });
  }
  /* gastos marcados como quitados que ainda não têm a data do pagamento: ficam fora do livro */
  const semDataPg = (S, T, ano) => { const v = new Set(); return T.filter(t => { if (!t.quitado || t.centro === 'Pessoal' || v.has(t.col + t.id)) return false; const o = (S[t.col] || []).find(x => x.id === t.id); if (!o || o.quitadoEm || o.centro === 'pessoal' || !String(o.data).startsWith(String(ano))) return false; v.add(t.col + t.id); return true; }).map(t => ({ col: t.col, id: t.id, desc: t.desc, data: t.data, valor: r2(soma(T.filter(x => x.col === t.col && x.id === t.id), x => x.valor)) })); };
  const receitaBruta = (S, ano) => {
    const T = titulos(S); let v = 0;
    for (const b of vivos(S.baixas)) if (b.data.startsWith(String(ano))) {
      const t = T.find(q => q.key === b.ref); if (!t || t.tipo !== 'receber' || !t.valor) continue;
      if (t.col === 'vendas') { const o = S.vendas.find(x => x.id === t.id), e = o.entregas.find(x => t.key.endsWith('/' + x.id)); v += b.valor * (e.sacas * o.preco) / t.valor; }
      else { const o = S.lancamentos.find(x => x.id === t.id); if (o.centro !== 'pessoal') v += +b.valor; }
    }
    return r2(v);
  };
  return { norm, revisoes, acerto, partesArea, pendencias, copiaAtividade, semDataPg, perdaDe, SECOES, MODELOS, mod, secao, lerCancelamento, CLASSES, CLASSES_LINHA, DEFENSIVOS, CAT, LANC, secLanc, etapaDe, classeItem, secInsumo, horaTrator, linhas, porCategoria, orcado, planilha, CATS_COE, CATS_LANC, r2, vivos, soma, dia, maisDias, maisMeses, estoque, titulos, valorEntrega, caixaBaixa, saldos, fluxo, leituras, depHora, horaMaquina, manutencoesDevidas, liquido, graos, rateios, custo, resultado, alertasAtividade, carencia, parcelar, lerNFe, fatorEmbalagem, lerOFX, conciliar, livroCaixa, receitaBruta };
})();
if (typeof module !== 'undefined') module.exports = Core;
