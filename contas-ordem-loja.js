/*
 * contas-ordem-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Botão "Organizar" (aba Contas e card "Minhas contas" do Início):
 * escolher entre "Minha ordem" (setas para subir/descer) e "Usadas recentemente".
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P || !P.views) return;
  const css = document.createElement('style');
  css.textContent = '#oLista [data-mover]:disabled{opacity:.25;pointer-events:none}';
  document.head.appendChild(css);

  function embrulhar(id, depois) {
    const v = P.views[id];
    if (!v || v._ordemContas) return;
    const original = v.render;
    v.render = async function (el) {
      const r = await original.apply(this, arguments);
      try { depois(el); } catch (e) { console.error('[Prumo]', e); }
      return r;
    };
    v._ordemContas = true;
  }

  // Aba Contas: botão ao lado de "Transferir"
  embrulhar('contas', el => {
    const transf = el.querySelector('#cTransf');
    if (!transf || el.querySelector('[data-organizar]')) return;
    const b = document.createElement('button');
    b.className = 'btn btn-suave'; b.dataset.organizar = '1';
    b.title = 'Organizar contas'; b.setAttribute('aria-label', 'Organizar contas');
    b.innerHTML = '<i class="bi bi-arrow-down-up"></i>';
    b.onclick = abrir;
    transf.parentNode.insertBefore(b, transf);
  });

  // Início: link "Organizar" no card "Minhas contas"
  embrulhar('inicio', el => {
    const h = Array.from(el.querySelectorAll('.painel-cab h3')).find(x => x.textContent.trim() === 'Minhas contas');
    if (!h || h.parentNode.querySelector('[data-organizar]')) return;
    const gerenciar = h.parentNode.querySelector('a');
    const a = document.createElement('a');
    a.href = '#'; a.className = 'btn-link-p me-3'; a.dataset.organizar = '1'; a.textContent = 'Organizar';
    a.onclick = e => { e.preventDefault(); e.stopPropagation(); abrir(); };
    const caixa = document.createElement('div'); caixa.className = 'd-flex align-items-center';
    gerenciar.parentNode.insertBefore(caixa, gerenciar); caixa.appendChild(a); caixa.appendChild(gerenciar);
  });

  async function abrir() {
    let modo = 'manual', guardada = [];
    try { const o = await P.api('ordemContas.obter'); modo = o.modo; guardada = o.ids || []; } catch (e) { return; }
    // Sempre edita a "minha ordem" guardada (no modo recente a tela mostra outra ordem).
    const pos = id => { const i = guardada.indexOf(id); return i < 0 ? 9999 : i; };
    const grupos = {
      contas: P.estado.contas.contas.slice().sort((a, b) => pos(a.id) - pos(b.id)),
      cartoes: P.estado.contas.cartoes.slice().sort((a, b) => pos(a.id) - pos(b.id))
    };
    const linha = (c, i, n, grupo) => `
      <div class="d-flex align-items-center gap-2 py-2 border-bottom" data-id="${c.id}">
        ${UI.ic(c, 'sm')}
        <span class="flex-fill text-truncate" style="font-weight:600">${UI.esc(c.nome)}</span>
        <button type="button" class="btn-icone" data-mover="-1" data-grupo="${grupo}" aria-label="Subir ${UI.esc(c.nome)}" ${i === 0 ? 'disabled' : ''}><i class="bi bi-chevron-up"></i></button>
        <button type="button" class="btn-icone" data-mover="1" data-grupo="${grupo}" aria-label="Descer ${UI.esc(c.nome)}" ${i === n - 1 ? 'disabled' : ''}><i class="bi bi-chevron-down"></i></button>
      </div>`;
    const lista = () => `
      ${grupos.contas.length ? `<div class="eyebrow mt-2">Contas</div>${grupos.contas.map((c, i, a) => linha(c, i, a.length, 'contas')).join('')}` : ''}
      ${grupos.cartoes.length ? `<div class="eyebrow mt-3">Cartões de crédito</div>${grupos.cartoes.map((c, i, a) => linha(c, i, a.length, 'cartoes')).join('')}` : ''}`;
    UI.folha({
      titulo: '<i class="bi bi-arrow-down-up"></i> Organizar contas',
      corpo: `
        <div class="seg mb-2" id="oModo"><button data-v="manual">Minha ordem</button><button data-v="recente">Usadas recentemente</button></div>
        <p class="text-muted mb-2" id="oDica" style="font-size:13px"></p>
        <div id="oLista"></div>`,
      rodape: '<button class="btn btn-prumo btn-lg w-100" id="oOk"><i class="bi bi-check2"></i> Salvar</button>',
      aoAbrir: box => {
        const $ = s => box.querySelector(s);
        const pintar = m => {
          $('#oDica').textContent = m === 'recente'
            ? 'A conta em que você lançou por último aparece primeiro, no Início, na aba Contas e ao lançar. A ordem se ajusta sozinha.'
            : 'Use as setas para escolher a ordem. Ela vale para o Início, a aba Contas e os botões de conta ao lançar.';
          $('#oLista').hidden = m === 'recente';
          if (m !== 'recente') $('#oLista').innerHTML = lista();
        };
        const seg = UI.seg($('#oModo'), modo, m => { modo = m; pintar(m); });
        pintar(modo);
        $('#oLista').addEventListener('click', e => {
          const b = e.target.closest('[data-mover]'); if (!b) return;
          const g = grupos[b.dataset.grupo], id = b.closest('[data-id]').dataset.id;
          const i = g.findIndex(c => c.id === id), j = i + Number(b.dataset.mover);
          if (i < 0 || j < 0 || j >= g.length) return;
          [g[i], g[j]] = [g[j], g[i]];
          $('#oLista').innerHTML = lista();
          const foco = $('#oLista').querySelector(`[data-id="${id}"] [data-mover="${b.dataset.mover}"]:not([disabled])`);
          if (foco) foco.focus();
        });
        $('#oOk').onclick = async ev => {
          const dados = { modo: seg.get() };
          if (dados.modo === 'manual') dados.ids = grupos.contas.concat(grupos.cartoes).map(c => c.id);
          await UI.acao(ev.currentTarget, () => P.api('ordemContas.salvar', dados), 'Ordem das contas salva.');
          UI.fecharFolha();
          await P.carregarContas();
          P.recarregar();
        };
      }
    });
  }

  G.PrumoOrdemContas = { abrir };
})(window);
