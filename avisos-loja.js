/*
 * avisos-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * 1. Alerta de vencimento: ao abrir o app, se houver conta ou fatura vencendo nos
 *    próximos dias (ou atrasada), aparece uma tela com o que falta pagar. Quantos dias
 *    antes: Ajustes > Notificações > "Avisar contas com antecedência" (padrão 3).
 * 2. Relatório do mês: no começo de cada mês, um resumo do mês que passou, com o
 *    que pesou, comparação com o mês anterior e dicas. Também em Ajustes > Relatório do mês.
 *
 * Módulo independente: as contas rodam no aparelho (mesmo código das regras do app)
 * e as telas se ligam ao evento 'entrou'. Funciona também sem internet.
 */
(function (G) {
  'use strict';

  // =====================================================================
  //  Regras (rodam junto com o servidor.js, no aparelho)
  // =====================================================================
  /** Quantos dias antes avisar: o mesmo ajuste do sino (Ajustes > Notificações). */
  function diasAlerta() {
    let n = 3;
    try { n = Number(Ajustes.obter().diasAviso); } catch (e) { }
    return isFinite(n) && n >= 0 ? n : 3;
  }

  const Avisos = {
    /** Contas e faturas vencendo até daqui a 3 dias, e as atrasadas. */
    vencendo: function () {
      const hoje = Util.hoje(), limite = Util.addDias(hoje, diasAlerta());
      const contas = Contas.mapa(), lista = [];
      Lancamentos.repo().todos().forEach(function (l) {
        if (l.status !== 'pendente' || l.tipo !== 'despesa' || !l.data || l.data > limite) return;
        if (l.contaId && contas[l.contaId] && contas[l.contaId].tipo === 'credito') return;   // vai na fatura
        const nome = l.descricao + (l.totalParcelas && l.recorrencia !== 'mensal' ? ' (' + l.parcela + '/' + l.totalParcelas + ')' : '');
        lista.push({ tipo: 'conta', id: l.id, titulo: nome, valor: Number(l.valor) || 0, data: l.data,
          dias: Util.diffDias(hoje, l.data), lanc: l });
      });
      try {
        const r = Contas.resumo(Lancamentos.repo().todos(), Transferencias.repo().todos());
        (r.cartoes || []).forEach(function (c) {
          const f = c.faturaAPagar;
          if (!f || !(f.restante > 0) || !f.vencimento) return;
          if (f.estado !== 'atrasada' && f.vencimento > limite) return;
          lista.push({ tipo: 'fatura', id: c.id + ':' + f.mes, titulo: 'Fatura ' + c.nome, valor: f.restante, data: f.vencimento,
            dias: Util.diffDias(hoje, f.vencimento), contaId: c.id, mes: f.mes });
        });
      } catch (e) { console.error('Faturas: ' + e); }
      return lista.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : b.valor - a.valor; });
    },

    /** Resumo de um mês já fechado, com comparação e dicas. */
    relatorio: function (mes) {
      const todos = Lancamentos.repo().todos(), cats = Categorias.mapa(), contas = Contas.mapa();
      const ant = Util.mesMais(mes, -1);
      const doMes = Lancamentos.doMes(mes, todos), doAnt = Lancamentos.doMes(ant, todos);
      const soma = (lista, f) => Util.arred(Util.soma(lista, f));
      const rec = soma(doMes, l => l.tipo === 'receita'), desp = soma(doMes, l => l.tipo === 'despesa');
      const recAnt = soma(doAnt, l => l.tipo === 'receita'), despAnt = soma(doAnt, l => l.tipo === 'despesa');
      const ehCartao = l => !!(l.contaId && contas[l.contaId] && contas[l.contaId].tipo === 'credito');

      const porCat = lista => { const m = {}; lista.forEach(l => { if (l.tipo === 'despesa') m[l.categoriaId] = (m[l.categoriaId] || 0) + Number(l.valor || 0); }); return m; };
      const cA = porCat(doMes), cB = porCat(doAnt);
      const categorias = Object.keys(cA).sort((a, b) => cA[b] - cA[a]).map(id => {
        const c = cats[id] || {};
        return { id: id, nome: c.nome || 'Sem categoria', icone: c.icone || 'tag', cor: c.cor || '#94A3B8', grupo: c.grupo || '',
          valor: Util.arred(cA[id]), pct: desp > 0 ? Math.round(cA[id] / desp * 100) : 0, antes: Util.arred(cB[id] || 0) };
      });
      const maiores = doMes.filter(l => l.tipo === 'despesa').sort((a, b) => Number(b.valor) - Number(a.valor)).slice(0, 3)
        .map(l => ({ descricao: l.descricao, valor: Number(l.valor), data: l.data, categoria: (cats[l.categoriaId] || {}).nome || '' }));
      const pendentes = doMes.filter(l => l.tipo === 'despesa' && l.status === 'pendente' && !ehCartao(l));
      let orcamentos = [];
      try { orcamentos = Orcamentos.status(mes, todos, cats).filter(o => o.pct >= 80); } catch (e) { }
      let saude = null;
      try { const s = Saude.calcular(mes, todos, cats); saude = { score: s.score, nivel: s.nivel, fatores: s.fatores }; } catch (e) { }
      const cartao = soma(doMes, l => l.tipo === 'despesa' && ehCartao(l));
      const pequenos = doMes.filter(l => l.tipo === 'despesa' && Number(l.valor) <= 30);
      const mesAtual = Util.mesAtual();
      const aPagarAgora = mes < mesAtual ? soma(Lancamentos.doMes(mesAtual, todos), l => l.tipo === 'despesa' && l.status === 'pendente') : 0;

      // ---------- Dicas: o que cuidar ----------
      const dicas = [];
      const sobra = Util.arred(rec - desp);
      if (rec > 0 && sobra < 0) {
        const desejo = categorias.find(c => c.grupo === 'desejo');
        dicas.push({ tom: 'alerta', icone: 'exclamation-triangle', titulo: 'Gastou mais do que ganhou',
          texto: 'Faltaram ' + Util.moeda(-sobra) + '. ' + (desejo ? 'Comece cortando em ' + desejo.nome + ' (' + Util.moeda(desejo.valor) + ').' : 'Reveja os gastos que podem esperar.') });
      } else if (rec > 0 && sobra / rec >= 0.2) {
        dicas.push({ tom: 'positivo', icone: 'trophy', titulo: 'Mandou bem',
          texto: 'Sobrou ' + Util.pct(sobra / rec) + ' do que entrou. Guarde essa sobra numa meta ou na reserva de emergência.' });
      } else if (rec > 0) {
        dicas.push({ tom: 'info', icone: 'piggy-bank', titulo: 'Tente guardar um pouco mais',
          texto: 'Sobrou ' + Util.pct(Math.max(0, sobra) / rec) + ' da renda. O ideal é chegar a 10% ou 20%: separe assim que o dinheiro cair.' });
      } else if (desp > 0) {
        dicas.push({ tom: 'info', icone: 'briefcase', titulo: 'Lance o que você recebe',
          texto: 'Nenhuma receita foi lançada neste mês. Com o salário lançado, o Prumo mostra quanto sobrou de verdade.' });
      }
      let alta = null;
      categorias.forEach(c => { const d = c.valor - c.antes; if (c.antes > 0 && d > 50 && c.valor / c.antes > 1.3 && (!alta || d > alta.d)) alta = { c: c, d: d }; });
      if (alta) dicas.push({ tom: 'alerta', icone: 'graph-up-arrow', titulo: alta.c.nome + ' subiu',
        texto: Util.moeda(alta.d) + ' a mais que em ' + Insights.nomeMes(ant) + ' (' + Util.pct(alta.c.valor / alta.c.antes - 1) + '). Veja se foi algo fora do normal.' });
      if (categorias[0] && categorias[0].pct >= 35 && desp > 0) dicas.push({ tom: 'info', icone: 'pie-chart', titulo: 'Seu maior gasto',
        texto: categorias[0].nome + ' levou ' + categorias[0].pct + '% de tudo que saiu. Pequenos cortes aqui fazem mais diferença.' });
      const desejos = Util.soma(categorias, c => c.grupo === 'desejo', c => c.valor);
      if (rec > 0 && desejos / rec > 0.3) dicas.push({ tom: 'alerta', icone: 'bag-heart', titulo: 'Desejos acima de 30%',
        texto: 'Lazer, compras e outros desejos somaram ' + Util.pct(desejos / rec) + ' da renda. A referência é até 30%.' });
      orcamentos.filter(o => o.pct > 100).slice(0, 2).forEach(o => dicas.push({ tom: 'alerta', icone: 'speedometer', titulo: 'Orçamento estourado: ' + o.nome,
        texto: 'Gastou ' + Util.moeda(o.gasto) + ' de ' + Util.moeda(o.limite) + '. Ajuste o limite ou segure esse gasto este mês.' }));
      if (pendentes.length) dicas.push({ tom: 'alerta', icone: 'calendar-x', titulo: pendentes.length + (pendentes.length > 1 ? ' contas ficaram sem pagar' : ' conta ficou sem pagar'),
        texto: 'Total de ' + Util.moeda(Util.soma(pendentes, () => true, l => Number(l.valor))) + '. Se já pagou, marque como paga; se não, pague logo para evitar juros.' });
      if (desp > 0 && cartao / desp >= 0.4) dicas.push({ tom: 'info', icone: 'credit-card', titulo: 'Cartão concentrou ' + Util.pct(cartao / desp) + ' dos gastos',
        texto: Util.moeda(cartao) + ' no crédito. Confira se a próxima fatura cabe no seu orçamento antes de novas compras.' });
      const totPeq = Util.soma(pequenos, () => true, l => Number(l.valor));
      if (desp > 0 && pequenos.length >= 8 && totPeq / desp >= 0.05) dicas.push({ tom: 'info', icone: 'cup-hot', titulo: 'Os gastinhos somaram',
        texto: pequenos.length + ' gastos de até R$ 30 deram ' + Util.moeda(totPeq) + '. Café, lanche e apps: vale colocar um limite.' });
      if (!orcamentos.length && categorias[0] && categorias[0].valor >= 100) {
        let temOrc = false; try { temOrc = Orcamentos.repo().todos().length > 0; } catch (e) { }
        if (!temOrc) dicas.push({ tom: 'info', icone: 'sliders', titulo: 'Crie um limite',
          texto: 'Em Planejar, crie um orçamento para ' + categorias[0].nome + ', por exemplo de ' + Util.moeda(Math.floor(categorias[0].valor * 0.9 / 10) * 10) + ', e o Prumo avisa quando chegar perto.' });
      }

      return {
        mes: mes, nome: Insights.nomeMes(mes), nomeAnt: Insights.nomeMes(ant), lancamentos: doMes.length,
        receitas: rec, despesas: desp, sobra: sobra, receitasAnt: recAnt, despesasAnt: despAnt,
        categorias: categorias.slice(0, 6), maiores: maiores,
        pendentes: { qtd: pendentes.length, total: Util.arred(Util.soma(pendentes, () => true, l => Number(l.valor))) },
        orcamentos: orcamentos, saude: saude, cartao: cartao, aPagarAgora: aPagarAgora, nomeAtual: Insights.nomeMes(mesAtual),
        dicas: dicas.slice(0, 6)
      };
    }
  };
  G.Avisos = Avisos;

  if (G.Modulos) G.Modulos.avisos = {
    acoes: {
      vencendo: function () { return { dias: diasAlerta(), itens: Avisos.vencendo() }; },
      relatorio: function (d) { return Avisos.relatorio(Util.mes((d && d.mes) || Util.mesMais(Util.mesAtual(), -1))); }
    }
  };

  // =====================================================================
  //  Telas
  // =====================================================================
  const P = G.Prumo, D = G.PrumoDados, Loja = G.Loja;
  if (!P || !G.UI) return;
  const esc = s => UI.esc(s), moeda = v => UI.moeda ? UI.moeda(v) : 'R$ ' + Number(v).toFixed(2).replace('.', ',');
  const dataBr = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '';
  const cap = t => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
  const CHAVE_REL = 'prumo_relatorio_visto';

  // ---------- 1. Alerta de vencimento ----------
  let aguardar = 0;
  const quando = it => it.dias < 0 ? (it.dias === -1 ? 'Venceu ontem' : 'Atrasada há ' + (-it.dias) + ' dias')
    : it.dias === 0 ? 'Vence hoje' : it.dias === 1 ? 'Vence amanhã' : 'Vence em ' + it.dias + ' dias';

  const prazo = n => n === 0 ? 'vencendo hoje' : n === 1 ? 'até amanhã' : 'próximos ' + n + ' dias';
  function mostrarVencendo(lista, doInicio, dias) {
    const atrasadas = lista.filter(i => i.dias < 0), total = lista.reduce((s, i) => s + i.valor, 0);
    const titulo = atrasadas.length ? (atrasadas.length === lista.length ? 'Contas atrasadas' : 'Contas atrasadas e vencendo') : 'Contas vencendo';
    UI.folha({
      titulo: titulo,
      corpo: '<div class="av-topo' + (atrasadas.length ? ' av-atraso' : '') + '"><i class="bi bi-alarm"></i><div><b>' +
        (lista.length === 1 ? '1 conta precisa da sua atenção' : lista.length + ' contas precisam da sua atenção') +
        '</b><span>Total de ' + esc(moeda(total)) + ' · ' + prazo(dias) + '</span></div></div>' +
        '<ul class="av-lista">' + lista.map((it, i) =>
          '<li class="' + (it.dias < 0 ? 'atraso' : it.dias === 0 ? 'hoje' : '') + '">' +
          '<div class="av-info"><b>' + esc(it.titulo) + '</b><span>' + quando(it) + ' · ' + dataBr(it.data) + '</span></div>' +
          '<div class="av-valor">' + esc(moeda(it.valor)) + '</div>' +
          '<button class="btn btn-prumo btn-sm" data-av="' + i + '">' + (it.tipo === 'fatura' ? 'Ver fatura' : 'Pagar') + '</button></li>').join('') +
        '</ul><p class="av-nota">Já pagou? Toque em <b>Pagar</b> e informe a data em que pagou.</p>',
      rodape: '<div class="d-flex gap-2 w-100">' + (doInicio ? '<button class="btn btn-suave flex-fill" id="avAmanha">Lembrar amanhã</button>' : '') +
        '<button class="btn btn-prumo flex-fill" data-bs-dismiss="modal">Entendi</button></div>',
      aoAbrir: box => {
        box.querySelectorAll('[data-av]').forEach(b => b.onclick = () => {
          const it = lista[Number(b.dataset.av)];
          aguardar = Date.now() + 2500;              // a próxima tela só vem depois do pagamento
          UI.fecharFolha();
          setTimeout(() => {
            if (it.tipo === 'fatura') P.contasUI && P.contasUI.verFatura(it.contaId, it.mes);
            else P.pagarLancamentos && P.pagarLancamentos([it.lanc], () => P.emit('dados'));
          }, 350);
        });
        const a = box.querySelector('#avAmanha');
        if (a) a.onclick = () => { P.store.set('avisos_adiado', P.hoje()); UI.fecharFolha(); UI.toast('Combinado. Aviso de novo amanhã.'); };
      }
    });
    if (doInicio) P.store.set('avisos_visto', String(Date.now()));
  }
  async function conferirVencendo(doInicio) {
    const r = await P.api('avisos.vencendo'), lista = r.itens;
    if (!doInicio) return lista.length ? mostrarVencendo(lista, false, r.dias) : UI.toast('Nenhuma conta atrasada ou ' + prazo(r.dias) + '.');
    if (!lista.length || P.store.get('avisos_adiado') === P.hoje()) return false;
    if (Date.now() - Number(P.store.get('avisos_visto') || 0) < 3 * 36e5) return false;   // já mostrou há pouco
    mostrarVencendo(lista, true, r.dias);
    return true;
  }

  // ---------- 2. Relatório do mês ----------
  const seta = (a, b) => {
    if (!b) return '';
    const d = a - b, p = Math.round(Math.abs(d) / b * 100);
    if (p < 3) return '<small class="rel-igual">igual</small>';
    return '<small class="' + (d > 0 ? 'rel-mais' : 'rel-menos') + '"><i class="bi bi-arrow-' + (d > 0 ? 'up' : 'down') + '"></i>' + p + '%</small>';
  };
  function corpoRelatorio(r) {
    if (!r.lancamentos) return '<p class="text-muted">Nenhum lançamento em ' + esc(r.nome) + '.</p>';
    const maxCat = Math.max.apply(null, r.categorias.map(c => c.valor).concat([1]));
    const tom = { alerta: 'av-d-alerta', positivo: 'av-d-positivo', info: '' };
    return '<div class="rel-nums">' +
        '<div><span>Entrou</span><b class="txt-pos">' + esc(moeda(r.receitas)) + '</b>' + seta(r.receitas, r.receitasAnt) + '</div>' +
        '<div><span>Saiu</span><b class="txt-neg">' + esc(moeda(r.despesas)) + '</b>' + seta(r.despesas, r.despesasAnt) + '</div>' +
        '<div><span>' + (r.sobra >= 0 ? 'Sobrou' : 'Faltou') + '</span><b class="' + (r.sobra >= 0 ? 'txt-pos' : 'txt-neg') + '">' + esc(moeda(Math.abs(r.sobra))) + '</b></div>' +
      '</div>' +
      (r.despesasAnt ? '<p class="rel-comp">Comparado a ' + esc(r.nomeAnt) + ', você gastou ' +
        (Math.abs(r.despesas - r.despesasAnt) < 1 ? 'o mesmo' : '<b>' + esc(moeda(Math.abs(r.despesas - r.despesasAnt))) + (r.despesas > r.despesasAnt ? ' a mais' : ' a menos') + '</b>') + '.</p>' : '') +
      (r.saude ? '<div class="rel-saude"><span>Saúde financeira</span><b>' + r.saude.score + '<small>/100</small></b><em>' + esc(r.saude.nivel) + '</em></div>' : '') +
      (r.dicas.length ? '<h6 class="rel-h">O que cuidar</h6><ul class="rel-dicas">' + r.dicas.map(d =>
        '<li class="' + (tom[d.tom] || '') + '"><i class="bi bi-' + esc(d.icone) + '"></i><div><b>' + esc(d.titulo) + '</b><span>' + esc(d.texto) + '</span></div></li>').join('') + '</ul>' : '') +
      (r.categorias.length ? '<h6 class="rel-h">Onde foi o dinheiro</h6><ul class="rel-cats">' + r.categorias.map(c =>
        '<li><span class="ic" style="--c:' + esc(c.cor) + '"><i class="bi bi-' + esc(c.icone) + '"></i></span><div class="rel-cat"><div><b>' + esc(c.nome) + '</b>' +
        '<span>' + esc(moeda(c.valor)) + ' · ' + c.pct + '% ' + seta(c.valor, c.antes) + '</span></div>' +
        '<i class="rel-barra"><i style="width:' + Math.max(3, Math.round(c.valor / maxCat * 100)) + '%;background:' + esc(c.cor) + '"></i></i></div></li>').join('') + '</ul>' : '') +
      (r.maiores.length ? '<h6 class="rel-h">Maiores gastos</h6><ul class="rel-maiores">' + r.maiores.map(m =>
        '<li><div><b>' + esc(m.descricao) + '</b><span>' + esc(m.categoria) + ' · ' + dataBr(m.data) + '</span></div><b>' + esc(moeda(m.valor)) + '</b></li>').join('') + '</ul>' : '') +
      (r.aPagarAgora > 0 ? '<div class="av-topo rel-agora"><i class="bi bi-calendar-check"></i><div><b>' + esc(cap(r.nomeAtual)) + ' já tem ' + esc(moeda(r.aPagarAgora)) + ' a pagar</b>' +
        '<span>Contas fixas, parcelas e faturas já lançadas. Planeje antes de gastar.</span></div></div>' : '');
  }
  async function mostrarRelatorio(mes, doInicio) {
    UI.folha({ titulo: 'Relatório do mês', corpo: UI.esqueleto ? UI.esqueleto(4, 56) : '' });
    let r;
    try { r = await P.api('avisos.relatorio', { mes }); } catch (e) { UI.fecharFolha(); return UI.toast(e.message, 'erro'); }
    const prox = Util.mesMais(r.mes, 1), podeProx = prox < P.hoje().slice(0, 7);
    UI.folha({
      titulo: 'Seu mês de ' + String(r.nome).toLowerCase(),
      corpo: '<div class="rel-nav"><button class="btn-icone" data-rel="' + Util.mesMais(r.mes, -1) + '" aria-label="Mês anterior"><i class="bi bi-chevron-left"></i></button>' +
        '<span>' + esc(cap(r.nome)) + ' de ' + r.mes.slice(0, 4) + '</span><button class="btn-icone" data-rel="' + prox + '" aria-label="Próximo mês"' + (podeProx ? '' : ' disabled') + '><i class="bi bi-chevron-right"></i></button></div>' +
        corpoRelatorio(r),
      rodape: '<div class="d-flex gap-2 w-100">' + (r.lancamentos ? '<button class="btn btn-suave flex-fill" id="relPdf"><i class="bi bi-file-earmark-pdf"></i> Baixar PDF</button>' : '') +
        '<button class="btn btn-prumo flex-fill" data-bs-dismiss="modal">Entendi</button></div>',
      fechar: doInicio ? marcarVisto : null,
      aoAbrir: box => {
        box.querySelectorAll('[data-rel]').forEach(b => b.onclick = () => { if (doInicio) marcarVisto(); mostrarRelatorio(b.dataset.rel, false); });
        const pdf = box.querySelector('#relPdf');
        if (pdf) pdf.onclick = () => UI.acao ? UI.acao(pdf, () => baixarPdf(r)) : baixarPdf(r).catch(e => UI.toast(e.message, 'erro'));
      }
    });
  }
  // ---------- Relatório em PDF (para guardar ou mandar) ----------
  function carregar(src, pronto) {
    if (pronto()) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = src;
      s.onload = ok; s.onerror = () => falha(new Error('Não consegui gerar o PDF agora. Tente de novo.'));
      document.head.appendChild(s);
    });
  }
  async function baixarPdf(r) {
    await carregar('vendor/jspdf.umd.min.js', () => G.jspdf);
    await carregar('vendor/jspdf.plugin.autotable.min.js', () => G.jspdf && G.jspdf.jsPDF.API.autoTable);
    const doc = new G.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 14, ESC = [11, 16, 14], LIMA = [200, 240, 49], VERDE = [22, 130, 80], VERM = [200, 50, 50], CINZA = [110, 116, 108];
    const a = (G.PRUMO_INFO || {}).autor || {}, titulo = cap(r.nome) + ' de ' + r.mes.slice(0, 4);
    const rs = v => (v < 0 ? '- ' : '') + 'R$ ' + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    doc.setFillColor(...ESC); doc.rect(0, 0, W, 30, 'F'); doc.setFillColor(...LIMA); doc.rect(0, 30, W, 1.2, 'F');
    doc.setDrawColor(...LIMA); doc.setLineWidth(0.8); doc.line(M + 3, 8, M + 3, 15);
    doc.setFillColor(...LIMA); doc.triangle(M + 3, 14.5, M + 6.5, 18.5, M - 0.5, 18.5, 'F'); doc.triangle(M + 3, 22.5, M + 6.5, 18.5, M - 0.5, 18.5, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text('Prumo', M + 10, 17);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(200, 205, 195); doc.text('Suas finanças no rumo certo', M + 10, 22.5);
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('Relatório do mês', W - M, 15, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(titulo, W - M, 21.5, { align: 'right' });
    let y = 40;
    const cw = (W - 2 * M - 8) / 3;
    [['Entrou', r.receitas, VERDE], ['Saiu', r.despesas, VERM], [r.sobra >= 0 ? 'Sobrou' : 'Faltou', Math.abs(r.sobra), r.sobra >= 0 ? VERDE : VERM]].forEach(([t, v, cor], i) => {
      const x = M + i * (cw + 4);
      doc.setFillColor(246, 247, 241); doc.setDrawColor(226, 229, 218); doc.setLineWidth(0.2); doc.roundedRect(x, y, cw, 17, 2, 2, 'FD');
      doc.setFillColor(...cor); doc.rect(x, y + 2, 1.2, 13, 'F');
      doc.setFontSize(8); doc.setTextColor(...CINZA); doc.text(t, x + 5, y + 6.5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...cor); doc.text(rs(v), x + 5, y + 13); doc.setFont('helvetica', 'normal');
    });
    y += 24;
    doc.setFontSize(9.5); doc.setTextColor(...ESC);
    const linhaComp = r.despesasAnt ? 'Comparado a ' + r.nomeAnt + ', você gastou ' + (Math.abs(r.despesas - r.despesasAnt) < 1 ? 'o mesmo' : rs(Math.abs(r.despesas - r.despesasAnt)) + (r.despesas > r.despesasAnt ? ' a mais' : ' a menos')) + '.' : '';
    const linhaSaude = r.saude ? 'Saúde financeira: ' + r.saude.score + ' de 100 (' + r.saude.nivel + ').' : '';
    [linhaComp, linhaSaude].filter(Boolean).forEach(t => { doc.text(t, M, y); y += 5.5; });
    const secao = t => { y += 4; if (y > 260) { doc.addPage(); y = 20; } doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...ESC); doc.text(t, M, y); doc.setFont('helvetica', 'normal'); y += 3; };
    const tabela = (head, body, col) => {
      doc.autoTable({ startY: y, margin: { left: M, right: M, bottom: 16 }, head: [head], body: body,
        styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2, textColor: [30, 34, 30], lineColor: [230, 232, 224], lineWidth: 0.1, overflow: 'linebreak' },
        headStyles: { fillColor: ESC, textColor: [255, 255, 255], fontStyle: 'bold' }, alternateRowStyles: { fillColor: [248, 249, 245] }, columnStyles: col || {} });
      y = doc.lastAutoTable.finalY + 4;
    };
    if (r.dicas.length) { secao('O que cuidar'); tabela(['Ponto', 'O que fazer'], r.dicas.map(d => [d.titulo, d.texto]), { 0: { cellWidth: 52, fontStyle: 'bold' } }); }
    if (r.categorias.length) {
      secao('Onde foi o dinheiro');
      tabela(['Categoria', 'Valor', '% do mês', r.nomeAnt], r.categorias.map(c => [c.nome, rs(c.valor), c.pct + '%', c.antes ? rs(c.antes) : '-']),
        { 1: { halign: 'right' }, 2: { halign: 'right', cellWidth: 22 }, 3: { halign: 'right', cellWidth: 32 } });
    }
    if (r.maiores.length) { secao('Maiores gastos'); tabela(['Data', 'Descrição', 'Categoria', 'Valor'], r.maiores.map(m => [m.data.split('-').reverse().join('/'), m.descricao, m.categoria, rs(m.valor)]), { 0: { cellWidth: 22 }, 3: { halign: 'right', fontStyle: 'bold' } }); }
    if (r.aPagarAgora > 0) { y += 2; doc.setFontSize(9.5); doc.setTextColor(...ESC); doc.text(cap(r.nomeAtual) + ' já tem ' + rs(r.aPagarAgora) + ' a pagar em contas, parcelas e faturas lançadas.', M, y, { maxWidth: W - 2 * M }); }
    const n = doc.getNumberOfPages(), agora = new Date(), dd = x => String(x).padStart(2, '0');
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setDrawColor(226, 229, 218); doc.line(M, 285, W - M, 285); doc.setFontSize(7.5); doc.setTextColor(...CINZA);
      doc.text('Prumo · desenvolvido por ' + (a.nome || '') + (a.whatsappExibir ? ' · WhatsApp ' + a.whatsappExibir : '') + ' · gerado em ' + dd(agora.getDate()) + '/' + dd(agora.getMonth() + 1) + '/' + agora.getFullYear(), M, 290);
      doc.text('Página ' + i + ' de ' + n, W - M, 290, { align: 'right' });
    }
    const arq = new File([doc.output('blob')], 'prumo-relatorio_' + r.mes + '.pdf', { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [arq] }) && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ files: [arq], title: arq.name }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(arq), el = document.createElement('a');
    el.href = url; el.download = arq.name; el.rel = 'noopener';
    document.body.appendChild(el); el.click(); el.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    UI.toast('Arquivo baixado: ' + arq.name);
  }

  function marcarVisto() {
    const mes = Util.mesMais(P.hoje().slice(0, 7), -1);
    if (D.props[CHAVE_REL] === mes) return;
    Loja.enfileirar(async () => { D.props[CHAVE_REL] = mes; D.propsSujas = true; await Loja.salvar(); })
      .catch(e => console.info('Fica guardado no aparelho até a internet voltar:', e.message));
  }
  /** Mostra uma vez por mês, do dia 1º em diante, se o mês passado teve lançamentos. */
  function relatorioPendente() {
    const mes = Util.mesMais(P.hoje().slice(0, 7), -1);
    if (D.props[CHAVE_REL] >= mes) return null;
    const n = (Lancamentos.doMes(mes) || []).length;
    return n >= 3 ? mes : null;
  }

  // ---------- Ao entrar: uma tela de cada vez, sem atropelar as outras ----------
  function livre() { return Date.now() > aguardar && P.estado.token && !document.hidden && !document.querySelector('.modal.show') && P.estado.view === 'inicio'; }
  function quandoLivre(f, n) {
    n = n || 0;
    if (n > 120 || !P.estado.token) return;
    if (!livre()) return void setTimeout(() => quandoLivre(f, n + 1), 800);
    f();
  }
  P.on('entrou', () => {
    setTimeout(() => quandoLivre(async () => {
      let mostrou = false;
      try { mostrou = await conferirVencendo(true); } catch (e) { console.error('[Prumo] avisos', e); }
      const mes = relatorioPendente();
      if (mes) setTimeout(() => quandoLivre(() => mostrarRelatorio(mes, true)), mostrou ? 600 : 0);
    }), 1700);
  });

  P.avisos = { relatorio: mostrarRelatorio, vencendo: () => conferirVencendo(false) };

  // ---------- Ajustes: abrir o relatório e as contas vencendo quando quiser ----------
  const v = P.views.ajustes;
  if (v) {
    const antes = v.render;
    v.render = async function (el) {
      await antes.call(this, el);
      const sobre = el.querySelector('[data-nav="sobre"]'), linha = sobre && sobre.closest('.ajuste');
      if (!linha || el.querySelector('#ajRelatorio')) return;
      linha.insertAdjacentHTML('beforebegin',
        '<div class="ajuste"><div><b>Relatório do mês</b><small>Como foi o mês passado e o que cuidar</small></div><button class="btn btn-suave" id="ajRelatorio"><i class="bi bi-bar-chart-line"></i> Ver</button></div>' +
        '<div class="ajuste"><div><b>Contas vencendo</b><small>Atrasadas e as que vencem logo</small></div><button class="btn btn-suave" id="ajVencendo"><i class="bi bi-alarm"></i> Ver</button></div>');
      el.querySelector('#ajRelatorio').onclick = () => mostrarRelatorio(Util.mesMais(P.hoje().slice(0, 7), -1), false);
      el.querySelector('#ajVencendo').onclick = () => conferirVencendo(false).catch(e => UI.toast(e.message, 'erro'));
    };
  }

  const css = document.createElement('style');
  css.textContent = `
  .av-topo { display:flex; gap:12px; align-items:center; padding:12px 14px; border-radius:16px; background:var(--ambar-soft); margin-bottom:12px; }
  .av-topo > i { font-size:24px; color:var(--ambar); flex:none; }
  .av-topo b { display:block; font-size:15px; } .av-topo span { display:block; font-size:13px; color:var(--muted); }
  .av-topo.av-atraso { background:var(--coral-soft); } .av-topo.av-atraso > i { color:var(--coral); }
  .av-lista { list-style:none; margin:0; padding:0; display:grid; gap:8px; }
  .av-lista li { display:flex; align-items:center; gap:10px; padding:10px 12px; border:1px solid var(--line-2); border-radius:14px; background:var(--surface); }
  .av-lista li.atraso { border-color:var(--coral); } .av-lista li.hoje { border-color:var(--ambar); }
  .av-info { flex:1; min-width:0; } .av-info b { display:block; font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .av-info span { font-size:12.5px; color:var(--muted); } .av-lista li.atraso .av-info span { color:var(--coral); font-weight:600; }
  .av-valor { font-weight:700; font-size:14px; white-space:nowrap; }
  .av-lista .btn-sm { padding:5px 10px; font-size:12.5px; border-radius:10px; flex:none; }
  .av-nota { font-size:12.5px; color:var(--muted); margin:12px 0 0; }
  .rel-nav { display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; font-weight:700; }
  .rel-nav .btn-icone { width:34px; height:34px; } .rel-nav .btn-icone:disabled { opacity:.3; }
  .rel-nums { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:8px; }
  .rel-nums > div { background:var(--surface-2); border-radius:14px; padding:10px; min-width:0; }
  .rel-nums span { display:block; font-size:12px; color:var(--muted); } .rel-nums b { display:block; font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .rel-nums small, .rel-cat small { font-size:11.5px; font-weight:700; }
  .rel-mais { color:var(--coral); } .rel-menos { color:var(--verde); } .rel-igual { color:var(--muted); }
  .rel-cats .rel-mais, .rel-nums div:nth-child(1) .rel-mais { color:inherit; }
  .txt-pos { color:var(--verde); } .txt-neg { color:var(--coral); }
  .rel-comp { font-size:13.5px; margin:4px 0 10px; color:var(--muted); } .rel-comp b { color:var(--text); }
  .rel-saude { display:flex; align-items:baseline; gap:8px; padding:10px 14px; border-radius:14px; border:1px solid var(--line-2); margin-bottom:6px; }
  .rel-saude span { flex:1; font-size:13.5px; color:var(--muted); } .rel-saude b { font-size:20px; } .rel-saude b small { font-size:12px; color:var(--muted); } .rel-saude em { font-style:normal; font-weight:700; font-size:13px; }
  .rel-h { font-size:12px; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); margin:16px 0 8px; font-weight:700; }
  .rel-dicas, .rel-cats, .rel-maiores { list-style:none; margin:0; padding:0; display:grid; gap:8px; }
  .rel-dicas li { display:flex; gap:10px; padding:10px 12px; border-radius:14px; background:var(--surface-2); }
  .rel-dicas li > i { font-size:18px; flex:none; color:var(--text); margin-top:1px; }
  .rel-dicas li.av-d-alerta > i { color:var(--coral); } .rel-dicas li.av-d-positivo > i { color:var(--verde); }
  .rel-dicas b { display:block; font-size:14px; } .rel-dicas span { display:block; font-size:13px; color:var(--muted); }
  .rel-cats li { display:flex; gap:10px; align-items:center; } .rel-cats .ic { width:34px; height:34px; border-radius:11px; font-size:15px; flex:none; }
  .rel-cat { flex:1; min-width:0; } .rel-cat > div { display:flex; justify-content:space-between; gap:8px; font-size:13.5px; }
  .rel-cat > div span { color:var(--muted); white-space:nowrap; }
  .rel-barra { display:block; height:6px; border-radius:6px; background:var(--surface-2); margin-top:5px; overflow:hidden; }
  .rel-barra i { display:block; height:100%; border-radius:6px; }
  .rel-maiores li { display:flex; justify-content:space-between; gap:10px; align-items:center; font-size:14px; }
  .rel-maiores span { display:block; font-size:12.5px; color:var(--muted); }
  .rel-agora { margin-top:16px; background:var(--surface-2); } .rel-agora > i { color:var(--text); }
  `;
  document.head.appendChild(css);
})(window);
