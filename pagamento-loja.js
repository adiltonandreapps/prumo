/*
 * pagamento-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * "Data do pagamento" no formulário de lançamento: quando a situação é "Pago",
 * aparece o campo para informar o dia em que a conta foi paga (ex.: paga antes do
 * vencimento). A data de vencimento continua a mesma; o dia pago fica em "Pago em".
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P) return;

  const conhecidos = {};          // id → lançamento (vindo das listagens)
  let ultimoId = null;            // último item tocado na lista
  const hoje = () => (P.hoje ? P.hoje() : new Date().toISOString().slice(0, 10));
  const dm = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';

  document.addEventListener('click', e => {
    const it = e.target.closest && e.target.closest('[data-id]');
    if (it) ultimoId = it.dataset.id;
  }, true);

  function itemEditado(box) {
    const titulo = document.querySelector('#sheetConteudo .modal-title');
    const l = ultimoId && conhecidos[ultimoId];
    if (!l) return null;
    const d = box.querySelector('#fData');
    if (titulo && !/editar/i.test(titulo.textContent)) return null;
    return d && (d.defaultValue === l.data || d.defaultValue === l.vencimento) ? l : null;
  }

  function melhorar(box) {
    const linha = box.querySelector('#fDataStatus');
    if (!linha || linha.dataset.pagoEm) return;
    linha.dataset.pagoEm = '1';
    const fData = box.querySelector('#fData'), seg = box.querySelector('#fStatus'), sBox = box.querySelector('#fStatusBox');
    const receita = () => ((box.querySelector('#fDataLbl') || {}).textContent || '').trim() === 'Data';
    const ver = (el, on) => { if (el.hidden === !on) return; el.hidden = !on; };
    const txt = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    const l = itemEditado(box);
    if (l && l.vencimento) { fData.value = l.vencimento; fData.defaultValue = l.vencimento; fData.dispatchEvent(new Event('change')); }

    const area = document.createElement('div');
    area.id = 'fPagoBox'; area.hidden = true;
    area.innerHTML = '<label class="lbl" id="fPagoLbl">Data do pagamento</label>' +
      '<input type="date" id="fPagoEm" class="form-control">' +
      '<div class="text-muted mt-1" id="fPagoDica" style="font-size:12.5px" hidden></div>';
    linha.parentNode.insertBefore(area, linha.nextSibling);
    const campo = area.querySelector('#fPagoEm'), dica = area.querySelector('#fPagoDica');
    campo.max = hoje();
    let tocado = false;
    if (l && l.pagoEm) { campo.value = String(l.pagoEm).slice(0, 10); tocado = true; }

    const padrao = () => { const d = fData.value || hoje(); return d < hoje() ? d : hoje(); };
    const atualizar = () => {
      const pago = seg && (seg.querySelector('button.on') || {}).dataset && seg.querySelector('button.on').dataset.v === 'pago';
      const mostrar = !!pago && !(sBox && sBox.hidden);
      ver(area, mostrar);
      const R = receita();
      txt(area.querySelector('#fPagoLbl'), R ? 'Data do recebimento' : 'Data do pagamento');
      if (mostrar && !tocado) campo.value = padrao();
      const v = campo.value, venc = fData.value;
      if (mostrar && v && venc && v !== venc && !R) {
        const dias = Math.round((new Date(venc) - new Date(v)) / 864e5);
        txt(dica, dias > 0 ? 'Paga ' + dias + (dias === 1 ? ' dia' : ' dias') + ' antes do vencimento (' + dm(venc) + ').'
          : 'Paga ' + (-dias) + (dias === -1 ? ' dia' : ' dias') + ' depois do vencimento (' + dm(venc) + ').');
        ver(dica, true);
      } else ver(dica, false);
    };
    campo.addEventListener('change', () => { tocado = !!campo.value; atualizar(); });
    fData.addEventListener('change', () => setTimeout(atualizar, 0));
    new MutationObserver(atualizar).observe(box, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    atualizar();
  }

  const apiOriginal = P.api;
  P.api = async function (acao, dados) {
    if ((acao === 'lancamentos.criar' || acao === 'lancamentos.atualizar') && dados) {
      const area = document.getElementById('fPagoBox'), campo = document.getElementById('fPagoEm');
      if (area && !area.hidden && campo && campo.value) {
        if (campo.value > hoje()) throw new Error('A data do pagamento não pode ser depois de hoje.');
        dados = Object.assign({}, dados, { pagoEm: campo.value });
      }
    }
    if (acao === 'lancamentos.atualizar' && dados && dados.id && conhecidos[dados.id] && conhecidos[dados.id].vencimento &&
        dados.data === conhecidos[dados.id].data) dados = Object.assign({}, dados, { data: conhecidos[dados.id].vencimento });
    const r = await apiOriginal.call(this, acao, dados);
    if (acao === 'lancamentos.listar' && Array.isArray(r)) r.forEach(l => { conhecidos[l.id] = l; });
    return r;
  };

  // Extrato: conta paga aparece no dia do pagamento; mostra o vencimento original
  function marcarLista() {
    document.querySelectorAll('#lLista .item[data-id]').forEach(it => {
      const l = conhecidos[it.dataset.id];
      if (!l || !l.vencimento || it.querySelector('.tag-venc')) return;
      const sub = it.querySelector('.item-sub'); if (!sub) return;
      const t = document.createElement('span');
      t.className = 'tag tag-venc'; t.textContent = 'venc. ' + dm(l.vencimento).slice(0, 5);
      sub.appendChild(document.createTextNode(' ')); sub.appendChild(t);
    });
  }
  function ajustarDetalhes(box) {
    const tit = box.querySelector('.modal-title');
    if (!tit || tit.textContent.trim() !== 'Detalhes') return;
    const l = ultimoId && conhecidos[ultimoId];
    if (!l || !l.vencimento) return;
    box.querySelectorAll('.detalhe-lista li').forEach(li => {
      const sp = li.querySelector('span'), b = li.querySelector('b');
      if (sp && b && sp.textContent.trim() === 'Vencimento' && b.dataset.venc !== '1') { b.textContent = dm(l.vencimento); b.dataset.venc = '1'; }
    });
  }
  let agendado = false;
  new MutationObserver(() => {
    if (agendado) return; agendado = true;
    requestAnimationFrame(() => { agendado = false; try { marcarLista(); } catch (e) { console.error('[Prumo]', e); } });
  }).observe(document.body, { childList: true, subtree: true });

  const alvo = document.getElementById('sheetConteudo');
  if (alvo) new MutationObserver(() => { try { melhorar(alvo); ajustarDetalhes(alvo); } catch (e) { console.error('[Prumo]', e); } })
    .observe(alvo, { childList: true, subtree: true });
})(window);
