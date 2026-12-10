/*
 * extras-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 * Ajustes de tela só da versão loja, aplicados por fora (o código original não muda).
 */
(function () {
  'use strict';
  const P = window.Prumo, D = window.PrumoDados;

  // ---------------- Ajustes: conta Google no lugar do e-mail automático ----------------
  const v = P.views.ajustes;
  if (v) {
    const original = v.render;
    v.render = async function (el) {
      await original.call(this, el);
      // E-mail automático e gatilho diário precisam do servidor do Google: na versão loja, os avisos são gerados ao abrir o app.
      // (escondidos, não removidos: os botões de salvar ainda leem esses campos)
      ['#aEmailAtivo', '#aGatilho'].forEach(q => { const x = el.querySelector(q); const linha = x && (x.closest('.ajuste') || x); if (linha) linha.hidden = true; });
      const selo = Array.from(el.querySelectorAll('.selo')).find(s => /Automático/.test(s.textContent)); if (selo) selo.hidden = true;
      const email = el.querySelector('#aEmail'); if (email) { email.hidden = true; if (email.previousElementSibling) email.previousElementSibling.hidden = true; }
      const sobre = el.querySelector('[data-nav="sobre"]');
      const bloco = document.createElement('section');
      bloco.className = 'painel';
      bloco.innerHTML = `<div class="painel-cab"><h3><i class="bi bi-google"></i> Conta Google</h3></div>
        <div class="ajuste"><div><b>${UI.esc(D.email || 'Conectado')}</b><small>Seus dados ficam na planilha "Prumo – Finanças" do seu Google Drive</small></div>
          <button class="btn btn-suave" id="lojaSairGoogle"><i class="bi bi-box-arrow-right"></i> Sair</button></div>
        <div class="ajuste"><div><b>Política de privacidade e termos</b><small>Como seus dados são tratados</small></div>
          <a class="btn btn-suave" href="politica.html" target="_blank" rel="noopener">Ler</a></div>`;
      const alvo = sobre ? sobre.closest('section') : null;
      if (alvo) alvo.parentNode.insertBefore(bloco, alvo); else el.appendChild(bloco);
      bloco.querySelector('#lojaSairGoogle').onclick = async () => {
        if (!(await UI.confirmar({ titulo: 'Sair da conta Google?', texto: 'O app fecha neste aparelho. Seus dados continuam na sua planilha e voltam quando você entrar de novo.', ok: 'Sair' }))) return;
        try { await window.Loja.salvar(); } catch (e) { }
        window.Loja.sairDoGoogle();
      };
    };
  }

  // ---------------- Instalação de verdade (Android/Chrome) ----------------
  let convite = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; });
  window.addEventListener('appinstalled', () => { P.store.set('instalado', '1'); UI.toast('Prumo instalado!'); });
  const jaInstalado = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if (jaInstalado()) P.store.set('instalado', '1');
  if (P.instalar) {
    const mostrarOriginal = P.instalar.mostrar;
    P.instalar.mostrar = async function () {
      if (jaInstalado()) return UI.toast('O Prumo já está instalado neste aparelho.');
      if (convite) {
        convite.prompt();
        const r = await convite.userChoice.catch(() => null);
        convite = null;
        if (r && r.outcome === 'accepted') P.store.set('instalado', '1');
        return;
      }
      mostrarOriginal();   // iPhone e navegadores sem convite: mostra o passo a passo
    };
  }

  // ---------------- Funciona sem internet (tela) e abre mais rápido ----------------
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  }
})();
