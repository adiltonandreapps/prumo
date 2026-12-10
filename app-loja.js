/*
 * app-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 *  1. "Entrar com Google" só na primeira vez. Depois disso o acesso é renovado
 *     sozinho (serviço de chave, CHAVE_URL) e o usuário só digita o PIN.
 *  2. Acha (ou cria) a planilha do Prumo no Drive do usuário. Permissão
 *     drive.file: o app só enxerga os arquivos que ele mesmo criou.
 *  3. Carrega todas as abas para a memória (gas-sheets.js).
 *  4. Executa as ações do app com o mesmo código do servidor e, quando algo
 *     muda, envia as abas alteradas de volta para a planilha.
 */
(function (G) {
  'use strict';
  const CFG = G.PRUMO_LOJA || {};
  const D = G.PrumoDados;
  const ESCOPOS = 'https://www.googleapis.com/auth/drive.file openid email profile';
  const ABA_CONFIG = '_Config';
  const NOME_ARQUIVO = 'Prumo – Finanças';

  const Loja = G.Loja = {
    token: null, expira: 0, planilhaId: null, carregadoEm: 0,
    pronto: null, _resolverPronto: null, fila: Promise.resolve()
  };
  Loja.pronto = new Promise(r => { Loja._resolverPronto = r; });

  // ---------------- Tela de entrada (antes do PIN) ----------------
  function tela(html) {
    let el = document.getElementById('lojaEntrada');
    if (!el) {
      el = document.createElement('section');
      el.id = 'lojaEntrada';
      el.className = 'loja-entrada';
      document.body.appendChild(el);
    }
    el.innerHTML = '<div class="lock-glow"></div><div class="lock-card">' + html + '</div>';
    el.hidden = false;
    return el;
  }
  const logo = '<div class="lock-brand"><svg viewBox="0 0 48 64" class="prumo-logo" aria-hidden="true"><line x1="24" y1="2" x2="24" y2="34" /><path d="M24 34 L38 48 L24 62 L10 48 Z" /></svg><span>Prumo</span></div>';
  const rodape = () => { const a = (G.PRUMO_INFO || {}).autor || {}; return '<p class="lock-autor">© ' + (a.ano || '') + ' ' + (a.nome || '') + ' · <a href="politica.html">Privacidade</a> · <a href="termos.html">Termos</a></p>'; };

  function telaLogin(msg, voltando) {
    const el = tela(logo +
      '<h1 class="lock-titulo">Suas finanças no rumo certo</h1>' +
      '<p class="lock-sub">Entre com sua conta Google. Seus dados ficam numa planilha <b>no seu próprio Google Drive</b>: só você tem acesso.</p>' +
      '<button class="btn btn-prumo btn-lg w-100" id="lojaGoogle"><i class="bi bi-google"></i> ' + (voltando ? 'Continuar com Google' : 'Entrar com Google') + '</button>' +
      '<div class="lock-msg mt-3" id="lojaMsg">' + (msg || '') + '</div>' +
      '<p class="lock-rodape"><i class="bi bi-shield-lock"></i> O Prumo só acessa os arquivos que ele mesmo cria no seu Drive.</p>' + rodape());
    el.querySelector('#lojaGoogle').onclick = () => entrar(!voltando);
  }
  function telaCarregando(txt) {
    tela(logo + '<div class="spinner-border mt-2" role="status"></div><p class="lock-sub mt-3">' + txt + '</p>');
  }
  function esconderTela() { const el = document.getElementById('lojaEntrada'); if (el) el.hidden = true; }

  // ---------------- Memória local (só neste aparelho) ----------------
  const LS = {
    ler(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    gravar(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } }
  };
  const temChave = () => !!(CFG.CHAVE_URL && !/COLE_AQUI/.test(CFG.CHAVE_URL));
  function guardarToken(t, segundos) {
    Loja.token = t;
    Loja.expira = Date.now() + (Number(segundos) || 3600) * 1000 - 120000;
    LS.gravar('prumoLojaToken', JSON.stringify({ t: Loja.token, e: Loja.expira }));
  }

  // ---------------- Serviço de chave (renova o acesso sem pedir login) ----------------
  async function chave(dados) {
    const r = await fetch(CFG.CHAVE_URL, { method: 'POST', body: JSON.stringify(dados) });   // text/plain: sem pré-verificação CORS
    if (!r.ok) throw new Error('Serviço de chave indisponível (' + r.status + ').');
    return r.json();
  }
  /** Renova o acesso em segundo plano. Retorna true se conseguiu. */
  async function renovar() {
    const refresh = LS.ler('prumoLojaChave');
    if (!temChave() || !refresh) return false;
    const j = await chave({ acao: 'renovar', refresh });
    if (j.ok && j.access_token) { guardarToken(j.access_token, j.expires_in); return true; }
    if (j.erro === 'invalid_grant') { LS.gravar('prumoLojaChave', null); return false; }   // acesso removido pelo usuário
    throw new Error('Não foi possível renovar o acesso ao Google (' + (j.erro || 'erro') + ').');
  }

  // Primeira vez: o Google devolve um código, que vira acesso + chave de renovação.
  let clienteCodigo = null, aoCodigo = null;
  function pedirCodigo(escolherConta) {
    return new Promise((ok, falha) => {
      if (!(G.google && google.accounts && google.accounts.oauth2)) return falha(new Error('Não foi possível carregar o login do Google. Verifique a internet.'));
      if (!CFG.CLIENT_ID || /COLE_AQUI/.test(CFG.CLIENT_ID)) return falha(new Error('Configuração pendente: informe o CLIENT_ID no arquivo config-loja.js.'));
      if (!clienteCodigo) clienteCodigo = google.accounts.oauth2.initCodeClient({
        client_id: CFG.CLIENT_ID, scope: ESCOPOS, ux_mode: 'popup',
        callback: r => { const f = aoCodigo; aoCodigo = null; f && f(r); },
        error_callback: e => { const f = aoCodigo; aoCodigo = null; f && f({ error: (e && e.type) || 'cancelado' }); }
      });
      aoCodigo = async r => {
        if (!r || !r.code) return falha(new Error(r && r.error === 'popup_closed' ? 'Login cancelado.' : 'Não foi possível entrar com o Google.'));
        try {
          const j = await chave({ acao: 'trocar', code: r.code, origem: location.origin });
          if (!j.ok) throw new Error('O Google recusou o acesso (' + (j.erro || 'erro') + ').');
          guardarToken(j.access_token, j.expires_in);
          if (j.refresh_token) LS.gravar('prumoLojaChave', j.refresh_token);
          ok(!!j.refresh_token);
        } catch (e) { falha(e); }
      };
      clienteCodigo.requestCode(escolherConta ? { prompt: 'select_account' } : undefined);
    });
  }

  // ---------------- Google: token (sem serviço de chave) ----------------
  let clienteToken = null, aoToken = null;
  function prepararCliente() {
    if (clienteToken) return clienteToken;
    if (!(G.google && google.accounts && google.accounts.oauth2)) throw new Error('Não foi possível carregar o login do Google. Verifique a internet.');
    if (!CFG.CLIENT_ID || /COLE_AQUI/.test(CFG.CLIENT_ID)) throw new Error('Configuração pendente: informe o CLIENT_ID no arquivo config-loja.js.');
    clienteToken = google.accounts.oauth2.initTokenClient({
      client_id: CFG.CLIENT_ID,
      scope: ESCOPOS,
      callback: r => { const f = aoToken; aoToken = null; f && f(r); },
      error_callback: e => { const f = aoToken; aoToken = null; f && f({ error: (e && e.type) || 'cancelado' }); }
    });
    return clienteToken;
  }
  function pedirToken(silencioso) {
    return new Promise((ok, falha) => {
      aoToken = r => {
        if (r && r.access_token) {
          guardarToken(r.access_token, r.expires_in);
          ok();
        } else falha(new Error(r && r.error === 'popup_closed' ? 'Login cancelado.' : 'Não foi possível entrar com o Google.'));
      };
      try { prepararCliente().requestAccessToken({ prompt: silencioso ? '' : 'select_account' }); }
      catch (e) { aoToken = null; falha(e); }
    });
  }

  // ---------------- Google: chamadas às APIs ----------------
  async function req(url, opt) {
    if (!Loja.token || Date.now() > Loja.expira) await reconectar();
    opt = opt || {};
    const r = await fetch(url, Object.assign({}, opt, {
      headers: Object.assign({ Authorization: 'Bearer ' + Loja.token }, opt.body ? { 'Content-Type': 'application/json' } : {}, opt.headers || {})
    }));
    if (r.status === 401) { Loja.token = null; await reconectar(); return req(url, opt); }
    if (!r.ok) {
      let m = 'Erro ' + r.status;
      try { const j = await r.json(); m = (j.error && j.error.message) || m; } catch (e) { }
      throw new Error('Google: ' + m);
    }
    return r.status === 204 ? {} : r.json();
  }

  /** Token vencido: pede um clique para renovar (o navegador exige um toque para abrir o Google). */
  function reconectar() {
    if (Loja._reconectando) return Loja._reconectando;
    Loja._reconectando = renovar().catch(() => false).then(feito => {
      if (feito) { Loja._reconectando = null; return; }
      Loja._reconectando = null;
      return pedirToque();
    });
    return Loja._reconectando;
  }
  function pedirToque() {
    if (Loja._toque) return Loja._toque;
    Loja._toque = new Promise((ok, falha) => {
      let b = document.getElementById('lojaReconectar');
      if (!b) { b = document.createElement('div'); b.id = 'lojaReconectar'; b.className = 'snack on'; document.body.appendChild(b); }
      b.innerHTML = '<span>Sua conexão com o Google expirou.</span><button type="button">Reconectar</button>';
      b.classList.add('on');
      b.querySelector('button').onclick = () => (temChave() ? pedirCodigo(false) : pedirToken(true))
        .then(() => { b.classList.remove('on'); Loja._toque = null; ok(); })
        .catch(e => { b.querySelector('span').textContent = e.message; });
    });
    return Loja._toque;
  }

  const API_D = 'https://www.googleapis.com/drive/v3/files';
  const API_S = 'https://sheets.googleapis.com/v4/spreadsheets/';
  const faixa = nome => "'" + String(nome).replace(/'/g, "''") + "'";

  async function acharOuCriarPlanilha() {
    const q = encodeURIComponent("appProperties has { key='prumoApp' and value='1' } and trashed=false");
    const lista = await req(API_D + '?q=' + q + '&fields=files(id,name,createdTime)&orderBy=createdTime&spaces=drive');
    if (lista.files && lista.files.length) return lista.files[0].id;
    const novo = await req(API_D + '?fields=id', { method: 'POST',
      body: JSON.stringify({ name: NOME_ARQUIVO, mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { prumoApp: '1' } }) });
    return novo.id;
  }

  async function carregarDados() {
    const info = await req(API_S + Loja.planilhaId + '?fields=spreadsheetUrl,sheets.properties(title)');
    const nomes = info.sheets.map(s => s.properties.title);
    D.url = info.spreadsheetUrl || ('https://docs.google.com/spreadsheets/d/' + Loja.planilhaId);
    D.abas = {}; D.ordem = []; D.props = {};
    D.existentes = {};
    nomes.forEach(n => { D.existentes[n] = true; });
    const uteis = nomes.filter(n => !/^(Página|Sheet|Plan|Planilha)\d+$/i.test(n));
    if (uteis.length) {
      const qs = uteis.map(n => 'ranges=' + encodeURIComponent(faixa(n))).join('&');
      const r = await req(API_S + Loja.planilhaId + '/values:batchGet?' + qs + '&valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS');
      (r.valueRanges || []).forEach((vr, i) => {
        const nome = uteis[i], vals = vr.values || [];
        if (nome === ABA_CONFIG) vals.slice(1).forEach(l => { if (l[0]) D.props[l[0]] = l[1] === undefined ? '' : String(l[1]); });
        else { D.abas[nome] = vals; D.ordem.push(nome); }
      });
    }
    D.limparMarcas();
    Loja.carregadoEm = Date.now();
  }

  /** Envia para a planilha só as abas que mudaram. */
  async function salvar() {
    if (!D.temMudancas()) return;
    const abas = Object.keys(D.sujas);
    if (D.propsSujas) abas.push(ABA_CONFIG);
    const novas = abas.filter(n => !D.existentes[n]);
    if (novas.length) {
      await req(API_S + Loja.planilhaId + ':batchUpdate', { method: 'POST',
        body: JSON.stringify({ requests: novas.map(n => ({ addSheet: { properties: { title: n } } })) }) });
      novas.forEach(n => { D.existentes[n] = true; });
    }
    const dados = abas.map(n => {
      let valores;
      if (n === ABA_CONFIG) valores = [['chave', 'valor']].concat(Object.keys(D.props).sort().map(k => [k, D.props[k]]));
      else valores = (D.abas[n] || []).map(l => (l || []).map(v => (v === undefined || v === null ? '' : v)));
      return { range: faixa(n) + '!A1', values: valores.length ? valores : [['']] };
    });
    D.limparMarcas();   // novas mudanças durante o envio ficam marcadas para o próximo
    try {
      await req(API_S + Loja.planilhaId + '/values:batchClear', { method: 'POST', body: JSON.stringify({ ranges: abas.map(faixa) }) });
      await req(API_S + Loja.planilhaId + '/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: dados }) });
      avisoSalvar(false);
    } catch (e) {
      abas.forEach(n => { if (n === ABA_CONFIG) D.propsSujas = true; else D.marcar(n); });
      avisoSalvar(true, e.message);
      throw e;
    }
  }
  Loja.salvar = salvar;

  function avisoSalvar(erro, msg) {
    let b = document.getElementById('lojaSalvar');
    if (!erro) { if (b) b.classList.remove('on'); return; }
    if (!b) { b = document.createElement('div'); b.id = 'lojaSalvar'; b.className = 'snack'; document.body.appendChild(b); }
    b.innerHTML = '<span class="text-truncate">Não foi possível salvar na planilha. ' + (msg || '') + '</span><button type="button">Tentar de novo</button>';
    b.classList.add('on');
    b.querySelector('button').onclick = () => { Loja.fila = Loja.fila.then(salvar).catch(() => { }); };
  }

  // ---------------- Entrar ----------------
  async function entrar(escolherConta, jaTemToken) {
    try {
      if (!jaTemToken) {
        if (temChave()) {
          const comChave = await pedirCodigo(escolherConta);
          // Sem chave de renovação: o Google já tinha liberado o app antes. Remove a liberação antiga
          // e pede uma confirmação, para o app nunca mais precisar pedir login.
          if (!comChave) {
            try { google.accounts.oauth2.revoke(Loja.token, () => { }); } catch (e) { }
            LS.gravar('prumoLojaToken', null); Loja.token = null;
            return telaLogin('Falta só uma confirmação: toque de novo e autorize. Depois disso o Prumo pede apenas o seu PIN.', true);
          }
        } else await pedirToken(!escolherConta);
      }
      telaCarregando('Abrindo sua planilha...');
      D.email = LS.ler('prumoLojaEmail') || '';
      if (!D.email) try {
        const u = await req('https://www.googleapis.com/oauth2/v3/userinfo');
        D.email = u.email || '';
        LS.gravar('prumoLojaEmail', D.email);
      } catch (e) { }
      Loja.planilhaId = LS.ler('prumoLojaPlanilha') || await acharOuCriarPlanilha();
      LS.gravar('prumoLojaPlanilha', Loja.planilhaId);
      await carregarDados();
      LS.gravar('prumoLojaJaEntrou', '1');
      esconderTela();
      Loja._resolverPronto();
    } catch (e) {
      if (/^Google: .*(not found|não encontrad|404)/i.test(e.message)) LS.gravar('prumoLojaPlanilha', null);   // planilha apagada: procura de novo
      if (LS.ler('prumoLojaChave') && !/cancelado/i.test(e.message)) return telaSemConexao(e.message);
      telaLogin(e.message, LS.ler('prumoLojaJaEntrou') === '1');
    }
  }

  function telaSemConexao(msg) {
    const el = tela(logo +
      '<h1 class="lock-titulo">Sem conexão</h1>' +
      '<p class="lock-sub">Não foi possível abrir sua planilha agora. Verifique a internet e tente de novo.</p>' +
      '<button class="btn btn-prumo btn-lg w-100" id="lojaTentar"><i class="bi bi-arrow-clockwise"></i> Tentar de novo</button>' +
      '<div class="lock-msg mt-3">' + (msg || '') + '</div>' + rodape());
    el.querySelector('#lojaTentar').onclick = () => { telaCarregando('Abrindo...'); abrirComChave(); };
  }

  async function abrirComChave() {
    try {
      if (await renovar()) return entrar(false, true);
      telaLogin('Por segurança, entre com o Google de novo.', true);
    } catch (e) { telaSemConexao(e.message); }
  }

  Loja.sairDoGoogle = async function () {
    const refresh = LS.ler('prumoLojaChave');
    try { if (refresh && temChave()) await chave({ acao: 'revogar', refresh }); } catch (e) { }
    try { if (Loja.token && google.accounts.oauth2.revoke) google.accounts.oauth2.revoke(Loja.token, () => { }); } catch (e) { }
    ['prumoLojaToken', 'prumoLojaChave', 'prumoLojaEmail', 'prumoLojaPlanilha', 'prumoLojaJaEntrou'].forEach(k => LS.gravar(k, null));
    try { sessionStorage.clear(); } catch (e) { }
    location.reload();
  };

  // Ao voltar para o app depois de um tempo, recarrega a planilha (pode ter mudado em outro aparelho).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !Loja.planilhaId || D.temMudancas()) return;
    if (Date.now() - Loja.carregadoEm > 60000) {
      Loja.fila = Loja.fila.then(carregarDados).then(() => G.Prumo && Prumo.estado.token && Prumo.recarregar && Prumo.recarregar()).catch(() => { });
    }
  });
  G.addEventListener('beforeunload', e => { if (D.temMudancas()) { e.preventDefault(); e.returnValue = ''; } });

  // ---------------- Ponte google.script.run ----------------
  // Mesmo contrato do Apps Script: as chamadas rodam uma de cada vez e, se algo
  // mudou, a planilha é salva antes de responder.
  function executor(ok, falha) {
    return new Proxy({}, {
      get(_, nome) {
        if (nome === 'withSuccessHandler') return f => executor(f, falha);
        if (nome === 'withFailureHandler') return f => executor(ok, f);
        return function () {
          const args = arguments;
          Loja.fila = Loja.fila.then(async () => {
            await Loja.pronto;
            let r;
            try { r = G[nome].apply(null, args); }
            catch (e) { falha && falha(e); return; }
            try { await salvar(); } catch (e) { /* aviso já exibido; os dados continuam na memória */ }
            ok && ok(r);
          });
        };
      }
    });
  }
  const ponte = { run: executor(), history: { push() { } } };
  G.google = G.google || {};
  G.google.script = ponte;

  // ---------------- Início ----------------
  function iniciar() {
    // google.script precisa existir mesmo que o script do Google recrie window.google
    if (!G.google.script) G.google.script = ponte;
    let salvo = null;
    const voltando = LS.ler('prumoLojaJaEntrou') === '1';
    try { salvo = JSON.parse(LS.ler('prumoLojaToken') || 'null'); } catch (e) { }
    if (salvo && salvo.t && salvo.e > Date.now()) {          // acesso ainda válido
      Loja.token = salvo.t; Loja.expira = salvo.e;
      telaCarregando('Abrindo...');
      return entrar(false, true);
    }
    if (temChave() && LS.ler('prumoLojaChave')) {           // renova sozinho: o usuário só vê o PIN
      telaCarregando('Abrindo...');
      return abrirComChave();
    }
    const aguardarGsi = n => {
      if (G.google && G.google.accounts && G.google.accounts.oauth2) { if (!G.google.script) G.google.script = ponte; return telaLogin('', voltando); }
      if (n > 80) return telaLogin('Não foi possível carregar o login do Google. Verifique a internet.');
      setTimeout(() => aguardarGsi(n + 1), 150);
    };
    telaCarregando('Carregando...');
    aguardarGsi(0);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(window);
