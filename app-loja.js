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
 *  5. Sem internet: guarda no aparelho uma cópia da última planilha lida. Se o app
 *     abrir sem conexão, mostra essa cópia; o que for lançado vai para a planilha
 *     quando a internet voltar.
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

  const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function telaLogin(msg, voltando) {
    const el = tela(logo +
      '<h1 class="lock-titulo">Suas finanças no rumo certo</h1>' +
      '<p class="lock-sub">Entre com sua conta Google. Seus dados ficam numa planilha <b>no seu próprio Google Drive</b>: só você tem acesso.</p>' +
      '<button class="btn btn-prumo btn-lg w-100" id="lojaGoogle"><i class="bi bi-google"></i> ' + (voltando ? 'Continuar com Google' : 'Entrar com Google') + '</button>' +
      '<div class="lock-msg mt-3" id="lojaMsg">' + (msg || '') + '</div>' +
      '<p class="lock-rodape"><i class="bi bi-shield-lock"></i> O Prumo só acessa os arquivos que ele mesmo cria no seu Drive.</p>' +
      (G.Prumo && Prumo.instalar && !instalado() ? '<button class="btn btn-suave w-100 mt-3" id="lojaInstalar"><i class="bi bi-phone"></i> Instalar no celular</button>' : '') + rodape());
    el.querySelector('#lojaGoogle').onclick = () => entrar(!voltando);
    const i = el.querySelector('#lojaInstalar');
    if (i) i.onclick = () => Prumo.instalar.mostrar();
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

  // ---------------- Rede com prazo (nada fica "rodando" para sempre) ----------------
  const espera = ms => new Promise(r => setTimeout(r, ms));
  function erroRede(msg) { const e = new Error(msg || 'Sem conexão com a internet. Seus dados continuam guardados e serão salvos quando a conexão voltar.'); e.rede = true; return e; }
  async function buscar(url, opt, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 20000);
    try { return await fetch(url, Object.assign({}, opt, { signal: ctl.signal })); }
    catch (e) { throw erroRede(e && e.name === 'AbortError' ? 'O Google demorou para responder. Seus dados continuam guardados e serão salvos na próxima tentativa.' : undefined); }
    finally { clearTimeout(t); }
  }
  /** Tenta de novo, uma vez, quando a falha é de rede (comum no celular ao trocar de Wi-Fi para dados). */
  async function comNovaTentativa(f) {
    try { return await f(); }
    catch (e) { if (!e.rede) throw e; await espera(1500); return f(); }
  }

  // ---------------- Serviço de chave (renova o acesso sem pedir login) ----------------
  async function chave(dados) {
    const r = await buscar(CFG.CHAVE_URL, { method: 'POST', body: JSON.stringify(dados) }, 15000);   // text/plain: sem pré-verificação CORS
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
  async function req(url, opt, renovado) {
    if (!Loja.token || Date.now() > Loja.expira) await reconectar();
    opt = opt || {};
    const r = await comNovaTentativa(() => buscar(url, Object.assign({}, opt, {
      headers: Object.assign({ Authorization: 'Bearer ' + Loja.token }, opt.body ? { 'Content-Type': 'application/json' } : {}, opt.headers || {})
    })));
    if (r.status === 401) {
      if (renovado) throw new Error('O Google recusou o acesso. Entre de novo em Ajustes → Conta Google.');   // nunca repete sem fim
      Loja.token = null; await reconectar(); return req(url, opt, true);
    }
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
    Loja._reconectando = comNovaTentativa(renovar).then(feito => {
      Loja._reconectando = null;
      if (feito) return;
      return pedirToque();                       // só quando é preciso entrar de novo no Google
    }, e => {
      Loja._reconectando = null;
      throw e.rede ? e : erroRede('Não foi possível renovar o acesso agora. Seus dados continuam guardados e serão salvos na próxima tentativa.');
    });
    return Loja._reconectando;
  }
  /** Precisa entrar de novo no Google: mostra o aviso e libera o app na hora (os dados ficam guardados). */
  function pedirToque() {
    let b = document.getElementById('lojaReconectar');
    if (!b) { b = document.createElement('div'); b.id = 'lojaReconectar'; b.className = 'snack'; document.body.appendChild(b); }
    b.innerHTML = '<span>Sua conexão com o Google expirou. Seus dados estão guardados.</span><button type="button">Reconectar</button>';
    b.classList.add('on');
    b.querySelector('button').onclick = () => (temChave() ? pedirCodigo(false) : pedirToken(true))
      .then(() => { b.classList.remove('on'); tentarSalvar(); })
      .catch(e => { b.querySelector('span').textContent = e.message; });
    const e = new Error('Sua conexão com o Google expirou. Toque em Reconectar.'); e.reconectar = true;
    return Promise.reject(e);
  }

  const API_D = 'https://www.googleapis.com/drive/v3/files';
  const API_S = 'https://sheets.googleapis.com/v4/spreadsheets/';
  const faixa = nome => "'" + String(nome).replace(/'/g, "''") + "'";

  /** Procura a planilha do Prumo no Drive da pessoa. Devolve '' se ainda não existe. */
  async function acharPlanilha() {
    const q = encodeURIComponent("appProperties has { key='prumoApp' and value='1' } and trashed=false");
    const lista = await req(API_D + '?q=' + q + '&fields=files(id,name,createdTime)&orderBy=createdTime&spaces=drive');
    return lista.files && lista.files.length ? lista.files[0].id : '';
  }
  async function acharOuCriarPlanilha() {
    const id = await acharPlanilha();
    if (id) return id;
    const novo = await req(API_D + '?fields=id', { method: 'POST',
      body: JSON.stringify({ name: NOME_ARQUIVO, mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { prumoApp: '1' } }) });
    return novo.id;
  }

  async function carregarDados() {
    const versao = Loja._versao || 0;
    if (Loja._pendentes > 0) return false;
    const info = await req(API_S + Loja.planilhaId + '?fields=spreadsheetUrl,sheets.properties(sheetId,title)');
    const nomes = info.sheets.map(s => s.properties.title), abas = {}, ordem = [], base = {};
    let config = [];
    const uteis = nomes.filter(n => !/^(Página|Sheet|Plan|Planilha)\d+$/i.test(n));
    if (uteis.length) {
      const qs = uteis.map(n => 'ranges=' + encodeURIComponent(faixa(n))).join('&');
      const r = await req(API_S + Loja.planilhaId + '/values:batchGet?' + qs + '&valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS');
      (r.valueRanges || []).forEach((vr, i) => {
        const nome = uteis[i], vals = vr.values || [];
        if (nome === ABA_CONFIG) config = vals; else { abas[nome] = vals; ordem.push(nome); }
      });
    }
    if (D.temMudancas() || Loja._pendentes > 0 || versao !== (Loja._versao || 0)) return false;          // lançou algo enquanto a planilha era lida: não troca por cima
    D.url = info.spreadsheetUrl || ('https://docs.google.com/spreadsheets/d/' + Loja.planilhaId);
    D.abas = abas; D.ordem = ordem;
    Loja.ids = {};
    info.sheets.forEach(s => { Loja.ids[s.properties.title] = s.properties.sheetId; });
    ordem.forEach(n => { base[n] = J.copiar(abas[n]); });
    porConfig(config);
    base[ABA_CONFIG] = linhasConfig();
    Loja.base = base;                           // como estava na planilha: serve para saber o que mudou aqui
    D.limparMarcas(); esquecerLidos();
    Loja.carregadoEm = Date.now();
    retomarPendentes();
    Copia.gravar();
    return true;
  }
  const J = G.PrumoJuntar;
  function porConfig(linhas) { D.props = {}; linhas.slice(1).forEach(l => { if (l && l[0]) D.props[l[0]] = l[1] === undefined ? '' : String(l[1]); }); }
  const linhasConfig = () => [['chave', 'valor']].concat(Object.keys(D.props).sort().map(k => [k, D.props[k]]));
  const linhasDe = n => (n === ABA_CONFIG ? linhasConfig() : J.copiar(D.abas[n]));
  /** Os módulos guardam uma cópia do que leram; depois de trocar os dados, precisam ler de novo. */
  function esquecerLidos() { if (G.Db) G.Db._repos = {}; }

  // ---------------- Cópia para abrir sem internet (só neste aparelho) ----------------
  // Guarda a planilha como estava na última leitura/salvamento (Loja.base). O que ainda não
  // foi para a planilha continua em PENDENTES e é aplicado por cima ao abrir.
  const Copia = {
    _db: null,
    abrirDb() {
      if (this._db) return this._db;
      this._db = new Promise((ok, falha) => {
        try {
          const r = indexedDB.open('prumo-offline', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('copia');
          r.onsuccess = () => ok(r.result);
          r.onerror = () => falha(r.error);
        } catch (e) { falha(e); }
      });
      this._db.catch(() => { this._db = null; });
      return this._db;
    },
    async usar(modo, f) {
      const db = await this.abrirDb();
      return new Promise((ok, falha) => {
        const t = db.transaction('copia', modo), st = t.objectStore('copia'), r = f(st);
        t.oncomplete = () => ok(r && r.result);
        t.onerror = () => falha(t.error);
      });
    },
    gravar() {
      if (!Loja.planilhaId || !Loja.base) return Promise.resolve();
      const dado = { planilha: Loja.planilhaId, email: D.email || '', url: D.url || '', ordem: D.ordem.slice(),
        base: Loja.base, ids: Loja.ids || {}, em: Date.now() };
      return this.usar('readwrite', st => st.put(dado, 'atual')).catch(e => console.info('Cópia sem internet não foi guardada:', e && e.message));
    },
    async ler() {
      try {
        const c = await this.usar('readonly', st => st.get('atual'));
        const planilha = LS.ler('prumoLojaPlanilha');
        return c && c.base && (!planilha || c.planilha === planilha) ? c : null;
      } catch (e) { return null; }
    },
    apagar() { return this.usar('readwrite', st => st.delete('atual')).catch(() => { }); }
  };
  Loja.copia = Copia;

  /** Abre o app com a cópia guardada no aparelho. Devolve false se não houver cópia. */
  async function abrirSemInternet() {
    const c = await Copia.ler();
    if (!c) return false;
    Loja.planilhaId = c.planilha;
    D.email = D.email || c.email || LS.ler('prumoLojaEmail') || '';
    D.url = c.url || D.url;
    D.ordem = c.ordem.filter(n => n !== ABA_CONFIG);
    D.abas = {};
    D.ordem.forEach(n => { D.abas[n] = J.copiar(c.base[n] || []); });
    porConfig(c.base[ABA_CONFIG] || [['chave', 'valor']]);
    Loja.base = {}; Object.keys(c.base).forEach(n => { Loja.base[n] = J.copiar(c.base[n]); });
    Loja.ids = c.ids || {};
    D.limparMarcas(); esquecerLidos();
    Loja.carregadoEm = 0;
    Loja.semInternet = c.em || Date.now();
    if (G.PrumoLicenca && G.PrumoLicenca.semInternet) G.PrumoLicenca.semInternet();
    retomarPendentes();
    esconderTela();
    faixaSemInternet();
    Loja._resolverPronto();
    return true;
  }

  function faixaSemInternet() {
    let b = document.getElementById('lojaOffline');
    if (!Loja.semInternet) { if (b) b.remove(); document.body.classList.remove('sem-internet'); return; }
    if (!b) {
      b = document.createElement('div'); b.id = 'lojaOffline'; b.className = 'faixa-offline';
      b.setAttribute('role', 'status');
      const v = document.getElementById('view');
      if (v) v.parentNode.insertBefore(b, v); else document.body.appendChild(b);
    }
    const d = new Date(Loja.semInternet), dd = n => String(n).padStart(2, '0');
    const quando = dd(d.getDate()) + '/' + dd(d.getMonth() + 1) + ' às ' + dd(d.getHours()) + ':' + dd(d.getMinutes());
    b.innerHTML = '<i class="bi bi-wifi-off"></i><span><b>Sem internet.</b> Mostrando seus dados de ' + quando +
      '. Pode lançar: vai para a planilha quando a internet voltar.</span><button type="button">Tentar</button>';
    b.querySelector('button').onclick = () => { b.querySelector('button').disabled = true; voltouInternet(true); };
    document.body.classList.add('sem-internet');
  }

  /** A internet voltou: renova o acesso, envia o que ficou guardado e lê a planilha de novo. */
  async function voltouInternet(pedido) {
    if (!Loja.semInternet || Loja._voltando) return;
    Loja._voltando = true;
    try {
      await Loja.enfileirar(async () => {
        if (!Loja.token || Date.now() > Loja.expira) await reconectar();
        if (D.temMudancas()) await salvarEmOrdem();
        const lido = await carregarDados();
        if (!lido) throw erroRede();
      });
      Loja.semInternet = 0;
      faixaSemInternet();
      Copia.gravar();
      if (G.PrumoLicenca && G.PrumoLicenca.conferir) G.PrumoLicenca.conferir();
      if (G.Prumo && Prumo.estado.token && !document.querySelector('.modal.show') && Prumo.recarregar) Prumo.recarregar();
      if (G.UI && Prumo.estado.token) UI.toast('Internet de volta. Tudo em dia com a planilha.');
    } catch (e) {
      if (pedido && G.UI) UI.toast(e.reconectar ? e.message : 'Ainda sem internet. Seus dados continuam guardados no aparelho.', 'erro');
    } finally {
      Loja._voltando = false;
      const bt = document.querySelector('#lojaOffline button'); if (bt) bt.disabled = false;
    }
  }
  G.addEventListener('online', () => setTimeout(() => voltouInternet(false), 1500));
  setInterval(() => { if (Loja.semInternet && navigator.onLine !== false && !document.hidden) voltouInternet(false); }, 30000);

  // ---------------- O que ainda não chegou na planilha fica guardado no aparelho ----------------
  const PENDENTES = 'prumoLojaPendentes';
  function abasSujas() { const l = Object.keys(D.sujas); if (D.propsSujas) l.push(ABA_CONFIG); return l; }
  function guardarPendentes(m) { LS.gravar(PENDENTES, JSON.stringify({ planilha: Loja.planilhaId, abas: m })); }
  /** O app foi fechado antes de salvar: aplica de novo o que ficou guardado. */
  function retomarPendentes() {
    let p = null;
    try { p = JSON.parse(LS.ler(PENDENTES) || 'null'); } catch (e) { }
    if (!p || p.planilha !== Loja.planilhaId) return;
    Object.keys(p.abas).forEach(n => {
      const r = J.aplicar(linhasDe(n), p.abas[n].cab, p.abas[n].mudancas);
      if (!r.trocar.length && !r.novas.length) return;
      if (n === ABA_CONFIG) { porConfig(r.linhas); D.propsSujas = true; }
      else { if (!D.abas[n]) D.ordem.push(n); D.abas[n] = r.linhas; D.marcar(n); }
    });
    if (D.temMudancas()) setTimeout(tentarSalvar, 300); else LS.gravar(PENDENTES, null);   // só apaga depois de salvo
  }

  /** Junta com a planilha e envia só as linhas que mudaram (juntar-loja.js). */
  async function salvar() {
    if (!D.temMudancas()) return;
    Loja._versao = (Loja._versao || 0) + 1;
    const sujas = abasSujas(), mudou = {}, enviado = {};
    sujas.forEach(n => {
      enviado[n] = linhasDe(n);
      mudou[n] = { cab: enviado[n][0] || [], mudancas: J.diferenca(Loja.base[n] || [], enviado[n]) };
    });
    guardarPendentes(mudou);
    D.limparMarcas();   // novas mudanças durante o envio ficam marcadas para o próximo
    try {
      if (navigator.onLine === false) throw erroRede();   // já está guardado no aparelho: não faz a pessoa esperar
      const novas = sujas.filter(n => Loja.ids[n] === undefined);
      if (novas.length) {
        const r = await req(API_S + Loja.planilhaId + ':batchUpdate', { method: 'POST',
          body: JSON.stringify({ requests: novas.map(n => ({ addSheet: { properties: { title: n } } })) }) });
        r.replies.forEach(x => { Loja.ids[x.addSheet.properties.title] = x.addSheet.properties.sheetId; });
      }
      const lido = await req(API_S + Loja.planilhaId + '/values:batchGet?' + sujas.map(n => 'ranges=' + encodeURIComponent(faixa(n))).join('&') + '&valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS');
      const pronto = {}, pedidos = [];
      sujas.forEach((n, i) => {
        pronto[n] = J.aplicar((lido.valueRanges[i] || {}).values || [], mudou[n].cab, mudou[n].mudancas);
        pedidos.push(...J.pedidos(Loja.ids[n], pronto[n]));
      });
      if (pedidos.length) await req(API_S + Loja.planilhaId + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: pedidos }) });
      sujas.forEach(n => {
        // Se a pessoa lançou algo durante o envio, essa parte continua por cima do que veio da planilha.
        const depois = J.diferenca(enviado[n], linhasDe(n)), linhas = depois.length ? J.aplicar(pronto[n].linhas, linhasDe(n)[0], depois).linhas : pronto[n].linhas;
        Loja.base[n] = J.copiar(pronto[n].linhas);
        if (n === ABA_CONFIG) porConfig(linhas); else D.abas[n] = J.copiar(linhas);
      });
      esquecerLidos();
      if (!D.temMudancas()) LS.gravar(PENDENTES, null);
      Copia.gravar();
      Loja._falhou = false;
      avisoSalvar(false);
    } catch (e) {
      Loja._falhou = true;
      sujas.forEach(n => { if (n === ABA_CONFIG) D.propsSujas = true; else D.marcar(n); });
      avisoSalvar(true, e.message, e.rede);
      throw e;
    }
  }
  /** Um salvamento por vez, mesmo se chamado de vários lugares. */
  function salvarEmOrdem() {
    Loja._pendentes = (Loja._pendentes || 0) + 1;
    Loja._emCurso = (Loja._emCurso || Promise.resolve()).catch(() => { }).then(salvar)
      .finally(() => { Loja._pendentes--; });
    return Loja._emCurso;
  }
  Loja.salvar = salvarEmOrdem;
  /** Fila à prova de erro: uma tarefa que falha nunca trava as seguintes. */
  Loja.enfileirar = function (tarefa) {
    const p = Loja.fila.catch(() => { }).then(tarefa);
    Loja.fila = p.catch(e => { try { console.error('[Prumo]', e); } catch (x) { } });
    return p;
  };

  function avisoSalvar(erro, msg, rede) {
    let b = document.getElementById('lojaSalvar');
    if (!erro || (rede && Loja.semInternet)) { if (b) b.classList.remove('on'); return; }   // sem internet: a faixa do alto já avisa
    if (!b) { b = document.createElement('div'); b.id = 'lojaSalvar'; b.className = 'snack'; document.body.appendChild(b); }
    b.innerHTML = '<span></span><button type="button">Tentar</button>';
    b.firstChild.textContent = rede ? 'Sem internet. Guardado no aparelho.' : 'Ainda não salvei na planilha. ' + (msg || '');
    b.classList.add('on');
    b.querySelector('button').onclick = () => tentarSalvar();
  }
  function tentarSalvar() {
    if (!D.temMudancas() || Loja._salvando) return;
    Loja._salvando = true;
    salvarEmOrdem().catch(() => { }).then(() => { Loja._salvando = false; });
  }
  G.addEventListener('online', () => setTimeout(tentarSalvar, 1000));
  setInterval(() => { if (navigator.onLine !== false && document.getElementById('lojaSalvar')?.classList.contains('on')) tentarSalvar(); }, 30000);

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
      // Assinatura: confere antes de criar a planilha de quem está chegando agora.
      if (G.PrumoLicenca) {
        await G.PrumoLicenca.abrir(async () => !!(LS.ler('prumoLojaPlanilha') || await acharPlanilha()));
        telaCarregando('Abrindo sua planilha...');
      }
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

  async function telaSemConexao(msg) {
    if (!Loja._semCopia && await abrirSemInternet()) return;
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

  // Usados pela assinatura (licenca-loja.js)
  Loja.acesso = async function () {
    if (!Loja.token || Date.now() > Loja.expira) await reconectar();
    return Loja.token;
  };
  Loja.tela = tela; Loja.logo = logo; Loja.rodape = rodape; Loja.telaCarregando = telaCarregando;

  Loja.sairDoGoogle = async function () {
    if (Loja.planilhaId && D.temMudancas()) {
      if (G.UI) UI.toast('Há lançamentos que ainda não foram para a planilha. Conecte à internet antes de sair.', 'erro');
      return;
    }
    const refresh = LS.ler('prumoLojaChave');
    try { if (refresh && temChave()) await chave({ acao: 'revogar', refresh }); } catch (e) { }
    try { if (Loja.token && google.accounts.oauth2.revoke) google.accounts.oauth2.revoke(Loja.token, () => { }); } catch (e) { }
    ['prumoLojaToken', 'prumoLojaChave', 'prumoLojaEmail', 'prumoLojaPlanilha', 'prumoLojaJaEntrou', 'prumoLojaLicenca', PENDENTES].forEach(k => LS.gravar(k, null));
    try { sessionStorage.clear(); } catch (e) { }
    await Copia.apagar();
    location.reload();
  };

  // Ao voltar para o app depois de um tempo, recarrega a planilha (pode ter mudado em outro aparelho).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !Loja.planilhaId) return;
    if (Loja.semInternet) return voltouInternet(false);
    if (D.temMudancas()) return tentarSalvar();
    if (Date.now() - Loja.carregadoEm > 20000) {
      Loja.enfileirar(() => Promise.race([carregarDados(), espera(30000)])).then(feito => feito && G.Prumo && Prumo.estado.token && !document.querySelector('.modal.show') && Prumo.recarregar && Prumo.recarregar()).catch(() => { });
    }
  });
  G.addEventListener('beforeunload', e => { if (D.temMudancas() || Loja._pendentes > 0) { e.preventDefault(); e.returnValue = ''; } });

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
          const seguro = (f, x) => { try { f && f(x); } catch (e) { try { console.error('[Prumo]', e); } catch (y) { } } };
          Loja.enfileirar(async () => {
            await Loja.pronto;
            let r;
            try { r = G[nome].apply(null, args); }
            catch (e) { seguro(falha, e); return; }
            // Responde à tela em até 8 s; se o Google estiver lento, o salvamento continua em segundo plano
            // (os dados já estão na memória e o aviso "Tentar de novo" aparece se falhar).
            // Se o último salvamento falhou, a tela não espera: o que falta já está guardado no aparelho.
            const salvando = salvarEmOrdem().catch(() => { });
            await Promise.race([salvando, espera(Loja._falhou ? 250 : 8000)]);
            seguro(ok, r);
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
    if (navigator.onLine === false && voltando) {             // abriu sem internet: usa a cópia do aparelho
      if (salvo && salvo.t) { Loja.token = salvo.t; Loja.expira = salvo.e; }
      telaCarregando('Abrindo...');
      return abrirSemInternet().then(ok => { if (!ok) telaSemConexao(); });
    }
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
