/*
 * compacto-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Visual mais compacto:
 *  - menu lateral: "Novo lançamento" e o microfone na mesma linha; itens mais próximos;
 *  - cartões das contas (aba Contas): menos espaço, mais contas por linha.
 */
(function (G) {
  'use strict';
  const P = G.Prumo;

  const css = document.createElement('style');
  css.textContent = `
  @media (min-width: 992px) {
    .side { padding: 16px 14px; }
    .side-brand { padding: 2px 10px 14px; }
    .side-acoes { display: flex; gap: 8px; margin-bottom: 12px; }
    .side-acoes .side-novo { margin: 0; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      font-size: 14px; padding-left: 8px; padding-right: 8px; display: flex; align-items: center; justify-content: center; gap: 5px; }
    .side-acoes .side-novo i { flex: none; }
    .side-acoes [data-acao="voz"] { flex: none; width: 42px; margin: 0 !important; padding: 0; display: grid; place-items: center; font-size: 17px; }
    .side-nav { gap: 2px; }
    .side-link { padding: 8px 12px; }
    .side-rodape { gap: 2px; padding-top: 8px; }
  }
  .grid-auto.contas-compacto { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
  .conta-card { padding: 12px 14px; }
  .conta-card .ic { width: 36px; height: 36px; border-radius: 12px; font-size: 16px; }
  .conta-card .gap-3 { gap: 10px !important; }
  .conta-card .stat-valor { font-size: 21px; margin-top: 8px !important; }
  .conta-card .stat-valor + .text-muted { font-size: 12px !important; }
  .conta-card .d-flex.gap-2.mt-3 { margin-top: 10px !important; gap: 6px !important; }
  .conta-card .btn-sm { padding: 4px 8px; font-size: 12.5px; min-height: 0; }
  .conta-card .btn-icone { width: 34px; height: 34px; }`;
  document.head.appendChild(css);

  // Menu lateral: junta "Novo lançamento" e "Lançar por voz" numa linha
  function juntarBotoes() {
    const novo = document.querySelector('.side .side-novo');
    if (!novo || novo.parentNode.classList.contains('side-acoes')) return !!novo;
    const voz = novo.nextElementSibling && novo.nextElementSibling.matches('[data-acao="voz"]') ? novo.nextElementSibling : null;
    if (!voz) return false;
    const linha = document.createElement('div');
    linha.className = 'side-acoes';
    novo.parentNode.insertBefore(linha, novo);
    linha.appendChild(novo); linha.appendChild(voz);
    voz.className = 'btn btn-suave';
    voz.innerHTML = '<i class="bi bi-mic"></i>';
    voz.title = 'Lançar por voz'; voz.setAttribute('aria-label', 'Lançar por voz');
    voz.removeAttribute('style');
    return true;
  }
  if (!juntarBotoes()) { let n = 0; const t = setInterval(() => { if (juntarBotoes() || ++n > 40) clearInterval(t); }, 250); }

  // Aba Contas: grade mais densa e texto mais curto
  if (P && P.views && P.views.contas) {
    const original = P.views.contas.render;
    P.views.contas.render = async function (el) {
      const r = await original.apply(this, arguments);
      try {
        el.querySelectorAll('.conta-card').forEach(card => {
          card.parentNode.classList.add('contas-compacto');
          const prev = card.querySelector('.stat-valor + .text-muted');
          if (prev) prev.textContent = prev.textContent.replace('Previsto até o fim do mês:', 'Fim do mês:');
        });
      } catch (e) { console.error('[Prumo]', e); }
      return r;
    };
  }
})(window);
