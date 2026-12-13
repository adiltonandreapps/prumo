/*
 * sugestoes-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Sugestões ao digitar a descrição de um lançamento: mostra as descrições já usadas
 * (mais frequentes e recentes primeiro). Ao escolher uma, se a categoria ainda não foi
 * marcada, marca a categoria usada da última vez com essa descrição.
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P) return;

  const IGNORAR = /^(saldo anterior da fatura|ajuste de saldo|saldo inicial)/i;
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

  const css = document.createElement('style');
  css.textContent = `
    .sug-caixa{position:relative}
    .sug-lista{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:30;background:var(--surface,#fff);color:var(--text,inherit);border:1px solid var(--line,rgba(0,0,0,.12));
      border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.18);overflow:hidden;max-height:264px;overflow-y:auto}
    .sug-item{display:flex;align-items:center;gap:10px;width:100%;padding:9px 12px;border:0;background:none;text-align:left;color:inherit;font:inherit}
    .sug-item:hover,.sug-item.on{background:rgba(127,127,127,.12)}
    .sug-item b{font-weight:600}
    .sug-item small{display:block;opacity:.65;font-size:12px}
    .sug-item .sug-txt{min-width:0;flex:1}
    .sug-item .sug-txt span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
  document.head.appendChild(css);

  /** Descrições já usadas, com quantas vezes, a data mais recente e a última categoria. */
  function historico() {
    const mapa = {};
    Lancamentos.repo().todos().forEach(l => {
      const d = String(l.descricao || '').trim();
      if (!d || IGNORAR.test(d)) return;
      const k = norm(d);
      const quando = String(l.criadoEm || l.data || '');
      const e = mapa[k] || (mapa[k] = { texto: d, vezes: 0, quando: '', categoriaId: '' });
      e.vezes++;
      if (quando >= e.quando) { e.quando = quando; e.texto = d; e.categoriaId = l.categoriaId; }
    });
    return Object.values(mapa);
  }

  function ligar(input, box) {
    input.dataset.sug = '1';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    const caixa = document.createElement('div');
    caixa.className = 'sug-caixa';
    input.parentNode.insertBefore(caixa, input);
    caixa.appendChild(input);
    const lista = document.createElement('div');
    lista.className = 'sug-lista'; lista.id = 'fDescSug'; lista.setAttribute('role', 'listbox'); lista.hidden = true;
    caixa.appendChild(lista);
    input.setAttribute('aria-controls', lista.id);

    let dados = null, itens = [], ativo = -1;
    const catsVisiveis = () => new Set(Array.from(box.querySelectorAll('#fCats [data-c]')).map(b => b.dataset.c));
    const fechar = () => { lista.hidden = true; ativo = -1; input.setAttribute('aria-expanded', 'false'); };

    function mostrar() {
      if (!dados) { try { dados = historico(); } catch (e) { dados = []; } }
      const q = norm(input.value), cats = catsVisiveis();
      const doTipo = dados.filter(e => !cats.size || cats.has(e.categoriaId));
      const pont = e => e.vezes * 2 + (e.quando ? Date.parse(e.quando.slice(0, 10)) / 864e5 / 30 : 0);
      itens = doTipo
        .filter(e => !q || norm(e.texto).includes(q))
        .filter(e => norm(e.texto) !== q)
        .sort((a, b) => {
          const ia = norm(a.texto).startsWith(q) ? 0 : 1, ib = norm(b.texto).startsWith(q) ? 0 : 1;
          return ia - ib || pont(b) - pont(a);
        })
        .slice(0, 6);
      if (!itens.length) return fechar();
      lista.innerHTML = itens.map((e, i) => {
        const c = P.cat(e.categoriaId) || {};
        return `<button type="button" class="sug-item" role="option" id="fDescSug${i}" data-i="${i}">
          ${c.id ? UI.ic(c, 'sm') : '<i class="bi bi-clock-history"></i>'}
          <span class="sug-txt"><span><b>${UI.esc(e.texto)}</b></span><small>${UI.esc(c.nome || '')}${e.vezes > 1 ? ' · ' + e.vezes + ' vezes' : ''}</small></span></button>`;
      }).join('');
      ativo = -1; lista.hidden = false; input.setAttribute('aria-expanded', 'true');
    }

    function escolher(i) {
      const e = itens[i]; if (!e) return;
      input.value = e.texto;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (!box.querySelector('#fCats .cat-btn.on')) {
        const b = box.querySelector(`#fCats [data-c="${e.categoriaId}"]`);
        if (b) b.click();
      }
      fechar();
    }

    input.addEventListener('focus', mostrar);
    input.addEventListener('input', e => { if (e.isTrusted) mostrar(); });
    input.addEventListener('blur', () => setTimeout(fechar, 150));
    input.addEventListener('keydown', e => {
      if (lista.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        ativo = (ativo + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length;
        lista.querySelectorAll('.sug-item').forEach((b, i) => b.classList.toggle('on', i === ativo));
        input.setAttribute('aria-activedescendant', 'fDescSug' + ativo);
      } else if (e.key === 'Enter' && ativo >= 0) { e.preventDefault(); escolher(ativo); }
      else if (e.key === 'Escape') { e.stopPropagation(); fechar(); }
    });
    lista.addEventListener('mousedown', e => e.preventDefault());   // não tira o foco antes do clique
    lista.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) escolher(Number(b.dataset.i)); });
    // Trocar Despesa/Receita muda as categorias: recalcula as sugestões
    const tipo = box.querySelector('#fTipo');
    if (tipo) tipo.addEventListener('click', () => { if (!lista.hidden) setTimeout(mostrar, 0); });
  }

  const alvo = document.getElementById('sheetConteudo');
  if (alvo) new MutationObserver(() => {
    const i = alvo.querySelector('#fDesc:not([data-sug])');
    if (i) try { ligar(i, alvo); } catch (e) { console.error('[Prumo]', e); }
  }).observe(alvo, { childList: true, subtree: true });

  G.PrumoSugestoes = { historico };
})(window);
