/*
 * fixos-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Fixa mensal "Sem data para acabar (até eu cancelar)": o app mantém sempre os próximos
 * 12 meses lançados e cria os seguintes sozinho. Para cancelar, exclua as cobranças futuras.
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P) return;

  function melhorar(box) {
    const rec = box.querySelector('#fRecBox');
    if (!rec || rec.dataset.semFim) return;
    rec.dataset.semFim = '1';
    const passo = rec.querySelector('.stepper') && rec.querySelector('.stepper').parentNode;
    const prev = box.querySelector('#fPrevRec');
    const linha = document.createElement('div');
    linha.className = 'form-switch d-flex align-items-center gap-2 mt-3 ps-0';
    linha.innerHTML = '<input class="form-check-input m-0 flex-shrink-0" type="checkbox" role="switch" id="fSemFim">' +
      '<label class="form-check-label" for="fSemFim" style="font-size:14px;font-weight:600">Sem data para acabar (até eu cancelar)</label>';
    rec.insertBefore(linha, rec.firstChild);
    const aviso = document.createElement('div');
    aviso.className = 'prev-box mt-2'; aviso.id = 'fSemFimAviso'; aviso.hidden = true;
    aviso.style.cssText = 'font-size:13px;padding:10px 12px;border-radius:12px;background:var(--lima-soft,rgba(200,240,49,.18))';
    aviso.innerHTML = '<b>Cobra todo mês, sem data para acabar.</b><br><span class="text-muted">O Prumo mantém os próximos 12 meses lançados e cria os seguintes sozinho. ' +
      'No cartão, só ocupa o limite no dia de cada cobrança. Para cancelar, exclua a cobrança escolhendo "este e os próximos".</span>';
    rec.appendChild(aviso);
    const chave = linha.querySelector('#fSemFim');
    chave.addEventListener('change', () => {
      const on = chave.checked;
      if (passo) passo.hidden = on;
      if (prev) prev.hidden = on;
      aviso.hidden = !on;
    });
  }

  // Marca o lançamento como "sem fim" no envio
  const apiOriginal = P.api;
  P.api = function (acao, dados) {
    if (acao === 'lancamentos.criar' && dados && dados.modo === 'recorrente') {
      const ch = document.getElementById('fSemFim');
      if (ch && ch.checked) dados = Object.assign({}, dados, { semFim: true });
    }
    return apiOriginal.call(this, acao, dados);
  };

  const alvo = document.getElementById('sheetConteudo');
  if (alvo) new MutationObserver(() => { try { melhorar(alvo); } catch (e) { console.error('[Prumo]', e); } })
    .observe(alvo, { childList: true, subtree: true });

  // Ao entrar (e a cada 6 horas com o app aberto), cria os meses que faltam
  let ultima = 0;
  async function estender() {
    if (!P.estado || !P.estado.token || Date.now() - ultima < 6 * 3600e3) return;
    ultima = Date.now();
    try { const r = await P.api('semFim.estender'); if (r && r.criados && P.recarregar) P.recarregar(); }
    catch (e) { ultima = 0; }
  }
  setInterval(estender, 5000);

  G.PrumoFixos = { estender };
})(window);
