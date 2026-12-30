/* Arquivo do Livro Caixa Digital do Produtor Rural, leiaute 1.3 (ADE Copes 1/2020). Só cálculo: recebe os dados e devolve o texto ou o que falta. */
(function (g, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else g.LCDPR = f(); })(globalThis, () => {
  const dig = x => String(x ?? '').replace(/\D/g, ''), idt = x => String(x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const tx = (x, n = 255) => String(x ?? '').replace(/[|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n), cent = v => String(Math.round(Math.abs(+v || 0) * 100)), dt = d => d.slice(8) + d.slice(5, 7) + d.slice(0, 4), pct = v => String(Math.round((+v || 0) * 100)).padStart(5, '0');
  function cpfOk(c) { c = dig(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += c[i] * (n + 1 - i); if ((s * 10 % 11) % 10 !== +c[n]) return false; } return true; }
  const pv = i => i < 8 ? i + 2 : i - 6;
  function cnpjOk(c) { c = idt(c); if (!/^[A-Z0-9]{12}\d{2}$/.test(c) || /^(.)\1+$/.test(c)) return false; for (const n of [12, 13]) { let s = 0; for (let i = 0; i < n; i++) s += (c.charCodeAt(n - 1 - i) - 48) * pv(i); const r = s % 11; if ((r < 2 ? 0 : 11 - r) !== +c[n]) return false; } return true; }
  const docOk = d => cpfOk(d) || cnpjOk(d);
  const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
  const EXPL = [['1', 'Imóvel próprio, exploração individual'], ['2', 'Condomínio'], ['3', 'Imóvel arrendado'], ['4', 'Parceria'], ['5', 'Comodato'], ['6', 'Outros']], CONTRA = [['1', 'Condômino'], ['2', 'Arrendador'], ['3', 'Parceiro'], ['4', 'Comodante'], ['5', 'Outro']];
  /* parte que cabe ao declarante */
  const parte = c => c.lcTotal === 'minha' ? 1 : (+c.participacao || 100) / 100;
  /* o que é obrigatório no leiaute e ainda não foi informado */
  function faltas(c, contas, linhas) {
    const f = [], pede = (ok, t, a = 'fisco', i = '') => ok || f.push({ t, a, i }), end = (p, n) => { pede(tx(c[p + 'End']), `Endereço ${n}`); pede(tx(c[p + 'Bairro']), `Bairro ${n}`); pede(UFS.includes(c[p + 'Uf']), `Estado ${n}`); pede(/^\d{7}$/.test(dig(c[p + 'Mun'])), `Código IBGE do município ${n}, com 7 dígitos`); pede(dig(c[p + 'Cep']).length === 8, `CEP ${n}, com 8 dígitos`); };
    pede(cpfOk(c.doc), idt(c.doc).length === 14 ? 'O LCDPR é da pessoa física: informe o CPF, não o CNPJ' : 'Seu CPF, com dígitos válidos'); pede(tx(c.lcNome), 'Seu nome completo'); pede(['1', '2'].includes(String(c.lcForma)), 'Forma de apuração do resultado');
    end('lc', 'da sua residência'); pede(tx(c.lcNum), 'Número da sua residência'); pede(/^\S+@\S+\.\S+$/.test(c.lcEmail || ''), 'Seu e-mail');
    pede(tx(c.nome), 'Nome da fazenda', 'config'); pede(dig(c.imCafir).length === 8, 'CAFIR do imóvel, com 8 dígitos'); pede(dig(c.caepf).length === 14, 'CAEPF, com 14 dígitos'); end('im', 'da fazenda'); pede(EXPL.some(e => e[0] === String(c.imExpl)), 'Tipo de exploração do imóvel');
    const p = +c.participacao || 100; pede(p > 0 && p <= 100, 'Participação entre 0 e 100%');
    if (p < 100 || (c.imExpl && String(c.imExpl) !== '1')) { pede(CONTRA.some(e => e[0] === String(c.ctTipo)), 'Tipo do outro participante'); pede(docOk(c.ctDoc), 'CPF ou CNPJ do outro participante'); pede(tx(c.ctNome), 'Nome do outro participante'); if (p < 100) pede(['total', 'minha'].includes(c.lcTotal), 'Se os valores do app são da fazenda toda ou só a sua parte'); }
    const bc = contas.filter(k => k.tipo !== 'dinheiro'); pede(bc.length, 'Pelo menos uma conta bancária', 'novo', 'contas');
    for (const k of bc) pede(/^\d{3}$/.test(dig(k.banco)) && /^\d{1,4}$/.test(dig(k.agencia)) && dig(k.numero), `Banco, agência e número da conta "${k.nome}"`, 'edita', 'contas:' + k.id);
    for (const l of linhas) { if (!l.contaId) f.push({ t: `Conta usada em "${l.desc}"`, a: 'reg', i: l.origem }); if (!docOk(l.partic)) f.push(l.proprio ? { t: 'Seu CPF, usado como participante em folha e impostos', a: 'fisco', i: '' } : l.pessoaId ? { t: `CPF ou CNPJ de ${l.pessoa}`, a: 'edita', i: 'pessoas:' + l.pessoaId } : { t: `Quem recebeu ou pagou "${l.desc}"`, a: 'edita', i: l.origem }); }
    const v = new Set(); return f.filter(x => !v.has(x.t) && v.add(x.t));
  }
  function meses(linhas, fator = 1) {
    const m = {}; for (const l of linhas) { const k = l.data.slice(0, 7), o = m[k] ??= { mes: k, receita: 0, despesa: 0 }; o.receita += Math.round(l.receita * fator * 100); o.despesa += Math.round(l.despesa * fator * 100); }
    let s = 0; return Object.values(m).sort((a, b) => a.mes < b.mes ? -1 : 1).map(o => { s += o.receita - o.despesa; return { mes: o.mes, receita: o.receita / 100, despesa: o.despesa / 100, saldo: s / 100 }; });
  }
  function monta({ cfg: c, contas, linhas, ano }) {
    const f = faltas(c, contas, linhas); if (f.length) return { faltas: f }; const L = [], reg = (...a) => L.push(a.join('|')), k = parte(c), p = +c.participacao || 100;
    const bc = contas.filter(x => x.tipo !== 'dinheiro'), cod = Object.fromEntries(contas.map(x => [x.id, '000'])); bc.forEach((x, i) => cod[x.id] = String(i + 1).padStart(3, '0')); cod.transito = '999';
    reg('0000', 'LCDPR', '0013', dig(c.doc), tx(c.lcNome), 0, 0, '', '0101' + ano, '3112' + ano); reg('0010', c.lcForma);
    reg('0030', tx(c.lcEnd, 150), tx(c.lcNum, 6), tx(c.lcCompl, 50), tx(c.lcBairro, 50), c.lcUf, dig(c.lcMun), dig(c.lcCep), dig(c.lcFone).slice(0, 15), tx(c.lcEmail, 115));
    reg('0040', '001', 'BR', 'BRL', dig(c.imCafir), dig(c.caepf), dig(c.ie).slice(0, 14), tx(c.nome, 50), tx(c.imEnd, 150), tx(c.imNum, 6), tx(c.imCompl, 50), tx(c.imBairro, 50), c.imUf, dig(c.imMun), dig(c.imCep), c.imExpl, pct(p));
    if (p < 100 || String(c.imExpl) !== '1') reg('0045', '001', c.ctTipo, idt(c.ctDoc), tx(c.ctNome, 50), pct(c.ctPerc === '' || c.ctPerc == null ? 100 - p : c.ctPerc));
    bc.forEach(x => reg('0050', cod[x.id], 'BR', dig(x.banco), tx(x.nomeBanco || x.nome, 30), dig(x.agencia).padStart(4, '0'), dig(x.numero).slice(0, 16)));
    let s = 0; for (const l of linhas) { const e = Math.round(l.receita * k * 100), d = Math.round(l.despesa * k * 100); s += e - d; reg('Q100', dt(l.data), '001', cod[l.contaId], tx(l.doc), l.tipoDoc, tx(l.desc), idt(l.partic), e ? 1 : 2, e, d, Math.abs(s), s < 0 ? 'N' : 'P'); }
    for (const m of meses(linhas, k)) reg('Q200', m.mes.slice(5) + m.mes.slice(0, 4), cent(m.receita), cent(m.despesa), cent(m.saldo), m.saldo < 0 ? 'N' : 'P');
    reg('9999', tx(c.coNome), idt(c.coDoc), tx(c.coCrc), tx(c.coEmail, 115), dig(c.coFone).slice(0, 15), L.length + 1);
    return { faltas: [], txt: L.join('\r\n') + '\r\n', linhas: L.length };
  }
  return { monta, faltas, meses, parte, cpfOk, cnpjOk, docOk, UFS, EXPL, CONTRA };
});
