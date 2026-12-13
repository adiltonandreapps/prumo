/*
 * cartao-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Fatura do cartão na "língua do banco":
 *  - no cadastro, "Melhor dia de compra" + o período da fatura calculado na hora
 *    (ex.: "Fatura que vence 22/12: compras de 12/11 a 11/12"), para conferir com o app do banco;
 *  - na fatura, "compras de 12/11 a 11/12" no lugar de "fecha 12/12".
 * A regra do app não muda: compras a partir do melhor dia de compra vão para a próxima fatura.
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P || !P.views) return;

  const dois = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate());
  const curta = s => s.slice(8, 10) + '/' + s.slice(5, 7);
  const menosUmDia = s => { const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); d.setDate(d.getDate() - 1); return iso(d); };
  const mesMais = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1); return iso(d).slice(0, 7); };

  /** Período de compras e vencimento da fatura "mes" (mês do vencimento), pela mesma regra do servidor. */
  function periodo(cartao, mes) {
    const atual = Contas.datasFatura(cartao, mes), antes = Contas.datasFatura(cartao, mesMais(mes, -1));
    return { de: antes.fechamento, ate: menosUmDia(atual.fechamento), vence: atual.vencimento, proxima: atual.fechamento };
  }

  // ---------- Cadastro / edição do cartão ----------
  function melhorarFormulario(box) {
    const fech = box.querySelector('#kFech'), venc = box.querySelector('#kVenc');
    if (!fech || fech.dataset.lojaOk) return;
    fech.dataset.lojaOk = '1';
    const rot = fech.parentNode.querySelector('.lbl');
    if (rot) rot.textContent = 'Melhor dia de compra';
    fech.placeholder = 'Ex.: 12';
    fech.setAttribute('aria-describedby', 'kRegra');
    const ajuda = document.createElement('div');
    ajuda.id = 'kRegra'; ajuda.className = 'text-muted mt-1 mb-2'; ajuda.style.fontSize = '12.5px';
    fech.closest('.row').after(ajuda);
    const pintar = () => {
      const f = Number(fech.value), v = Number(venc.value);
      if (!(f >= 1 && f <= 31 && v >= 1 && v <= 31) || f === v) {
        ajuda.innerHTML = '<i class="bi bi-info-circle"></i> No app do banco, procure <b>"Melhor dia de compra"</b> (ou o dia seguinte ao fim do período da fatura). Compras a partir desse dia entram na próxima fatura.';
        return;
      }
      const c = { diaFechamento: f, diaVencimento: v };
      const hoje = iso(new Date());
      const mes = Contas.faturaMes(hoje, c);
      const p = periodo(c, mes), q = periodo(c, mesMais(mes, 1));
      ajuda.innerHTML = `<i class="bi bi-check2-circle text-success"></i> Fatura que vence <b>${curta(p.vence)}</b>: compras de <b>${curta(p.de)} a ${curta(p.ate)}</b>.<br>
        Compras a partir de <b>${curta(p.proxima)}</b> vão para a fatura que vence ${curta(q.vence)}.<br>
        <span>Confira se o período bate com o da fatura no app do banco.</span>`;
    };
    fech.addEventListener('input', pintar); venc.addEventListener('input', pintar);
    pintar();
  }

  // ---------- Detalhe da fatura: "compras de 12/11 a 11/12" ----------
  function melhorarFatura(box) {
    box.querySelectorAll('.text-muted').forEach(el => {
      if (el.dataset.lojaOk) return;
      const m = el.textContent.match(/^fecha (\d{2})\/(\d{2}) · vence (\d{2})\/(\d{2})$/);
      if (!m) return;
      el.dataset.lojaOk = '1';
      const ano = new Date().getFullYear();
      let fechIso = ano + '-' + m[2] + '-' + m[1];
      if (Number(m[2]) < Number(m[4]) - 6) fechIso = (ano + 1) + '-' + m[2] + '-' + m[1];   // virada de ano
      const ate = menosUmDia(fechIso);
      const d = new Date(+fechIso.slice(0, 4), +fechIso.slice(5, 7) - 2, +fechIso.slice(8, 10));
      el.textContent = `compras de ${curta(iso(d))} a ${curta(ate)} · vence ${m[3]}/${m[4]}`;
    });
  }

  // Guarda a última fatura aberta (cartão e mês) para o botão Baixar
  let ultima = null;
  const apiOriginal = P.api;
  P.api = async function (acao, dados) {
    const r = await apiOriginal.apply(this, arguments);
    if (acao === 'contas.fatura' && r && r.mes) ultima = { contaId: (dados || {}).contaId, mes: r.mes, vencimento: r.vencimento, pago: r.pago, nome: (r.cartao || {}).nome || '' };
    return r;
  };
  function botaoBaixarFatura(box) {
    if (!ultima || !G.PrumoExtrato || box.querySelector('[data-baixar-fatura]')) return;
    const cab = box.querySelector('.detalhe-valor');
    if (!cab || !box.querySelector('[data-m]')) return;
    const c = { diaFechamento: (P.conta(ultima.contaId) || {}).diaFechamento, diaVencimento: (P.conta(ultima.contaId) || {}).diaVencimento };
    const p = periodo(c, ultima.mes);
    const fat = { contaId: ultima.contaId, mes: ultima.mes, de: p.de, ate: p.ate, vence: ultima.vencimento, pago: ultima.pago,
      nomeArq: String(ultima.nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() };
    const linha = document.createElement('div');
    linha.className = 'd-flex justify-content-center gap-2 mt-2'; linha.dataset.baixarFatura = '1';
    linha.innerHTML = '<span class="text-muted align-self-center" style="font-size:12.5px"><i class="bi bi-download"></i> Baixar fatura:</span>' +
      ['pdf', 'xlsx', 'csv'].map(x => `<button type="button" class="chip" data-fmt="${x}">${x === 'xlsx' ? 'Excel' : x.toUpperCase()}</button>`).join('');
    cab.parentNode.appendChild(linha);
    linha.addEventListener('click', async e => {
      const b = e.target.closest('[data-fmt]'); if (!b) return;
      b.disabled = true;
      try { await G.PrumoExtrato.baixarFatura(fat, b.dataset.fmt, false); }
      catch (err) { if (err && err.name !== 'AbortError') UI.toast(err.message || 'Não foi possível gerar o arquivo.', 'erro'); }
      finally { b.disabled = false; }
    });
  }

  const alvo = document.getElementById('sheetConteudo');
  if (alvo) new MutationObserver(() => { try { melhorarFormulario(alvo); melhorarFatura(alvo); botaoBaixarFatura(alvo); } catch (e) { console.error('[Prumo]', e); } })
    .observe(alvo, { childList: true, subtree: true });

  // ---------- Cartão: linha "Próxima fatura" ----------
  const estilo = document.createElement('style');
  estilo.textContent = `.cv-prox{display:flex;align-items:center;gap:6px;width:100%;margin-top:8px;padding:7px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.28);
      background:rgba(255,255,255,.12);color:inherit;font:inherit;font-size:13px;text-align:left}
    .cv-prox:hover{background:rgba(255,255,255,.2)} .cv-prox b{margin-left:auto;font-weight:800;white-space:nowrap} .cv-prox span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .cartao-vis .cv-sub.d-flex{display:flex !important;justify-content:space-between;flex-wrap:wrap;column-gap:14px !important}`;
  document.head.appendChild(estilo);
  function proximaFatura(el) {
    const lancs = Lancamentos.repo().todos(), transfs = Transferencias.repo().todos();
    el.querySelectorAll('.cartao-vis').forEach(card => {
      const b = card.querySelector('[data-fatura]');
      if (!b || card.querySelector('.cv-prox')) return;
      const conta = Contas.repo().porId(b.dataset.fatura);
      if (!conta) return;
      const mes = mesMais(b.dataset.mes, 1);
      const f = Contas.fatura(conta, mes, lancs, transfs);
      const linha = document.createElement('button');
      linha.type = 'button'; linha.className = 'cv-prox';
      linha.setAttribute('aria-label', 'Ver a próxima fatura, de ' + UI.nomeMes(mes));
      linha.innerHTML = `<i class="bi bi-calendar-event"></i><span>Próxima: ${UI.nomeMes(mes).slice(0, 3)} · vence ${curta(f.vencimento)}</span><b>${UI.moeda(f.total)}</b><i class="bi bi-chevron-right"></i>`;
      linha.onclick = () => P.contasUI.verFatura(conta.id, mes);
      const valor = card.querySelector('.cv-valor');
      (valor ? valor.parentNode : b.parentNode).after(linha);
    });
  }

  // ---------- Aba Contas: "Melhor dia de compra 12 · vence dia 22" ----------
  const v = P.views.contas;
  if (v) {
    const original = v.render;
    v.render = async function (el) {
      const r = await original.apply(this, arguments);
      el.querySelectorAll('.cv-sub').forEach(s => {
        const m = s.children.length === 0 && s.textContent.match(/^Fecha dia (\d+) · vence dia (\d+)$/);
        if (m) s.textContent = 'Melhor dia de compra ' + m[1] + ' · vence dia ' + m[2];
      });
      try { proximaFatura(el); } catch (e) { console.error('[Prumo]', e); }
      return r;
    };
  }
})(window);
