/*
 * extrato-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * "Baixar extrato" na aba Extrato: filtros (período, tipo, situação, conta,
 * categoria, busca) e arquivo em PDF, Excel (.xlsx) ou CSV.
 * As bibliotecas de PDF e Excel só carregam quando a pessoa baixa um arquivo.
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P || !P.views || !P.views.lancamentos) return;

  // ---------------- Botão na aba Extrato ----------------
  const renderOriginal = P.views.lancamentos.render;
  P.views.lancamentos.render = async function (el) {
    const r = await renderOriginal.apply(this, arguments);
    const cab = el.querySelector('.cab-pagina');
    if (cab && !cab.querySelector('[data-baixar]')) {
      const b = document.createElement('button');
      b.className = 'btn btn-suave'; b.dataset.baixar = '1';
      b.innerHTML = '<i class="bi bi-download"></i><span class="rot"> Baixar</span>'; b.title = 'Baixar extrato'; b.setAttribute('aria-label', 'Baixar extrato');
      b.onclick = () => abrir(el);
      let grupo = cab.querySelector('.cab-acoes');
      if (!grupo) { grupo = document.createElement('div'); grupo.className = 'cab-acoes d-flex gap-2 align-items-center'; Array.from(cab.children).slice(1).forEach(x => grupo.appendChild(x)); cab.appendChild(grupo); }
      grupo.prepend(b);
    }
    return r;
  };

  // ---------------- Datas ----------------
  const dois = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate());
  const br = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
  function periodo(tipo, mes, de, ate) {
    const [a, m] = (mes || iso(new Date()).slice(0, 7)).split('-').map(Number);
    const ini = (y, mm) => new Date(y, mm - 1, 1), fim = (y, mm) => new Date(y, mm, 0);
    if (tipo === 'anterior') return [iso(ini(a, m - 1)), iso(fim(a, m - 1))];
    if (tipo === 'tres') return [iso(ini(a, m - 2)), iso(fim(a, m))];
    if (tipo === 'ano') return [a + '-01-01', a + '-12-31'];
    if (tipo === 'livre') return [de || iso(ini(a, m)), ate || iso(fim(a, m))];
    return [iso(ini(a, m)), iso(fim(a, m))];
  }

  // ---------------- Dados ----------------
  const FORMAS = { pix: 'Pix', debito: 'Débito', credito: 'Crédito', dinheiro: 'Dinheiro', boleto: 'Boleto', transferencia: 'Transferência', outro: 'Outro' };
  const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function montar(f) {
    const cats = {}, contas = {};
    Categorias.repo().todos().forEach(c => { cats[c.id] = c.nome; });
    Contas.repo().todos().forEach(c => { contas[c.id] = c.nome; });
    const termo = semAcento(f.termo || '').trim(); let resumoFiltrosF = '';
    const linhas = [];
    const tiposConta = {};
    Contas.repo().todos().forEach(c => { tiposConta[c.id] = c.tipo; });
    const cartao = id => tiposConta[id] === 'credito';
    const formaOk = l => !f.forma || (f.forma === 'credito' ? (cartao(l.contaId) || l.formaPagamento === 'credito') : (l.formaPagamento === f.forma && !cartao(l.contaId)));
    Lancamentos.repo().todos().forEach(l => {
      if (f.fatura) { if (l.contaId !== f.fatura.contaId || l.faturaMes !== f.fatura.mes || l.tipo !== 'despesa') return; }
      const dt = (l.status === 'pago' && l.pagoEm && !cartao(l.contaId) && /^\d{4}-\d{2}-\d{2}/.test(String(l.pagoEm))) ? String(l.pagoEm).slice(0, 10) : l.data;
      if (!f.fatura && (!dt || dt < f.de || dt > f.ate)) return;
      if (f.tipo !== 'tudo' && f.tipo !== l.tipo) return;
      if (f.situacao !== 'todos' && f.situacao !== l.status) return;
      if (f.conta && l.contaId !== f.conta) return;
      if (f.categoria && l.categoriaId !== f.categoria) return;
      if (!formaOk(l)) return;
      if (termo && !semAcento(l.descricao + ' ' + (l.obs || '') + ' ' + (cats[l.categoriaId] || '')).includes(termo)) return;
      const v = Number(l.valor) || 0;
      linhas.push({
        data: f.fatura ? l.data : dt, tipo: l.tipo,
        descricao: (l.descricao || cats[l.categoriaId] || '') + (Number(l.totalParcelas) > 1 && l.recorrencia !== 'mensal' ? ' (' + l.parcela + '/' + l.totalParcelas + ')' : ''),
        categoria: cats[l.categoriaId] || '', conta: contas[l.contaId] || '', forma: FORMAS[l.formaPagamento] || '',
        fixo: l.recorrencia === 'mensal',
        situacao: l.status === 'pago' ? (l.tipo === 'receita' ? 'Recebido' : 'Pago') : (l.tipo === 'receita' ? 'A receber' : 'A pagar'),
        valor: l.tipo === 'receita' ? v : -v, conta_: true, obs: l.obs || ''
      });
    });
    if (!f.fatura && f.transf && f.tipo === 'tudo' && !f.categoria && (!f.forma || f.forma === 'transferencia' || f.forma === 'credito')) {
      Transferencias.repo().todos().forEach(t => {
        if (!t.data || t.data < f.de || t.data > f.ate) return;
        if (f.situacao !== 'todos' && f.situacao !== t.status) return;
        if (f.conta && t.origemId !== f.conta && t.destinoId !== f.conta) return;
        if (f.forma === 'credito' && !(t.tipo === 'fatura' || cartao(t.origemId) || cartao(t.destinoId))) return;
        const desc = t.descricao || (t.tipo === 'fatura' ? 'Pagamento de fatura' : 'Transferência');
        if (termo && !semAcento(desc).includes(termo)) return;
        const v = Number(t.valor) || 0;
        linhas.push({
          data: t.data, tipo: 'transferencia', descricao: desc, categoria: t.tipo === 'fatura' ? 'Fatura do cartão' : 'Transferência',
          conta: (contas[t.origemId] || '?') + ' > ' + (contas[t.destinoId] || '?'), forma: '',
          situacao: t.status === 'pago' ? 'Feita' : 'Agendada',
          valor: f.conta ? (t.origemId === f.conta ? -v : v) : v, conta_: !!f.conta, obs: ''
        });
      });
    }
    linhas.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
    const somam = linhas.filter(l => l.conta_);
    const entradas = somam.filter(l => l.valor > 0).reduce((s, l) => s + l.valor, 0);
    const saidas = somam.filter(l => l.valor < 0).reduce((s, l) => s - l.valor, 0);
    const porCat = {};
    linhas.filter(l => l.tipo === 'despesa').forEach(l => { porCat[l.categoria || 'Sem categoria'] = (porCat[l.categoria || 'Sem categoria'] || 0) - l.valor; });
    const resumoFiltros = [
      f.tipo !== 'tudo' ? (f.tipo === 'despesa' ? 'Só despesas' : 'Só receitas') : '',
      f.situacao !== 'todos' ? (f.situacao === 'pago' ? 'Só pagos/recebidos' : 'Só pendentes') : '',
      f.conta ? 'Conta: ' + (contas[f.conta] || '') : '',
      f.forma ? 'Forma: ' + (FORMAS[f.forma] || (f.forma === 'credito' ? 'Cartão de crédito' : f.forma)) : '',
      f.categoria ? 'Categoria: ' + (cats[f.categoria] || '') : '',
      f.termo ? 'Busca: "' + f.termo + '"' : ''
    ].filter(Boolean).join(' · ') || 'Todos os lançamentos';
    if (f.fatura) {
      resumoFiltrosF = 'Fatura do cartão ' + (contas[f.fatura.contaId] || '') + ' · compras de ' + br(f.de) + ' a ' + br(f.ate) + ' · vence ' + br(f.fatura.vence);
    }
    let nome = '';
    try { nome = (Ajustes.obter() || {}).nome || ''; } catch (e) { }
    const c2 = v => Math.round(v * 100) / 100;
    Object.keys(porCat).forEach(k => { porCat[k] = c2(porCat[k]); });
    const categorias = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
    return { linhas, entradas: c2(entradas), saidas: c2(saidas), resultado: c2(entradas - saidas), categorias, resumoFiltros: f.fatura ? resumoFiltrosF : resumoFiltros, nome, f,
      titulo: f.fatura ? 'Fatura' : 'Extrato' };
  }

  // ---------------- Tela de filtros ----------------
  function abrir(view) {
    const contas = P.todasContas();
    const cats = Categorias.repo().todos().filter(c => String(c.ativo) !== 'false');
    const contaAtual = (view.querySelector('#lConta') || {}).value || '';
    const buscaAtual = (view.querySelector('#lBusca') || {}).value || '';
    const tela = (G.PrumoFiltros && G.PrumoFiltros.extra) || {};
    const [d0, a0] = periodo('mes', P.estado.mes);
    const podeCompartilhar = !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }));
    UI.folha({
      titulo: '<i class="bi bi-download"></i> Baixar extrato',
      corpo: `
        <label class="lbl">Período</label>
        <select id="xPer" class="form-select mb-2">
          <option value="mes">Mês exibido (${UI.nomeMes(P.estado.mes)})</option>
          <option value="anterior">Mês anterior</option>
          <option value="tres">Últimos 3 meses</option>
          <option value="ano">Ano inteiro</option>
          <option value="livre">Escolher datas</option>
        </select>
        <div class="row g-2 mb-2" id="xDatas" hidden>
          <div class="col-6"><label class="lbl">De</label><input type="date" id="xDe" class="form-control" value="${d0}"></div>
          <div class="col-6"><label class="lbl">Até</label><input type="date" id="xAte" class="form-control" value="${a0}"></div>
        </div>
        <label class="lbl">Tipo</label>
        <div class="seg mb-2" id="xTipo"><button data-v="tudo">Tudo</button><button data-v="despesa">Despesas</button><button data-v="receita">Receitas</button></div>
        <label class="lbl">Situação</label>
        <div class="seg mb-2" id="xSit"><button data-v="todos">Todos</button><button data-v="pago">Pagos</button><button data-v="pendente">Pendentes</button></div>
        <div class="row g-2">
          <div class="col-12 col-sm-6"><label class="lbl">Conta</label>
            <select id="xConta" class="form-select"><option value="">Todas as contas</option>
              ${contas.map(c => `<option value="${c.id}" ${c.id === contaAtual ? 'selected' : ''}>${UI.esc(c.nome)}</option>`).join('')}</select></div>
          <div class="col-12 col-sm-6"><label class="lbl">Categoria</label>
            <select id="xCat" class="form-select"><option value="">Todas as categorias</option>
              ${cats.map(c => `<option value="${c.id}" ${tela.categoria === c.id ? 'selected' : ''}>${UI.esc(c.nome)}${c.tipo === 'receita' ? ' (receita)' : ''}</option>`).join('')}</select></div>
          <div class="col-12"><label class="lbl">Forma de pagamento</label>
            <select id="xForma" class="form-select"><option value="">Todas as formas</option>
              ${[['credito', 'Cartão de crédito'], ['pix', 'Pix'], ['debito', 'Débito'], ['dinheiro', 'Dinheiro'], ['boleto', 'Boleto'], ['transferencia', 'Transferência']]
                .map(([v, t]) => `<option value="${v}" ${tela.forma === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        </div>
        <label class="lbl">Buscar na descrição</label>
        <input id="xBusca" class="form-control mb-2" maxlength="60" placeholder="Ex.: mercado" value="${UI.esc(buscaAtual)}">
        <div class="form-switch d-flex align-items-center gap-2 mb-3 ps-0"><input class="form-check-input m-0 flex-shrink-0" type="checkbox" role="switch" id="xTransf" checked>
          <label class="form-check-label" for="xTransf" style="font-size:14px">Incluir transferências e pagamentos de fatura</label></div>
        <label class="lbl">Formato</label>
        <div class="seg mb-2" id="xFmt"><button data-v="pdf"><i class="bi bi-filetype-pdf"></i> PDF</button><button data-v="xlsx"><i class="bi bi-file-earmark-excel"></i> Excel</button><button data-v="csv"><i class="bi bi-filetype-csv"></i> CSV</button></div>
        <div id="xPrevia" class="text-muted text-center" style="font-size:13px;min-height:20px"></div>`,
      rodape: `<div class="d-flex gap-2 w-100">
          ${podeCompartilhar ? '<button class="btn btn-suave btn-lg flex-fill" id="xShare"><i class="bi bi-share"></i> Compartilhar</button>' : ''}
          <button class="btn btn-prumo btn-lg flex-fill" id="xOk"><i class="bi bi-download"></i> Baixar</button></div>`,
      aoAbrir: box => {
        const $ = s => box.querySelector(s);
        const tipo = UI.seg($('#xTipo'), 'tudo', previa), sit = UI.seg($('#xSit'), 'todos', previa), fmt = UI.seg($('#xFmt'), 'pdf');
        const filtros = () => {
          const [de, ate] = periodo($('#xPer').value, P.estado.mes, $('#xDe').value, $('#xAte').value);
          return { de: de <= ate ? de : ate, ate: de <= ate ? ate : de, tipo: tipo.get(), situacao: sit.get(), conta: $('#xConta').value, categoria: $('#xCat').value, forma: $('#xForma').value, termo: $('#xBusca').value.trim(), transf: $('#xTransf').checked };
        };
        function previa() {
          try {
            const d = montar(filtros());
            $('#xPrevia').innerHTML = d.linhas.length
              ? `${d.linhas.length} ${d.linhas.length === 1 ? 'item' : 'itens'} · entradas <b class="text-success">${UI.moeda(d.entradas)}</b> · saídas <b class="text-danger">${UI.moeda(d.saidas)}</b>`
              : 'Nenhum lançamento com esses filtros.';
          } catch (e) { $('#xPrevia').textContent = ''; }
        }
        $('#xPer').onchange = () => { $('#xDatas').hidden = $('#xPer').value !== 'livre'; previa(); };
        ['#xDe', '#xAte', '#xConta', '#xCat', '#xForma', '#xTransf'].forEach(s => $(s).addEventListener('change', previa));
        $('#xBusca').addEventListener('input', previa);
        previa();
        const gerar = async (compartilhar, btn) => {
          const d = montar(filtros());
          if (!d.linhas.length) return UI.toast('Nenhum lançamento com esses filtros.', 'erro');
          UI.carregando(btn, true);
          try {
            const formato = fmt.get();
            const arq = formato === 'pdf' ? await gerarPdf(d) : formato === 'xlsx' ? await gerarXlsx(d) : gerarCsv(d);
            await entregar(arq, compartilhar);
            UI.fecharFolha();
          } catch (e) {
            if (e && e.name !== 'AbortError') UI.toast(e.message || 'Não foi possível gerar o arquivo.', 'erro');
          } finally { UI.carregando(btn, false); }
        };
        $('#xOk').onclick = e => gerar(false, e.currentTarget);
        if ($('#xShare')) $('#xShare').onclick = e => gerar(true, e.currentTarget);
      }
    });
  }

  // ---------------- Arquivos ----------------
  function carregar(src, pronto) {
    if (pronto()) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = src;
      s.onload = ok; s.onerror = () => falha(new Error('Sem internet para gerar o arquivo. Tente de novo.'));
      document.head.appendChild(s);
    });
  }
  const nomeArq = (d, ext) => d.f.fatura ? 'prumo-fatura_' + (d.f.fatura.nomeArq || '') + '_' + d.f.fatura.mes + '.' + ext : 'prumo-extrato_' + d.f.de + '_a_' + d.f.ate + '.' + ext;
  const moeda = v => (v < 0 ? '- ' : '') + 'R$ ' + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const agora = () => { const n = new Date(); return br(iso(n)) + ' às ' + dois(n.getHours()) + ':' + dois(n.getMinutes()); };
  const autor = () => (G.PRUMO_INFO || {}).autor || {};

  async function gerarPdf(d) {
    await carregar('vendor/jspdf.umd.min.js', () => G.jspdf);
    await carregar('vendor/jspdf.plugin.autotable.min.js', () => G.jspdf && G.jspdf.jsPDF.API.autoTable);
    const doc = new G.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 14, ESC = [11, 16, 14], LIMA = [200, 240, 49], VERDE = [22, 130, 80], VERM = [200, 50, 50], CINZA = [110, 116, 108];
    // Cabeçalho
    doc.setFillColor(...ESC); doc.rect(0, 0, W, 30, 'F');
    doc.setFillColor(...LIMA); doc.rect(0, 30, W, 1.2, 'F');
    doc.setDrawColor(...LIMA); doc.setLineWidth(0.8); doc.line(M + 3, 8, M + 3, 15);
    doc.setFillColor(...LIMA); doc.triangle(M + 3, 14.5, M + 6.5, 18.5, M - 0.5, 18.5, 'F'); doc.triangle(M + 3, 22.5, M + 6.5, 18.5, M - 0.5, 18.5, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text('Prumo', M + 10, 17);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(200, 205, 195); doc.text('Suas finanças no rumo certo', M + 10, 22.5);
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(d.titulo || 'Extrato', W - M, 15, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(br(d.f.de) + ' a ' + br(d.f.ate), W - M, 21.5, { align: 'right' });
    // Identificação
    let y = 40;
    doc.setTextColor(...ESC); doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
    doc.text(d.nome ? 'Titular: ' + d.nome : 'Extrato de lançamentos', M, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...CINZA);
    doc.text((d.f.fatura ? '' : 'Filtros: ') + d.resumoFiltros, M, y + 5.5, { maxWidth: W - 2 * M });
    doc.text('Gerado em ' + agora(), W - M, y, { align: 'right' });
    // Resumo
    y += 12;
    const caixas = d.f.fatura
      ? [['Total da fatura', d.saidas, VERM], ['Pago', d.f.fatura.pago || 0, VERDE], ['Falta pagar', Math.max(0, d.saidas - (d.f.fatura.pago || 0)), (d.saidas - (d.f.fatura.pago || 0)) > 0.005 ? VERM : VERDE]]
      : [['Entradas', d.entradas, VERDE], ['Saídas', d.saidas, VERM], ['Resultado do período', d.resultado, d.resultado >= 0 ? VERDE : VERM]];
    const cw = (W - 2 * M - 8) / 3;
    caixas.forEach(([t, v, cor], i) => {
      const x = M + i * (cw + 4);
      doc.setFillColor(246, 247, 241); doc.setDrawColor(226, 229, 218); doc.setLineWidth(0.2); doc.roundedRect(x, y, cw, 17, 2, 2, 'FD');
      doc.setFillColor(...cor); doc.rect(x, y + 2, 1.2, 13, 'F');
      doc.setFontSize(8); doc.setTextColor(...CINZA); doc.text(t, x + 5, y + 6.5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...cor);
      doc.text(i === 2 && !d.f.fatura ? moeda(v) : 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2 }), x + 5, y + 13);
      doc.setFont('helvetica', 'normal');
    });
    y += 23;
    // Tabela
    doc.autoTable({
      startY: y, margin: { left: M, right: M, bottom: 16 },
      head: [['Data', 'Descrição', 'Categoria', 'Conta / forma', 'Situação', 'Valor']],
      body: d.linhas.map(l => [br(l.data), l.descricao + (l.obs ? '\n' + l.obs : ''), l.categoria, [l.conta, l.forma].filter((x, i, a) => x && a.indexOf(x) === i).join(' · '), l.situacao,
        l.conta_ ? moeda(l.valor) : 'R$ ' + Math.abs(l.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })]),
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.8, textColor: [30, 34, 30], lineColor: [230, 232, 224], lineWidth: 0.1, overflow: 'linebreak' },
      headStyles: { fillColor: ESC, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 249, 245] },
      columnStyles: { 0: { cellWidth: 18 }, 2: { cellWidth: 28 }, 3: { cellWidth: 34 }, 4: { cellWidth: 19 }, 5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' } },
      didParseCell: c => {
        if (c.section !== 'body') return;
        const l = d.linhas[c.row.index];
        if (c.column.index === 5) c.cell.styles.textColor = !l.conta_ ? CINZA : l.valor < 0 ? VERM : VERDE;
        if (c.column.index === 4 && /A pagar|A receber|Agendada/.test(l.situacao)) { c.cell.styles.textColor = [176, 110, 0]; c.cell.styles.fontStyle = 'italic'; }
      }
    });
    // Gastos por categoria
    if (d.categorias.length > 1) {
      let yc = doc.lastAutoTable.finalY + 8;
      if (yc > 250) { doc.addPage(); yc = 20; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...ESC); doc.text('Despesas por categoria', M, yc);
      const total = d.categorias.reduce((s, c) => s + c[1], 0);
      doc.autoTable({
        startY: yc + 3, margin: { left: M, right: M, bottom: 16 }, tableWidth: 120,
        head: [['Categoria', 'Valor', '%']],
        body: d.categorias.map(([n, v]) => [n, 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2 }), (total ? v / total * 100 : 0).toFixed(1).replace('.', ',') + '%']),
        styles: { fontSize: 8, cellPadding: 1.6, lineColor: [230, 232, 224], lineWidth: 0.1 },
        headStyles: { fillColor: [46, 54, 44], textColor: [255, 255, 255] },
        columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right', cellWidth: 18 } }
      });
    }
    // Rodapé
    const n = doc.getNumberOfPages(), a = autor();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setDrawColor(226, 229, 218); doc.line(M, 285, W - M, 285);
      doc.setFontSize(7.5); doc.setTextColor(...CINZA);
      doc.text('Prumo · Finanças pessoais · © ' + (a.ano || '') + ' ' + (a.nome || ''), M, 290);
      doc.text('Página ' + i + ' de ' + n, W - M, 290, { align: 'right' });
    }
    return new File([doc.output('blob')], nomeArq(d, 'pdf'), { type: 'application/pdf' });
  }

  async function gerarXlsx(d) {
    await carregar('vendor/xlsx.full.min.js', () => G.XLSX);
    const X = G.XLSX;
    const serial = s => (Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5;
    const FMT = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
    const aoa = [
      ['Prumo · ' + (d.titulo || 'Extrato')],
      [d.nome ? 'Titular: ' + d.nome : ''],
      ['Período: ' + br(d.f.de) + ' a ' + br(d.f.ate)],
      [(d.f.fatura ? '' : 'Filtros: ') + d.resumoFiltros],
      ['Gerado em ' + agora()],
      [],
      ['Data', 'Descrição', 'Categoria', 'Conta', 'Forma de pagamento', 'Situação', 'Valor (R$)', 'Observação']
    ];
    const ini = aoa.length;
    d.linhas.forEach(l => aoa.push([l.data, l.descricao, l.categoria, l.conta, l.forma, l.situacao, l.conta_ ? l.valor : Math.abs(l.valor), l.obs]));
    const fimTab = aoa.length;
    aoa.push([], ['', '', '', '', '', 'Entradas', d.entradas], ['', '', '', '', '', 'Saídas', -d.saidas], ['', '', '', '', '', 'Resultado', d.resultado]);
    const ws = X.utils.aoa_to_sheet(aoa);
    for (let r = ini; r < fimTab; r++) {
      const cd = ws[X.utils.encode_cell({ r, c: 0 })]; if (cd) { cd.t = 'n'; cd.v = serial(d.linhas[r - ini].data); cd.z = 'dd/mm/yyyy'; }
      const cv = ws[X.utils.encode_cell({ r, c: 6 })]; if (cv) cv.z = FMT;
    }
    for (let r = fimTab + 1; r < aoa.length; r++) { const c = ws[X.utils.encode_cell({ r, c: 6 })]; if (c) c.z = FMT; }
    ws['!cols'] = [{ wch: 11 }, { wch: 38 }, { wch: 20 }, { wch: 24 }, { wch: 18 }, { wch: 12 }, { wch: 15 }, { wch: 30 }];
    ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: ini - 1, c: 0 }, e: { r: fimTab - 1, c: 7 } }) };
    ws['!merges'] = [0, 1, 2, 3, 4].map(r => ({ s: { r, c: 0 }, e: { r, c: 7 } }));
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, 'Extrato');
    if (d.categorias.length) {
      const total = d.categorias.reduce((s, c) => s + c[1], 0);
      const wc = X.utils.aoa_to_sheet([['Categoria', 'Valor (R$)', '% das despesas']].concat(d.categorias.map(([n, v]) => [n, v, total ? v / total : 0])).concat([[], ['Total', total, 1]]));
      for (let r = 1; r <= d.categorias.length + 2; r++) {
        const v = wc[X.utils.encode_cell({ r, c: 1 })]; if (v) v.z = FMT;
        const p = wc[X.utils.encode_cell({ r, c: 2 })]; if (p) p.z = '0.0%';
      }
      wc['!cols'] = [{ wch: 26 }, { wch: 15 }, { wch: 15 }];
      X.utils.book_append_sheet(wb, wc, 'Por categoria');
    }
    wb.Props = { Title: 'Extrato Prumo', Author: d.nome || 'Prumo' };
    const bytes = X.write(wb, { bookType: 'xlsx', type: 'array' });
    return new File([bytes], nomeArq(d, 'xlsx'), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function gerarCsv(d) {
    const q = s => { s = String(s == null ? '' : s); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const num = v => v.toFixed(2).replace('.', ',');
    const linhas = [['Data', 'Descrição', 'Categoria', 'Conta', 'Forma de pagamento', 'Situação', 'Valor', 'Observação'].join(';')];
    d.linhas.forEach(l => linhas.push([br(l.data), l.descricao, l.categoria, l.conta, l.forma, l.situacao, num(l.conta_ ? l.valor : Math.abs(l.valor)), l.obs].map(q).join(';')));
    return new File(['﻿' + linhas.join('\r\n')], nomeArq(d, 'csv'), { type: 'text/csv;charset=utf-8' });
  }

  async function entregar(arq, compartilhar) {
    if (compartilhar && navigator.canShare && navigator.canShare({ files: [arq] })) {
      await navigator.share({ files: [arq], title: arq.name });
      return;
    }
    const url = URL.createObjectURL(arq);
    const a = document.createElement('a');
    a.href = url; a.download = arq.name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    UI.toast('Arquivo baixado: ' + arq.name);
  }

  /** Baixa uma fatura do cartão (usado pelo botão dentro da fatura). */
  async function baixarFatura(fat, formato, compartilhar) {
    const d = montar({ fatura: fat, de: fat.de, ate: fat.ate, tipo: 'tudo', situacao: 'todos', conta: '', categoria: '', termo: '', transf: false });
    if (!d.linhas.length) return UI.toast('Esta fatura não tem compras.', 'erro');
    d.linhas.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
    const arq = formato === 'pdf' ? await gerarPdf(d) : formato === 'xlsx' ? await gerarXlsx(d) : gerarCsv(d);
    await entregar(arq, compartilhar);
  }
  G.PrumoExtrato = { montar, gerarPdf, gerarXlsx, gerarCsv, periodo, baixarFatura };
})(window);
