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

  const alvo = document.getElementById('sheetConteudo');
  if (alvo) new MutationObserver(() => { try { melhorarFormulario(alvo); melhorarFatura(alvo); } catch (e) { console.error('[Prumo]', e); } })
    .observe(alvo, { childList: true, subtree: true });

  // ---------- Aba Contas: "Melhor dia de compra 12 · vence dia 22" ----------
  const v = P.views.contas;
  if (v) {
    const original = v.render;
    v.render = async function (el) {
      const r = await original.apply(this, arguments);
      el.querySelectorAll('.cv-sub').forEach(s => { s.textContent = s.textContent.replace(/^Fecha dia (\d+) · vence dia (\d+)$/, 'Melhor dia de compra $1 · vence dia $2'); });
      return r;
    };
  }
})(window);
