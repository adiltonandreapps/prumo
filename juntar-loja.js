/*
 * juntar-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Junta o que mudou neste aparelho com o que mudou nos outros. Antes, o app regravava
 * a aba inteira, e o último aparelho a salvar apagava o que o outro tinha lançado.
 * Agora vai para a planilha só a linha que mudou:
 *   nova     -> entra no fim da aba (o Google garante que duas não caem no mesmo lugar)
 *   editada  -> só as colunas alteradas; o resto fica como está na planilha
 *   apagada  -> a linha fica em branco, para as outras não mudarem de lugar
 * A primeira coluna de cada aba é a chave (id, ou "chave" na _Config).
 */
(function (G) {
  'use strict';
  const v = x => (x === undefined || x === null ? '' : x);
  const vazia = l => !l || l.every(x => v(x) === '');
  const copiar = ls => (ls || []).map(l => (l || []).map(v));
  const celula = x => ({ userEnteredValue: v(x) === '' ? undefined : typeof x === 'number' ? { numberValue: x } : typeof x === 'boolean' ? { boolValue: x } : { stringValue: String(x) } });

  function indice(linhas) {
    const m = new Map();
    for (let i = 1; i < linhas.length; i++) if (!vazia(linhas[i]) && v(linhas[i][0]) !== '') m.set(String(linhas[i][0]), i);
    return m;
  }

  /* Diferença entre dois momentos deste aparelho: [{ id, antes, depois }], com as linhas como objetos. */
  function diferenca(base, local) {
    const cb = base[0] || [], cl = local[0] || [], ib = indice(base), il = indice(local), sai = [];
    const obj = (cab, l) => { const o = {}; cab.forEach((c, i) => { if (v(c) !== '') o[c] = v(l[i]); }); return o; };
    il.forEach((i, id) => {
      const d = obj(cl, local[i]);
      if (!ib.has(id)) return sai.push({ id, antes: null, depois: d });
      const a = obj(cb, base[ib.get(id)]);
      if (Object.keys(d).some(k => v(a[k]) !== d[k])) sai.push({ id, antes: a, depois: d });
    });
    ib.forEach((i, id) => { if (!il.has(id)) sai.push({ id, antes: obj(cb, base[i]), depois: null }); });
    return sai;
  }

  /* Aplica a diferença sobre o que está na planilha. Devolve as linhas prontas e o que precisa ser gravado. */
  function aplicar(remoto, cabLocal, mudancas) {
    const linhas = copiar(remoto), cab = linhas.length ? linhas[0] : (linhas[0] = []);
    const falta = (cabLocal || []).filter(c => v(c) !== '' && cab.indexOf(c) < 0), cabNovo = falta.length > 0;
    falta.forEach(c => cab.push(c));
    const idx = indice(linhas), trocar = [], novas = [];
    const col = {}; cab.forEach((c, i) => { col[c] = i; });
    const inteira = d => cab.map(c => v(d[c]));
    mudancas.forEach(m => {
      const i = idx.get(m.id);
      if (!m.depois) { if (i !== undefined) { linhas[i] = cab.map(() => ''); trocar.push(i); } return; }
      if (i === undefined) { novas.push(inteira(m.depois)); return; }        // nova, ou editada aqui e apagada em outro aparelho: fica
      const l = cab.map((c, j) => v(linhas[i][j]));
      let mudou = false;
      Object.keys(m.depois).forEach(c => { if (!m.antes || v(m.antes[c]) !== m.depois[c]) { if (l[col[c]] !== m.depois[c]) mudou = true; l[col[c]] = m.depois[c]; } });
      linhas[i] = l;
      if (mudou) trocar.push(i);
    });
    while (linhas.length > 1 && vazia(linhas[linhas.length - 1]) && trocar.indexOf(linhas.length - 1) < 0) linhas.pop();
    return { linhas: linhas.concat(novas), trocar, novas, cabNovo };
  }

  /* Pedidos para o Google: todos em uma chamada só, ou grava tudo ou não grava nada. */
  function pedidos(sheetId, r) {
    const p = [], linha = l => ({ values: l.map(celula) });
    if (r.cabNovo) p.push({ updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows: [linha(r.linhas[0])], fields: 'userEnteredValue' } });
    r.trocar.forEach(i => p.push({ updateCells: { start: { sheetId, rowIndex: i, columnIndex: 0 }, rows: [linha(r.linhas[i])], fields: 'userEnteredValue' } }));
    if (r.novas.length) p.push({ appendCells: { sheetId, rows: r.novas.map(linha), fields: 'userEnteredValue' } });
    return p;
  }

  const Juntar = { diferenca, aplicar, pedidos, copiar };
  if (typeof module !== 'undefined' && module.exports) module.exports = Juntar; else G.PrumoJuntar = Juntar;
})(typeof window !== 'undefined' ? window : globalThis);
