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
        <div class="ajuste"><div><b>Importar do Prumo atual</b><small>Traga lançamentos, contas, cartões, categorias, metas e histórico da planilha que você já usa (arquivo .xlsx)</small></div>
          <button class="btn btn-suave" id="lojaImportar"><i class="bi bi-upload"></i> Importar</button>
          <input type="file" id="lojaImportarArq" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div>
        <div class="ajuste"><div><b>Política de privacidade e termos</b><small>Como seus dados são tratados</small></div>
          <a class="btn btn-suave" href="politica.html" target="_blank" rel="noopener">Ler</a></div>`;
      const alvo = sobre ? sobre.closest('section') : null;
      if (alvo) alvo.parentNode.insertBefore(bloco, alvo); else el.appendChild(bloco);
      bloco.querySelector('#lojaSairGoogle').onclick = async () => {
        if (!(await UI.confirmar({ titulo: 'Sair da conta Google?', texto: 'O app fecha neste aparelho. Seus dados continuam na sua planilha e voltam quando você entrar de novo.', ok: 'Sair' }))) return;
        try { await window.Loja.salvar(); } catch (e) { }
        window.Loja.sairDoGoogle();
      };
      const arq = bloco.querySelector('#lojaImportarArq');
      bloco.querySelector('#lojaImportar').onclick = async () => {
        await UI.confirmar({ titulo: 'Importar do Prumo atual', ok: 'Escolher arquivo',
          texto: 'Na planilha do Prumo que você usa hoje (Google Planilhas), toque em Arquivo → Fazer download → Microsoft Excel (.xlsx). Depois escolha esse arquivo aqui.' }) && arq.click();
      };
      arq.onchange = async () => {
        const f = arq.files[0]; arq.value = '';
        if (f) importarXlsx(f).catch(e => UI.toast(e.message || 'Não foi possível importar.', 'erro'));
      };
    };
  }

  // ---------------- Importar a planilha do Prumo (versão Apps Script) ----------------
  function carregarLeitor() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js';
      s.onload = ok; s.onerror = () => falha(new Error('Sem internet para abrir o arquivo. Tente de novo.'));
      document.head.appendChild(s);
    });
  }
  const dois = n => String(n).padStart(2, '0');
  function valorDaCelula(c) {
    if (!c || c.v === undefined || c.v === null) return '';
    if (c.t === 'n' && c.z && XLSX.SSF.is_date(c.z)) {         // datas viram texto, como o Prumo grava
      const d = XLSX.SSF.parse_date_code(c.v);
      const dia = d.y + '-' + dois(d.m) + '-' + dois(d.d);
      return (d.H || d.M || d.S) ? dia + ' ' + dois(d.H) + ':' + dois(d.M) + ':' + dois(Math.round(d.S)) : dia;
    }
    if (c.t === 'e') return '';
    return c.v;
  }
  function lerAba(ws) {
    if (!ws || !ws['!ref']) return [];
    const r = XLSX.utils.decode_range(ws['!ref']), linhas = [];
    for (let i = r.s.r; i <= r.e.r; i++) {
      const linha = [];
      for (let j = 0; j <= r.e.c; j++) linha.push(valorDaCelula(ws[XLSX.utils.encode_cell({ r: i, c: j })]));
      while (linha.length && linha[linha.length - 1] === '') linha.pop();
      if (linha.length) linhas.push(linha);
    }
    return linhas;
  }
  const ROTULO = { Lancamentos: 'Lançamentos', Categorias: 'Categorias', Contas: 'Contas e cartões', Transferencias: 'Transferências e faturas',
    Metas: 'Metas', Orcamentos: 'Orçamentos', Notificacoes: 'Avisos', Historico: 'Histórico' };

  async function importarXlsx(arquivo) {
    UI.toast('Lendo o arquivo…');
    await carregarLeitor();
    const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array', cellNF: true, cellDates: false });
    const tabelas = window.Instalador.tabelas().map(t => t.nome);
    const achadas = {};
    tabelas.forEach(nome => {
      const linhas = lerAba(wb.Sheets[nome]);
      if (linhas.length && String(linhas[0][0]) === 'id') achadas[nome] = linhas;
    });
    if (!achadas.Lancamentos || !achadas.Categorias)
      throw new Error('Este arquivo não parece ser uma planilha do Prumo (faltam as abas Lancamentos e Categorias).');
    const resumo = Object.keys(achadas).map(n => (ROTULO[n] || n) + ': ' + (achadas[n].length - 1)).join(' · ');
    if (!(await UI.confirmar({ titulo: 'Substituir os dados deste app?', ok: 'Importar', perigo: true,
      texto: 'Encontrado no arquivo: ' + resumo + '. Os dados atuais desta versão serão trocados por esses. Seu nome e PIN continuam os mesmos.' }))) return;
    const Loja = window.Loja;
    await Loja.enfileirar(async () => {
      Object.keys(achadas).forEach(nome => {
        if (!D.abas[nome]) { D.abas[nome] = []; D.ordem.push(nome); }
        D.abas[nome].length = 0;
        achadas[nome].forEach(l => D.abas[nome].push(l));
        D.marcar(nome);
      });
      delete D.props.prumo_schema;          // na próxima abertura o Prumo confere as colunas
      D.propsSujas = true;
      await Loja.salvar();
    });
    await UI.confirmar({ titulo: 'Importação concluída', texto: resumo + '. O app vai recarregar para mostrar tudo.', ok: 'Recarregar' });
    location.reload();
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
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  }
})();
