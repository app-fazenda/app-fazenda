/* Monta o Excel no mesmo desenho da planilha "Plan vs Realizado", com fórmulas vivas. */
(function (g, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else g.Planilha = f(); })(globalThis, () => {
  const COR = { titulo: 'FF7B2D1B', secao: 'FFF0DDD5', sub: 'FFF7F1EE', trator: 'FFDDEBF7', falta: 'FFFFF2B3' }, RS = '"R$" #,##0.00', Q = '#,##0.0000', PC = '0.0%';
  const fundo = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: c } });
  function monta(ExcelJS, { q, lav, nome, fazenda, hoje, classesDef }) {
    const wb = new ExcelJS.Workbook(), w = wb.addWorksheet('Plan vs Realizado', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
    wb.creator = 'App da Fazenda'; wb.calcProperties.fullCalcOnLoad = true;
    [46, 21, 12, 13, 13, 14, 14, 15, 15, 14, 14, 16, 16, 60].forEach((x, i) => w.getColumn(i + 1).width = x);
    const cab = (r, a) => { const l = w.getRow(r); a.forEach((x, i) => { if (x == null) return; const c = l.getCell(i + 1); c.value = x; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = fundo(COR.titulo); c.alignment = { wrapText: true, vertical: 'middle', horizontal: i ? 'center' : 'left' }; }); return l; };
    cab(1, ['Descrição / Especificação', 'Classe', 'Unidade', 'Realizado (por ha)', 'Planejado (por ha)', 'Dose TOTAL Realizado', 'Dose TOTAL Planejado', 'Valor unitário Realizado', 'Valor unitário Planejado', 'Custo/ha Realizado', 'Custo/ha Planejado', 'Custo TOTAL Realizado', 'Custo TOTAL Planejado', 'Justificativa/Observação']).height = 34;
    // as linhas de parâmetros vêm depois do total; calcula antes onde vão cair
    const nl = q.secoes.reduce((t, s) => t + s.rows.length + 2, 0), tot = 3 + nl, par = tot + 3, HR = `$B$${par}`, HP = `$B$${par + 1}`, hR = `$B$${par + 9}`, hP = `$B$${par + 8}`;
    const fx = (c, formula, result, fmt) => { const x = w.getCell(c); x.value = { formula, result: Number.isFinite(result) ? result : 0 }; if (fmt) x.numFmt = fmt; return x; };
    const val = (c, v, fmt) => { const x = w.getCell(c); x.value = v; if (fmt) x.numFmt = fmt; return x; };
    const pinta = (r, c, n = 14, bold = true) => { for (let i = 1; i <= n; i++) { const x = w.getRow(r).getCell(i); x.fill = fundo(c); if (bold) x.font = { bold: true }; } };
    const fixR = +lav.trLh > 0 && +lav.trDiesel > 0, fixP = +lav.trLhP > 0 && +lav.trDieselP > 0, onde = new Map(), subs = [];
    let r = 3;
    q.secoes.forEach((s, n) => {
      val(`A${r}`, s.nome); pinta(r, COR.secao); const ini = ++r;
      for (const x of s.rows) {
        const tr = x.classe === 'Operação de trator'; onde.set(x, r); val(`A${r}`, x.desc); val(`B${r}`, tr ? 'Operação trator' : x.classe); val(`C${r}`, x.un || '');
        fx(`D${r}`, `F${r}/${HR}`, x.r.dose, Q); fx(`E${r}`, `G${r}/${HP}`, x.p.dose, Q); val(`F${r}`, x.r.qtd, Q); val(`G${r}`, x.p.qtd, Q);
        tr && fixR && x.r.qtd ? fx(`H${r}`, hR, x.r.unit, RS) : val(`H${r}`, x.r.unit || (x.semPreco ? null : 0), RS); tr && fixP ? fx(`I${r}`, hP, x.p.unit, RS) : val(`I${r}`, x.p.unit || 0, RS);
        fx(`J${r}`, `D${r}*$H${r}`, x.r.ha, RS); fx(`K${r}`, `E${r}*$I${r}`, x.p.ha, RS); fx(`L${r}`, `F${r}*$H${r}`, x.r.total, RS); fx(`M${r}`, `G${r}*$I${r}`, x.p.total, RS);
        const o = [...new Set([x.obs, ...x.ls.map(l => l.obs)].filter(Boolean))], dt = [...new Set(x.ls.map(l => l.data).filter(Boolean))].map(d => d.split('-').reverse().join('/')); val(`N${r}`, [dt.length ? 'Lançado em ' + dt.join(', ') + '.' : '', x.naoOrcada ? 'Não estava no orçamento.' : '', ...o].filter(Boolean).join(' '));
        w.getCell(`N${r}`).alignment = { wrapText: true, vertical: 'top' }; if (tr) pinta(r, COR.trator, 13, false); if (x.semPreco) { w.getCell(`H${r}`).fill = fundo(COR.falta); } r++;
      }
      val(`A${r}`, `Sub Total ${n + 1}`); for (const [c, v] of [['J', s.r / q.aR], ['K', s.p / q.aP], ['L', s.r], ['M', s.p]]) fx(`${c}${r}`, `SUM(${c}${ini}:${c}${r - 1})`, v, RS); pinta(r, COR.sub); subs.push(r); r++;
    });
    val(`A${tot}`, 'Total Geral'); for (const [c, v] of [['J', q.tR / q.aR], ['K', q.tP / q.aP], ['L', q.tR], ['M', q.tP]]) fx(`${c}${tot}`, subs.map(x => c + x).join('+') || '0', v, RS); pinta(tot, COR.secao);
    /* parâmetros */
    const dP = +lav.trDieselP || 0, dR = +lav.trDiesel || 0, cP = +lav.trLhP || 0, cR = +lav.trLh || 0, mP = (+lav.trManutP || 0) / 100, mR = (+lav.trManut || 0) / 100;
    [['HA Realizado', q.aR], ['HA Planejado', q.aP], ['Custo Litro Diesel Plan', dP, RS], ['Custo Litro Diesel Realizado', dR, RS], [`Manutenção/h Plan (${mP * 100}% do combustível)`, [`$B$${par + 2}*$B$${par + 6}*${mP}`, dP * cP * mP], RS], [`Manutenção/h Realizado (${mR * 100}% do combustível)`, [`$B$${par + 3}*$B$${par + 7}*${mR}`, dR * cR * mR], RS], ['Consumo litros/hora Plan', cP], ['Consumo litros/hora Realizado', cR], ['Custo total/hora Plan', [`$B$${par + 6}*$B$${par + 2}+$B$${par + 4}`, dP * cP * (1 + mP)], RS], ['Custo total/hora Realizado', [`$B$${par + 7}*$B$${par + 3}+$B$${par + 5}`, dR * cR * (1 + mR)], RS]].forEach(([n, v, f], i) => { val(`A${par + i}`, n); Array.isArray(v) ? fx(`B${par + i}`, v[0], v[1], f) : val(`B${par + i}`, v, f); });
    /* simulação */
    const s = par + 13, P = q.P, X = q.R; val(`A${s - 1}`, 'Simulação receita e resultado').font = { bold: true, size: 13 };
    cab(s, [null, 'Realizado', 'Planejado', null, 'Resultado', 'Realizado', 'Planejado', 'Desvio', 'Desvio %']);
    const sil = q.modelo === 'silagem', NN = '#,##0.00', par2 = (y, n, a, b, f) => { val(`A${y}`, n); val(`B${y}`, a, f); val(`C${y}`, b, f); }, calc2 = (y, n, fa, a, b, f = NN) => { val(`A${y}`, n); fx(`B${y}`, fa('B', HR), a, f); fx(`C${y}`, fa('C', HP), b, f); };
    let vend, prc, mes; // linhas de onde saem a quantidade vendida, o preço e a duração
    if (sil) {
      par2(s + 1, 'Produção (toneladas/ha de massa verde)', X.brutoHa, P.brutoHa, Q); par2(s + 2, 'Preço ton venda verde', X.verde, P.verde, RS); par2(s + 3, 'Preço ton venda curtida, líquido', X.preco, P.preco, RS); par2(s + 4, 'Perda após curtir silagem', X.perda, P.perda, PC);
      calc2(s + 5, 'Produção total verde (t)', (c, h) => `${c}${s + 1}*${h}`, X.bruto, P.bruto); calc2(s + 6, 'Produção total curtida (t)', c => `${c}${s + 5}*(1-${c}${s + 4})`, X.sacas, P.sacas); calc2(s + 7, 'Produção (toneladas/ha curtida)', c => `${c}${s + 1}*(1-${c}${s + 4})`, X.prod, P.prod);
      calc2(s + 8, 'Receita se vendida verde', c => `${c}${s + 5}*${c}${s + 2}`, X.recVerde, P.recVerde, RS); par2(s + 9, 'Duração do ciclo (meses)', q.meses, q.meses, '0.0'); vend = s + 6; prc = s + 3; mes = s + 9;
    } else {
      par2(s + 1, 'Produção (sc 60 kg/ha)', X.prod, P.prod, Q); par2(s + 2, 'Preço líquido da saca (R$)', X.preco, P.preco, RS); calc2(s + 3, 'Produção total (sc)', (c, h) => `${c}${s + 1}*${h}`, X.sacas, P.sacas); par2(s + 4, 'Duração do ciclo (meses)', q.meses, q.meses, '0.0'); vend = s + 3; prc = s + 2; mes = s + 4;
    }
    if (q.metaCusto) { val(`A${s + 10}`, 'Meta de custo por ha'); val(`B${s + 10}`, q.metaCusto, RS); }
    const lt = c => c === 'F' ? 'B' : 'C', div = (a, b) => `IF(${b}=0,0,${a}/${b})`, li = [['Custo Total', c => `${c === 'F' ? 'L' : 'M'}${tot}`, 'custo'], ['Receita Total', c => `${lt(c)}${vend}*${lt(c)}${prc}`, 'receita'], ['Lucro', c => `${c}${s + 2}-${c}${s + 1}`, 'lucro'], ['Lucro %', c => div(`${c}${s + 3}`, `${c}${s + 1}`), 'pct', PC], ['Lucro / mês', c => div(`${c}${s + 3}`, `${lt(c)}${mes}`), 'mes'], ['Lucro % / mês', c => div(`${c}${s + 5}`, `${c}${s + 1}`), 'pctMes', PC], ['Custo por ha', c => `${c}${s + 1}/${c === 'F' ? HR : HP}`, 'ha'], [`Custo por ${q.por}`, c => div(`${c}${s + 1}`, `${lt(c)}${vend}`), 'saca'], [`Ponto de equilíbrio (${q.un}/ha)`, c => div(`${c}${s + 7}`, `${lt(c)}${prc}`), 'eq', NN]];
    li.forEach(([n, f, k, fmt = RS], i) => { const y = s + 1 + i; val(`E${y}`, n); fx(`F${y}`, f('F'), X[k], fmt); fx(`G${y}`, f('G'), P[k], fmt); fx(`H${y}`, `F${y}-G${y}`, X[k] - P[k], fmt); if (k !== 'pct' && k !== 'pctMes') fx(`I${y}`, `IF(G${y}=0,0,F${y}/G${y}-1)`, P[k] ? X[k] / P[k] - 1 : 0, PC); });
    /* defensivos por classe */
    const d = s + 13, rat = (cl, col, lado) => { const a = [...onde].flatMap(([x, y]) => { if (x.classe !== 'Operação de trator' || x.secao !== 'Defensivos') return []; const ls = lado === 'R' ? x.ls.map(l => [l.rateio || [], l.valor]) : [[x.rateioP, x.p.total]], t = ls.reduce((n, l) => n + l[1], 0), v = ls.reduce((n, [c, z]) => n + (c.includes(cl) ? z / c.length : 0), 0); if (!v) return []; const n = t / v; return [Math.abs(n - Math.round(n)) < 1e-9 ? `${col}${y}/${Math.round(n)}` : `${col}${y}*${v / t}`]; }); return a.join('+') || '0'; };
    val(`A${d}`, `Totais por classe de defensivo ${sil ? '(só produtos)' : '(produtos + rateio do trator)'}`).font = { bold: true, size: 13 }; cab(d + 1, ['Classe', 'Produtos Realizado', 'Rateio trator Realizado', 'Total Realizado', '%', 'Produtos Planejado', 'Rateio trator Planejado', 'Total Planejado', '%']);
    const fd = d + 2 + classesDef.length, sD = k => q.defs.reduce((t, x) => t + x[k], 0), DR = sD('prodR') + sD('tratR'), DP = sD('prodP') + sD('tratP');
    classesDef.forEach((c, i) => { const y = d + 2 + i, x = q.defs.find(z => z.classe === c) || { prodR: 0, tratR: 0, prodP: 0, tratP: 0 }, a = x.prodR + x.tratR, b = x.prodP + x.tratP; val(`A${y}`, c); fx(`B${y}`, `SUMIF($B$3:$B$${tot - 1},A${y},$L$3:$L$${tot - 1})`, x.prodR, RS); fx(`C${y}`, rat(c, 'L', 'R'), x.tratR, RS); fx(`D${y}`, `B${y}+C${y}`, a, RS); fx(`E${y}`, div(`D${y}`, `$D$${fd}`), DR ? a / DR : 0, PC); fx(`F${y}`, `SUMIF($B$3:$B$${tot - 1},A${y},$M$3:$M$${tot - 1})`, x.prodP, RS); fx(`G${y}`, rat(c, 'M', 'P'), x.tratP, RS); fx(`H${y}`, `F${y}+G${y}`, b, RS); fx(`I${y}`, div(`H${y}`, `$H$${fd}`), DP ? b / DP : 0, PC); });
    val(`A${fd}`, 'TOTAL DEFENSIVOS'); for (const [c, v] of [['B', sD('prodR')], ['C', sD('tratR')], ['D', DR], ['F', sD('prodP')], ['G', sD('tratP')], ['H', DP]]) fx(`${c}${fd}`, `SUM(${c}${d + 2}:${c}${fd - 1})`, v, RS); pinta(fd, COR.sub, 9);
    /* categorias */
    const k0 = fd + 3, cats = q.ordemCats, fk = k0 + 2 + cats.length, daCat = c => [...onde].filter(([x]) => q.catDe(x) === c).map(x => x[1]), DEF = { 'Herbicidas': 0, 'Inseticidas': 1, 'Fungicidas': 2, 'Foliares e nutrição': 3, 'Adjuvantes': 4 };
    val(`A${k0}`, 'Custos por categoria').font = { bold: true, size: 13 }; cab(k0 + 1, ['Categoria', 'Realizado R$', '%', 'Planejado R$', '%']);
    cats.forEach((c, i) => { const y = k0 + 2 + i, ln = daCat(c), f = col => DEF[c] != null ? `${col === 'L' ? 'D' : 'H'}${d + 2 + DEF[c]}` : ln.map(z => col + z).join('+') || '0', a = q.catsR[c] || 0, b = q.catsP[c] || 0; val(`A${y}`, c); fx(`B${y}`, f('L'), a, RS); fx(`C${y}`, div(`B${y}`, `$B$${fk}`), q.tR ? a / q.tR : 0, PC); fx(`D${y}`, f('M'), b, RS); fx(`E${y}`, div(`D${y}`, `$D$${fk}`), q.tP ? b / q.tP : 0, PC); });
    val(`A${fk}`, 'TOTAL'); fx(`B${fk}`, `SUM(B${k0 + 2}:B${fk - 1})`, q.tR, RS); fx(`D${fk}`, `SUM(D${k0 + 2}:D${fk - 1})`, q.tP, RS); pinta(fk, COR.sub, 5);
    val(`A${fk + 1}`, 'Conferência (categorias - Total Geral)'); fx(`B${fk + 1}`, `ROUND(B${fk}-L${tot},2)`, 0, RS); fx(`D${fk + 1}`, `ROUND(D${fk}-M${tot},2)`, 0, RS);
    val(`A${fk + 3}`, `${nome}. ${fazenda || ''} Gerado pelo App da Fazenda em ${hoje.split('-').reverse().join('/')}. Amarelo: produto usado sem preço. Azul: operação de trator${sil ? '' : ', dividida por igual entre as classes aplicadas (adjuvante não recebe)'}.`);
    return wb;
  }
  return { monta };
});
