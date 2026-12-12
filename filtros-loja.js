/*
 * filtros-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Mais filtros na aba Extrato: forma de pagamento (inclui "Cartão de crédito",
 * todos os cartões juntos) e categoria. Os totais do topo acompanham o filtro.
 * Funciona filtrando o que a tela recebe, sem mudar a tela original.
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P || !P.views || !P.views.lancamentos) return;

  const FORMAS = [['credito', 'Cartão de crédito'], ['pix', 'Pix'], ['debito', 'Débito'], ['dinheiro', 'Dinheiro'],
    ['boleto', 'Boleto'], ['transferencia', 'Transferência']];
  const extra = { forma: '', categoria: '' };
  const ativo = () => !!(extra.forma || extra.categoria);

  const ehCartao = id => { const c = P.conta(id); return !!(c && c.tipo === 'credito'); };
  /** "Cartão de crédito" = lançado num cartão cadastrado ou com forma de pagamento crédito. */
  function passa(l) {
    if (extra.categoria && l.categoriaId !== extra.categoria) return false;
    if (extra.forma === 'credito') return ehCartao(l.contaId) || l.formaPagamento === 'credito';
    if (extra.forma) return l.formaPagamento === extra.forma && !ehCartao(l.contaId);
    return true;
  }
  function passaTransf(t) {
    if (extra.categoria) return false;
    if (extra.forma === 'credito') return t.tipo === 'fatura' || ehCartao(t.origemId) || ehCartao(t.destinoId);
    if (extra.forma) return extra.forma === 'transferencia';
    return true;
  }

  // Filtra o que a aba Extrato recebe (lista, totais e grupos por dia ficam coerentes).
  const apiOriginal = P.api;
  P.api = async function (acao, dados) {
    const r = await apiOriginal.apply(this, arguments);
    if (!ativo() || P.estado.view !== 'lancamentos' || !Array.isArray(r)) return r;
    if (acao === 'lancamentos.listar') return r.filter(passa);
    if (acao === 'contas.transferenciasMes') return r.filter(passaTransf);
    return r;
  };

  const renderOriginal = P.views.lancamentos.render;
  P.views.lancamentos.render = async function (el) {
    const r = await renderOriginal.apply(this, arguments);
    try { desenharFiltros(el); } catch (e) { console.error('[Prumo]', e); }
    return r;
  };

  function desenharFiltros(el) {
    const chips = el.querySelector('#lFiltros');
    if (!chips || el.querySelector('#lMais')) return;
    const cats = P.estado.categorias.filter(c => c.ativo !== false || c.id === extra.categoria);
    const grupo = (tipo, rot) => {
      const l = cats.filter(c => c.tipo === tipo);
      return l.length ? `<optgroup label="${rot}">${l.map(c => `<option value="${c.id}" ${extra.categoria === c.id ? 'selected' : ''}>${UI.esc(c.nome)}</option>`).join('')}</optgroup>` : '';
    };
    const box = document.createElement('div');
    box.id = 'lMais'; box.className = 'row g-2 mb-2';
    box.innerHTML = `
      <div class="col-6 col-lg-3"><select id="lForma" class="form-select" style="min-width:0" aria-label="Forma de pagamento">
        <option value="">Todas as formas</option>
        ${FORMAS.map(([v, t]) => `<option value="${v}" ${extra.forma === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select></div>
      <div class="col-6 col-lg-3"><select id="lCat" class="form-select" style="min-width:0" aria-label="Categoria">
        <option value="">Todas as categorias</option>${grupo('despesa', 'Despesas')}${grupo('receita', 'Receitas')}
      </select></div>`;
    chips.parentNode.insertBefore(box, chips);
    const mudar = () => { extra.forma = box.querySelector('#lForma').value; extra.categoria = box.querySelector('#lCat').value; P.recarregar(); };
    box.querySelector('#lForma').onchange = mudar;
    box.querySelector('#lCat').onchange = mudar;
    if (ativo()) {
      const aviso = document.createElement('div');
      aviso.className = 'd-flex align-items-center gap-2 mb-2 text-muted'; aviso.style.fontSize = '12.5px';
      const partes = [extra.forma ? (FORMAS.find(f => f[0] === extra.forma) || [, ''])[1] : '', extra.categoria ? P.cat(extra.categoria).nome : ''].filter(Boolean);
      aviso.innerHTML = '<span class="flex-fill text-truncate"><i class="bi bi-funnel"></i> Totais e lista filtrados: ' + UI.esc(partes.join(' · ')) + '</span>' +
        '<button class="chip on" id="lLimpar" type="button"><i class="bi bi-x-lg"></i> Limpar</button>';
      box.after(aviso);
      aviso.querySelector('#lLimpar').onclick = () => { extra.forma = ''; extra.categoria = ''; P.recarregar(); };
    }
  }

  G.PrumoFiltros = { extra, passa, passaTransf };
})(window);
