/* Prumo · © 2026 Adilton Andre · Todos os direitos reservados.
 * Código do servidor do Prumo, executado no navegador (versão loja). */
/* ===== Auth.gs ===== */
/**
 * Auth.gs · Segurança por PIN + sessões temporárias.
 *
 *  - O PIN nunca é salvo: guardamos só um hash SHA-256 com "sal" e
 *    várias iterações, nas Propriedades do Script (não na planilha).
 *  - Após 5 erros, o acesso fica bloqueado por 15 minutos.
 *  - Cada login gera um token aleatório que expira em 6h.
 */
var Auth = {

  props_: function () { return PropertiesService.getScriptProperties(); },

  hash_: function (pin, sal) {
    var d = sal + '|' + pin;
    for (var i = 0; i < APP.HASH_ITERACOES; i++) {
      d = Utilities.base64Encode(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, d + sal, Utilities.Charset.UTF_8));
    }
    return d;
  },

  validarPin_: function (pin) {
    pin = String(pin || '');
    if (!/^\d{4,8}$/.test(pin)) throw Util.erro('O PIN deve ter de 4 a 8 números.');
    if (/^(\d)\1+$/.test(pin) || '0123456789'.indexOf(pin) >= 0 || '9876543210'.indexOf(pin) >= 0) {
      throw Util.erro('Escolha um PIN menos óbvio (evite 1111 ou 1234).');
    }
    return pin;
  },

  configurado: function () { return !!Auth.props_().getProperty('prumo_pin'); },

  status: function () {
    return {
      configurado: Auth.configurado(),
      nome: Ajustes.obter().nome || '',
      app: { nome: APP.NOME, slogan: APP.SLOGAN, versao: APP.VERSAO }
    };
  },

  criarPin: function (nome, pin) {
    if (Auth.configurado()) throw Util.erro('Este app já tem um PIN. Use-o para entrar.');
    pin = Auth.validarPin_(pin);
    var sal = Utilities.getUuid();
    Auth.props_().setProperties({ prumo_sal: sal, prumo_pin: Auth.hash_(pin, sal) });
    Ajustes.salvarParcial({ nome: Util.texto(nome, 'seu nome', { max: 40 }) || 'Você' });
    return Auth.abrirSessao_();
  },

  login: function (pin) {
    var cache = CacheService.getScriptCache();
    var tentativas = Number(cache.get('prumo_tent') || 0);
    if (tentativas >= APP.MAX_TENTATIVAS) {
      throw Util.erro('Muitas tentativas. Aguarde 15 minutos.', 'BLOQUEADO');
    }
    var p = Auth.props_();
    if (!p.getProperty('prumo_pin')) throw Util.erro('Crie seu PIN primeiro.', 'SEM_PIN');

    if (Auth.hash_(String(pin || ''), p.getProperty('prumo_sal')) !== p.getProperty('prumo_pin')) {
      tentativas++;
      cache.put('prumo_tent', String(tentativas), APP.BLOQUEIO_SEGUNDOS);
      var resta = APP.MAX_TENTATIVAS - tentativas;
      throw Util.erro(resta > 0
        ? 'PIN incorreto. ' + resta + (resta > 1 ? ' tentativas restantes.' : ' tentativa restante.')
        : 'Muitas tentativas. Aguarde 15 minutos.', 'PIN');
    }
    cache.remove('prumo_tent');
    return Auth.abrirSessao_();
  },

  abrirSessao_: function () {
    var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    CacheService.getScriptCache().put('prumo_s_' + token, '1', APP.SESSAO_SEGUNDOS);
    return { token: token, nome: Ajustes.obter().nome };
  },

  exigir: function (token) {
    var ok = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) &&
      CacheService.getScriptCache().get('prumo_s_' + token);
    if (!ok) throw Util.erro('Sua sessão expirou. Desbloqueie novamente.', 'SESSAO');
  }
};

/** Ações de sessão (já autenticadas). */
var Modulos = Modulos || {};
Modulos.sessao = {
  acoes: {
    ping: function () { return { ok: true, nome: Ajustes.obter().nome }; },

    sair: function (d, ctx) {
      CacheService.getScriptCache().remove('prumo_s_' + ctx.token);
      return true;
    },

    trocarPin: function (d) {
      var p = Auth.props_();
      if (Auth.hash_(String(d.atual || ''), p.getProperty('prumo_sal')) !== p.getProperty('prumo_pin')) {
        throw Util.erro('PIN atual incorreto.');
      }
      var novo = Auth.validarPin_(d.novo);
      var sal = Utilities.getUuid();
      p.setProperties({ prumo_sal: sal, prumo_pin: Auth.hash_(novo, sal) });
      return true;
    }
  }
};

;
/* ===== Config.gs ===== */
/**
 * ============================================================
 *  PRUMO — Suas finanças no rumo certo
 *  © 2026 Adilton Andre · Todos os direitos reservados.
 *  Config.gs · Configuração central do app
 * ------------------------------------------------------------
 *  Tudo que é "ajustável" fica aqui. Os demais arquivos leem
 *  estes valores, então você muda o comportamento do app sem
 *  mexer na lógica.
 * ============================================================
 */
var APP = {
  NOME: 'Prumo',

  /** Desenvolvedor (aparece na aba Sobre e na tela do PIN). */
  AUTOR: {
    nome: 'Adilton Andre',
    whatsapp: '5569999772514',            // só números, com 55 + DDD
    whatsappExibir: '(69) 99977-2514',
    email: 'adiltonandre@gmail.com',
    ano: 2026
  },
  SLOGAN: 'Suas finanças no rumo certo',
  VERSAO: '1.5.1',
  FUSO: 'America/Manaus',

  // Segurança
  SESSAO_SEGUNDOS: 6 * 60 * 60,   // sessão expira em 6h
  MAX_TENTATIVAS: 5,              // PIN errado 5x...
  BLOQUEIO_SEGUNDOS: 15 * 60,     // ...bloqueia por 15 min
  HASH_ITERACOES: 300,            // custo do hash do PIN

  // Lançamentos
  MESES_RECORRENCIA_PADRAO: 12,   // "fixo mensal" gera 12 meses à frente
  MAX_MESES_RECORRENCIA: 60,
  MAX_PARCELAS: 72,

  /**
   * Ícone do app (aba do navegador e atalho na tela inicial).
   * Envie o arquivo icone/prumo-icone-512.png para um endereço público
   * (ex.: GitHub) e cole o link direto da imagem aqui. Vazio = ícone padrão.
   */
  ICONE_URL: 'https://drive.google.com/uc?export=view&id=12_6DVDwwHxEPyTyhKiWyP_UOYrC2ELDq&format=png',

  // Notificações (gatilho diário)
  HORA_JOB_DIARIO: 8,

  /**
   * Arquivos de interface carregados pelo Index, nesta ordem.
   * Para criar uma tela nova: crie o arquivo js_suaTela e
   * acrescente o nome aqui. Nada mais precisa ser alterado.
   */
  FRONT_MODULOS: [
    'js_core',
    'js_ui',
    'js_inicio',
    'js_lancamentos',
    'js_contas',
    'js_planejar',
    'js_aprender',
    'js_ajustes',
    'js_historico',
    'js_sobre',
    'js_voz',
    'js_instalar'
  ]
};

/**
 * Registro de módulos do servidor.
 * Cada arquivo Mod_*.gs adiciona-se aqui com:
 *   Modulos.nome = {
 *     tabela:  { nome, prefixo, colunas, naoTexto },  // opcional: cria a aba sozinho
 *     semear:  function () {},                        // opcional: dados iniciais
 *     acoes:   { listar: fn, salvar: fn, ... },        // chamadas via api('nome.acao')
 *     alertas: function (ctx) { return [...] }         // opcional: gera notificações
 *   };
 * O padrão "var X = X || {}" permite que os arquivos carreguem em qualquer ordem.
 */
var Modulos = Modulos || {};

;
/* ===== Db.gs ===== */
/**
 * Db.gs · Camada de dados genérica sobre as abas da planilha.
 *
 * Cada aba é uma "tabela": a 1ª linha é o cabeçalho e as colunas são
 * localizadas pelo NOME, não pela posição. Assim você pode reordenar
 * colunas ou acrescentar novas na planilha sem quebrar o app.
 */
var Db = {
  ss: function () { return SpreadsheetApp.getActiveSpreadsheet(); },

  /** Garante que só uma escrita acontece por vez (evita linhas duplicadas). */
  travar: function (fn) {
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try { return fn(); } finally { lock.releaseLock(); }
  },

  _repos: {},
  repo: function (tabela) {
    return Db._repos[tabela.nome] || (Db._repos[tabela.nome] = new Repo(tabela));
  }
};

/** Repositório de uma aba. */
function Repo(tabela) {
  this.tabela = tabela;
  this._cache = null;
}

Repo.prototype.aba = function () {
  var sh = Db.ss().getSheetByName(this.tabela.nome);
  if (!sh) {
    Instalador.criarTabela(this.tabela);
    sh = Db.ss().getSheetByName(this.tabela.nome);
  }
  return sh;
};

Repo.prototype.ler_ = function () {
  if (this._cache) return this._cache;
  var valores = this.aba().getDataRange().getValues();
  var cab = (valores[0] || []).map(String);
  var linhas = [];
  for (var i = 1; i < valores.length; i++) {
    var row = valores[i], vazio = true, o = {};
    for (var j = 0; j < cab.length; j++) {
      if (!cab[j]) continue;
      var v = Util.normalizar(row[j]);
      if (v !== '' && v !== null) vazio = false;
      o[cab[j]] = v;
    }
    if (vazio) continue;
    o._linha = i + 1;
    linhas.push(o);
  }
  this._cache = { cab: cab, linhas: linhas };
  return this._cache;
};

Repo.prototype.limpo_ = function (o) {
  var c = Object.assign({}, o);
  delete c._linha;
  return c;
};

Repo.prototype.todos = function (filtro) {
  var self = this;
  return this.ler_().linhas
    .filter(function (o) { return !filtro || filtro(o); })
    .map(function (o) { return self.limpo_(o); });
};

Repo.prototype.porId = function (id) {
  var o = this.ler_().linhas.filter(function (x) { return x.id === id; })[0];
  return o ? this.limpo_(o) : null;
};

Repo.prototype.paraLinha_ = function (obj, cab) {
  return cab.map(function (c) { return Util.celula(obj[c]); });
};

Repo.prototype.inserir = function (objs) {
  var lista = Array.isArray(objs) ? objs : [objs];
  if (!lista.length) return [];
  var dados = this.ler_(), cab = dados.cab, agora = Util.agora();
  var prefixo = this.tabela.prefixo || 'X', self = this;
  lista.forEach(function (o) {
    o.id = o.id || Util.id(prefixo);
    o.criadoEm = o.criadoEm || agora;
    o.atualizadoEm = agora;
  });
  var sh = this.aba(), inicio = sh.getLastRow() + 1;
  sh.getRange(inicio, 1, lista.length, cab.length)
    .setValues(lista.map(function (o) { return self.paraLinha_(o, cab); }));
  lista.forEach(function (o, i) { dados.linhas.push(Object.assign({}, o, { _linha: inicio + i })); });
  var nome = this.tabela.nome;
  lista.forEach(function (o) { Auditoria.registrar(nome, 'inserir', o.id, null, self.limpo_(o)); });
  return lista.map(function (o) { return self.limpo_(o); });
};

Repo.prototype.atualizar = function (id, patch) {
  var dados = this.ler_();
  var idx = -1;
  for (var i = 0; i < dados.linhas.length; i++) if (dados.linhas[i].id === id) { idx = i; break; }
  if (idx < 0) throw Util.erro('Registro não encontrado.');
  var atual = dados.linhas[idx];
  var novo = Object.assign({}, atual, patch, { id: atual.id, atualizadoEm: Util.agora() });
  this.aba().getRange(atual._linha, 1, 1, dados.cab.length).setValues([this.paraLinha_(novo, dados.cab)]);
  dados.linhas[idx] = novo;
  Auditoria.registrar(this.tabela.nome, 'atualizar', atual.id, this.limpo_(atual), this.limpo_(novo));
  return this.limpo_(novo);
};

Repo.prototype.remover = function (ids) {
  ids = Array.isArray(ids) ? ids : [ids];
  var alvo = {};
  ids.forEach(function (id) { alvo[id] = true; });
  var self = this, removidos = this.ler_().linhas.filter(function (o) { return alvo[o.id]; });
  removidos.forEach(function (o) { Auditoria.registrar(self.tabela.nome, 'remover', o.id, self.limpo_(o), null); });
  var linhas = removidos
    .map(function (o) { return o._linha; })
    .sort(function (a, b) { return b - a; });            // de baixo para cima
  var sh = this.aba();
  linhas.forEach(function (l) { sh.deleteRow(l); });
  this._cache = null;
  return linhas.length;
};

;
/* ===== Instalador.gs ===== */
/**
 * Instalador.gs · Cria e atualiza as abas automaticamente.
 *
 * Lê as tabelas declaradas pelos módulos e:
 *  - cria a aba se não existir;
 *  - acrescenta colunas novas NO FINAL (nunca apaga nem move dados);
 *  - roda o "semear" de cada módulo (dados iniciais).
 * É seguro rodar quantas vezes quiser.
 */
var Instalador = {

  tabelas: function () {
    var lista = [];
    Object.keys(Modulos).forEach(function (k) {
      var m = Modulos[k];
      if (m.tabela) lista.push(m.tabela);
      if (m.tabelas) lista = lista.concat(m.tabelas);
    });
    return lista;
  },

  assinatura_: function () {
    return APP.VERSAO + '#' + Instalador.tabelas().map(function (t) {
      return t.nome + ':' + t.colunas.join(',');
    }).join('|');
  },

  /** Versão rápida: só sincroniza se algum módulo mudou de estrutura. */
  garantir: function () {
    var props = PropertiesService.getScriptProperties();
    var ass = Instalador.assinatura_();
    if (props.getProperty('prumo_schema') === ass) return;
    Db.travar(function () { Instalador.sincronizar(); });
  },

  sincronizar: function () {
    Instalador.tabelas().forEach(Instalador.criarTabela);
    Object.keys(Modulos).forEach(function (k) {
      if (typeof Modulos[k].semear === 'function') Modulos[k].semear();
    });
    PropertiesService.getScriptProperties().setProperty('prumo_schema', Instalador.assinatura_());
  },

  criarTabela: function (t) {
    var ss = Db.ss();
    var sh = ss.getSheetByName(t.nome) || ss.insertSheet(t.nome);
    var ultimaCol = sh.getLastColumn();
    var cab = ultimaCol ? sh.getRange(1, 1, 1, ultimaCol).getValues()[0].map(String) : [];
    var faltando = t.colunas.filter(function (c) { return cab.indexOf(c) < 0; });
    if (faltando.length) sh.getRange(1, cab.length + 1, 1, faltando.length).setValues([faltando]);

    var final = cab.concat(faltando);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, final.length)
      .setFontWeight('bold').setBackground('#0D1210').setFontColor('#C8F031');

    // Colunas de texto ficam como "texto puro" (datas e IDs não viram números).
    var naoTexto = t.naoTexto || [];
    var linhas = sh.getMaxRows() - 1;
    if (linhas > 0) {
      final.forEach(function (c, i) {
        if (naoTexto.indexOf(c) < 0) sh.getRange(2, i + 1, linhas, 1).setNumberFormat('@');
      });
    }
  }
};

;
/* ===== Main.gs ===== */
/**
 * Main.gs · Ponto de entrada do Web App e API pública.
 *
 * SEGURANÇA: o navegador só consegue chamar funções globais. Por isso
 * existem apenas 4 portas de entrada (apiStatus, apiCriarPin, apiLogin
 * e api). Toda a lógica fica dentro de objetos, inacessível de fora.
 */

function doGet() {
  var t = HtmlService.createTemplateFromFile('Index');
  t.app = APP;
  var pagina = t.evaluate()
    .setTitle(APP.NOME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  if (APP.ICONE_URL) {
    try { pagina.setFaviconUrl(APP.ICONE_URL); } catch (e) { console.error('Ícone: ' + e); }
  }
  return pagina;
}

/** Inclui um arquivo HTML dentro de outro (usado no Index). */
function include(nome) {
  return HtmlService.createHtmlOutputFromFile(nome).getContent();
}

/** Dados públicos do app (nome, versão, autor) para a interface. */
function infoPublica() {
  return JSON.stringify({ nome: APP.NOME, slogan: APP.SLOGAN, versao: APP.VERSAO, autor: APP.AUTOR })
    .replace(/</g, '\\u003c');
}

/** Inclui todos os módulos de interface listados em APP.FRONT_MODULOS. */
function includeModulos() {
  return APP.FRONT_MODULOS.map(function (n) { return include(n); }).join('\n');
}

// ------------------------- API pública -------------------------

function apiStatus() {
  return Http.responder(function () {
    Instalador.garantir();
    return Auth.status();
  });
}

function apiCriarPin(nome, pin) {
  return Http.responder(function () {
    Instalador.garantir();
    return Db.travar(function () { return Auth.criarPin(nome, pin); });
  });
}

function apiLogin(pin) {
  return Http.responder(function () { return Auth.login(pin); });
}

/** Porta única para todas as ações: api(token, 'modulo.acao', dados) */
function api(token, acao, dados) {
  return Http.responder(function () {
    Auth.exigir(token);
    return Roteador.executar(acao, dados || {}, { token: token });
  });
}

// ------------------------- Manutenção -------------------------

/** Rode UMA vez pelo editor: cria abas, categorias e o gatilho diário. */
function setup() {
  Instalador.sincronizar();
  Notificador.instalarGatilho();
  return APP.NOME + ' instalado com sucesso.';
}

/** Executado pelo gatilho diário: gera alertas e envia e-mail. */
function jobDiario() {
  Db.travar(function () { Notificador.executar(); });
}

// ------------------------- Internos -------------------------

var Http = {
  responder: function (fn) {
    try {
      Roteador.ultimoLote = null;
      var data = fn();
      return JSON.stringify({ ok: true, data: data, lote: Roteador.ultimoLote });
    } catch (e) {
      if (!e || !e.amigavel) console.error(e && e.stack ? e.stack : e);
      return JSON.stringify({
        ok: false,
        erro: e && e.amigavel ? e.message : 'Algo deu errado. Tente novamente em instantes.',
        codigo: (e && e.codigo) || null
      });
    }
  }
};

var Roteador = {
  ultimoLote: null,
  executar: function (acao, dados, ctx) {
    var partes = String(acao || '').split('.');
    if (partes.length !== 2) throw Util.erro('Ação inválida.');
    var mod = Modulos[partes[0]];
    var fn = mod && mod.acoes && mod.acoes[partes[1]];
    if (typeof fn !== 'function') throw Util.erro('Ação não encontrada: ' + acao);
    if (typeof dados !== 'object' || Array.isArray(dados)) dados = {};
    return Db.travar(function () {
      Auditoria.iniciar(acao);
      var r;
      try { r = fn(dados, ctx); }
      catch (e) { Auditoria.finalizar(true); throw e; }
      Roteador.ultimoLote = Auditoria.finalizar(false);
      return r;
    });
  }
};

;
/* ===== Mod_Ajustes.gs ===== */
/**
 * Mod_Ajustes.gs · Preferências do usuário (guardadas nas Propriedades do Script).
 */
var Ajustes = {
  PADRAO: {
    nome: '',
    email: '',
    emailAtivo: true,
    diasAviso: 3,
    dicaSemanal: true
  },

  obter: function () {
    var bruto = PropertiesService.getScriptProperties().getProperty('prumo_ajustes');
    var salvo = {};
    try { salvo = bruto ? JSON.parse(bruto) : {}; } catch (e) { salvo = {}; }
    return Object.assign({}, Ajustes.PADRAO, salvo);
  },

  salvarParcial: function (patch) {
    var novo = Object.assign(Ajustes.obter(), patch);
    PropertiesService.getScriptProperties().setProperty('prumo_ajustes', JSON.stringify(novo));
    return novo;
  },

  emailPadrao: function () {
    try { return Session.getEffectiveUser().getEmail() || ''; } catch (e) { return ''; }
  }
};

var Modulos = Modulos || {};
Modulos.ajustes = {
  acoes: {
    obter: function () {
      var a = Ajustes.obter();
      return Object.assign(a, {
        email: a.email || Ajustes.emailPadrao(),
        planilhaUrl: Db.ss().getUrl(),
        gatilhoAtivo: Notificador.gatilhoAtivo(),
        versao: APP.VERSAO
      });
    },

    salvar: function (d) {
      var patch = {};
      if ('nome' in d) patch.nome = Util.texto(d.nome, 'seu nome', { max: 40, obrigatorio: true });
      if ('email' in d) {
        var em = Util.texto(d.email, 'e-mail', { max: 120 });
        if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) throw Util.erro('E-mail inválido.');
        patch.email = em;
      }
      if ('emailAtivo' in d) patch.emailAtivo = Util.bool(d.emailAtivo);
      if ('dicaSemanal' in d) patch.dicaSemanal = Util.bool(d.dicaSemanal);
      if ('diasAviso' in d) patch.diasAviso = Util.numero(d.diasAviso, 'Dias de aviso', { min: 0, max: 15, inteiro: true });
      return Ajustes.salvarParcial(patch);
    },

    ativarNotificacoes: function () {
      Notificador.instalarGatilho();
      return { gatilhoAtivo: true };
    },

    /** CSV com todos os lançamentos (abre no Excel/Sheets). */
    exportarCsv: function () {
      var cats = Categorias.mapa();
      var q = function (v) { return '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"'; };
      var linhas = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Valor', 'Situação', 'Pagamento', 'Parcela', 'Obs'].map(q).join(';')];
      Lancamentos.repo().todos()
        .sort(function (a, b) { return a.data < b.data ? -1 : 1; })
        .forEach(function (l) {
          linhas.push([
            l.data, l.tipo, l.descricao, (cats[l.categoriaId] || {}).nome || '',
            String(Util.arred(l.valor)).replace('.', ','), l.status, l.formaPagamento,
            l.totalParcelas ? l.parcela + '/' + l.totalParcelas : '', l.obs
          ].map(q).join(';'));
        });
      return { nome: 'prumo-lancamentos-' + Util.hoje() + '.csv', conteudo: '﻿' + linhas.join('\r\n') };
    }
  }
};

;
/* ===== Mod_Categorias.gs ===== */
/**
 * Mod_Categorias.gs · Categorias de receitas e despesas.
 *
 * "grupo" liga cada despesa à regra 50/30/20 da educação financeira:
 *   necessidade (50%) · desejo (30%) · poupanca (20%)
 */
var Categorias = {
  TABELA: {
    nome: 'Categorias',
    prefixo: 'C',
    colunas: ['id', 'nome', 'tipo', 'icone', 'cor', 'grupo', 'ordem', 'ativo', 'criadoEm', 'atualizadoEm'],
    naoTexto: ['ordem', 'ativo']
  },
  GRUPOS: ['necessidade', 'desejo', 'poupanca', 'receita'],

  PADRAO: [
    // Despesas — necessidades
    ['Moradia', 'despesa', 'house-door', '#7C9CFF', 'necessidade'],
    ['Mercado', 'despesa', 'basket2', '#3DDC97', 'necessidade'],
    ['Contas da casa', 'despesa', 'lightning-charge', '#FFC145', 'necessidade'],
    ['Transporte', 'despesa', 'car-front', '#5CC8FF', 'necessidade'],
    ['Saúde', 'despesa', 'heart-pulse', '#FF6B81', 'necessidade'],
    ['Educação', 'despesa', 'mortarboard', '#A78BFA', 'necessidade'],
    ['Dívidas e empréstimos', 'despesa', 'bank', '#FF8A5B', 'necessidade'],
    // Despesas — desejos
    ['Restaurantes e delivery', 'despesa', 'cup-hot', '#FF9F43', 'desejo'],
    ['Lazer', 'despesa', 'controller', '#F368E0', 'desejo'],
    ['Compras', 'despesa', 'bag', '#E879F9', 'desejo'],
    ['Assinaturas', 'despesa', 'play-btn', '#FD79A8', 'desejo'],
    ['Cuidados pessoais', 'despesa', 'stars', '#FDA7DF', 'desejo'],
    ['Pets', 'despesa', 'heart', '#F8A5C2', 'desejo'],
    ['Outros gastos', 'despesa', 'three-dots', '#94A3B8', 'desejo'],
    // Despesas — poupança
    ['Investimentos e reserva', 'despesa', 'piggy-bank', '#C8F031', 'poupanca'],
    // Receitas
    ['Salário', 'receita', 'briefcase', '#3DDC97', 'receita'],
    ['Comissão', 'receita', 'percent', '#C8F031', 'receita'],
    ['Renda extra', 'receita', 'lightning', '#5CC8FF', 'receita'],
    ['Rendimentos', 'receita', 'graph-up-arrow', '#A78BFA', 'receita'],
    ['Vendas', 'receita', 'shop', '#FFC145', 'receita'],
    ['Outras receitas', 'receita', 'plus-circle', '#94A3B8', 'receita']
  ],

  repo: function () { return Db.repo(Categorias.TABELA); },

  mapa: function () {
    var m = {};
    Categorias.repo().todos().forEach(function (c) { m[c.id] = c; });
    return m;
  },

  primeiraDoGrupo: function (grupo) {
    return Categorias.repo().todos(function (c) { return c.grupo === grupo && c.ativo !== false; })[0] || null;
  }
};

var Modulos = Modulos || {};
Modulos.categorias = {
  tabela: Categorias.TABELA,

  semear: function () {
    var repo = Categorias.repo();
    if (repo.todos().length) return;
    repo.inserir(Categorias.PADRAO.map(function (c, i) {
      return { nome: c[0], tipo: c[1], icone: c[2], cor: c[3], grupo: c[4], ordem: i + 1, ativo: true };
    }));
  },

  acoes: {
    listar: function () {
      return Categorias.repo().todos().sort(function (a, b) { return (a.ordem || 0) - (b.ordem || 0); });
    },

    salvar: function (d) {
      var tipo = Util.opcao(d.tipo, ['receita', 'despesa'], 'Tipo');
      var dados = {
        nome: Util.texto(d.nome, 'o nome da categoria', { max: 40, obrigatorio: true }),
        tipo: tipo,
        icone: /^[a-z0-9-]{1,40}$/.test(d.icone || '') ? d.icone : 'tag',
        cor: /^#[0-9a-fA-F]{6}$/.test(d.cor || '') ? d.cor : '#94A3B8',
        grupo: tipo === 'receita' ? 'receita' : Util.opcao(d.grupo, ['necessidade', 'desejo', 'poupanca'], 'Grupo', 'desejo'),
        ativo: d.ativo === undefined ? true : Util.bool(d.ativo)
      };
      var repo = Categorias.repo();
      if (d.id) {
        var atual = repo.porId(d.id);
        if (!atual) throw Util.erro('Categoria não encontrada.');
        if (atual.tipo !== tipo) throw Util.erro('Não é possível mudar o tipo de uma categoria em uso.');
        return repo.atualizar(d.id, dados);
      }
      dados.ordem = repo.todos().length + 1;
      return repo.inserir(dados)[0];
    },

    /** Em uso → apenas desativa (o histórico continua correto). */
    remover: function (d) {
      var emUso = Lancamentos.repo().todos(function (l) { return l.categoriaId === d.id; }).length;
      if (emUso) {
        Categorias.repo().atualizar(d.id, { ativo: false });
        return { desativada: true };
      }
      Categorias.repo().remover(d.id);
      return { removida: true };
    }
  }
};

;
/* ===== Mod_Contas.gs ===== */
/**
 * Mod_Contas.gs · Contas bancárias, dinheiro em mãos, cartões de crédito,
 * transferências e faturas.
 *
 * Regras:
 *  - Saldo de uma conta = saldo inicial + receitas recebidas − despesas pagas
 *    ± transferências confirmadas.
 *  - Compra no cartão conta como despesa no mês da compra (orçamentos e
 *    50/30/20), mas só sai do banco quando a FATURA é paga.
 *  - Pagar fatura = transferência do banco para o cartão.
 *  - Transferências "automáticas" (ex.: portabilidade do salário) são
 *    confirmadas sozinhas quando chega a data.
 */
var Contas = {
  TABELA: {
    nome: 'Contas',
    prefixo: 'K',
    colunas: ['id', 'nome', 'tipo', 'instituicao', 'icone', 'cor', 'saldoInicial', 'limite', 'diaFechamento',
      'diaVencimento', 'contaPagamentoId', 'padrao', 'ativo', 'ordem', 'criadoEm', 'atualizadoEm'],
    naoTexto: ['saldoInicial', 'limite', 'diaFechamento', 'diaVencimento', 'padrao', 'ativo', 'ordem']
  },
  TIPOS: ['corrente', 'poupanca', 'carteira', 'credito', 'investimento'],
  ICONE: { corrente: 'bank', poupanca: 'piggy-bank', carteira: 'wallet2', credito: 'credit-card', investimento: 'graph-up-arrow' },

  repo: function () { return Db.repo(Contas.TABELA); },
  mapa: function () {
    var m = {};
    Contas.repo().todos().forEach(function (c) { m[c.id] = c; });
    return m;
  },
  ehCartao: function (id, mapa) {
    var c = (mapa || Contas.mapa())[id];
    return !!c && c.tipo === 'credito';
  },

  /** Conta válida e ativa (ou erro amigável). */
  validar: function (id, tipoLancamento) {
    var c = Contas.repo().porId(id);
    if (!c || c.ativo === false) throw Util.erro('Conta não encontrada ou desativada.');
    if (tipoLancamento === 'receita' && c.tipo === 'credito') throw Util.erro('Receitas não podem entrar no cartão de crédito. Escolha uma conta ou o dinheiro.');
    return c;
  },

  // ------------------------- Faturas -------------------------
  /** Mês da fatura (mês do VENCIMENTO) em que cai uma compra feita em "data". */
  faturaMes: function (data, c) {
    var dia = Number(data.slice(8, 10)), mes = data.slice(0, 7);
    var fech = Number(c.diaFechamento) || 1, venc = Number(c.diaVencimento) || 10;
    var mesFechamento = dia < fech ? mes : Util.mesMais(mes, 1);
    return venc > fech ? mesFechamento : Util.mesMais(mesFechamento, 1);
  },

  datasFatura: function (c, mes) {
    var fech = Number(c.diaFechamento) || 1, venc = Number(c.diaVencimento) || 10;
    var mesFech = venc > fech ? mes : Util.mesMais(mes, -1);
    var dia = function (m, d) { return m + '-' + ('0' + Math.min(d, Util.diasNoMes(m))).slice(-2); };
    return { fechamento: dia(mesFech, fech), vencimento: dia(mes, venc) };
  },

  fatura: function (c, mes, lancs, transfs) {
    var hoje = Util.hoje();
    var itens = lancs.filter(function (l) { return l.contaId === c.id && l.tipo === 'despesa' && l.faturaMes === mes; })
      .sort(function (a, b) { return a.data < b.data ? 1 : -1; });
    var total = Util.soma(itens);
    var pago = Util.soma(transfs, function (t) { return t.destinoId === c.id && t.tipo === 'fatura' && t.faturaMes === mes && t.status === 'pago'; });
    var d = Contas.datasFatura(c, mes);
    var restante = Util.arred(Math.max(0, total - pago));
    var atual = Contas.faturaMes(hoje, c);
    var estado = total <= 0 ? 'vazia' : restante <= 0 ? 'paga' : hoje > d.vencimento ? 'atrasada'
      : hoje >= d.fechamento ? 'fechada' : mes > atual ? 'futura' : 'aberta';
    return { contaId: c.id, mes: mes, itens: itens, total: total, pago: pago, restante: restante,
      fechamento: d.fechamento, vencimento: d.vencimento, estado: estado };
  },

  /** Marca as compras da fatura como pagas (ou pendentes) conforme os pagamentos. */
  sincronizarFatura: function (contaId, mes) {
    var c = Contas.repo().porId(contaId);
    if (!c || c.tipo !== 'credito') return;
    var f = Contas.fatura(c, mes, Lancamentos.repo().todos(), Transferencias.repo().todos());
    var status = f.estado === 'paga' ? 'pago' : 'pendente';
    f.itens.forEach(function (l) { if (l.status !== status) Lancamentos.repo().atualizar(l.id, { status: status }); });
  },

  // ------------------------- Saldos -------------------------
  saldos: function (contas, lancs, transfs) {
    var fimMes = Util.mesAtual() + '-31', hoje = Util.hoje(), s = {};
    contas.forEach(function (c) { var i = Number(c.saldoInicial) || 0; s[c.id] = { tipo: c.tipo, atual: i, previsto: i }; });
    var aplicar = function (id, v, item) {
      var x = s[id]; if (!x) return;
      if (x.tipo === 'credito') {
        // Ocupa o limite: compras já feitas e parcelas futuras. Fixos mensais futuros ainda não existem.
        if (item.data <= hoje || item.status === 'pago' || (item.grupoId && item.recorrencia !== 'mensal' && item.tipo)) { x.atual += v; x.previsto += v; }
        return;
      }
      if (item.status === 'pago') { x.atual += v; x.previsto += v; }
      else if (item.data <= fimMes) x.previsto += v;
    };
    lancs.forEach(function (l) { if (l.contaId) aplicar(l.contaId, (l.tipo === 'receita' ? 1 : -1) * Number(l.valor), l); });
    transfs.forEach(function (t) { aplicar(t.origemId, -Number(t.valor), t); aplicar(t.destinoId, Number(t.valor), t); });
    Object.keys(s).forEach(function (k) { s[k].atual = Util.arred(s[k].atual); s[k].previsto = Util.arred(s[k].previsto); });
    return s;
  },

  /** Visão completa: contas com saldo, cartões com fatura e totais. */
  resumo: function (lancs, transfs) {
    lancs = lancs || Lancamentos.repo().todos();
    transfs = transfs || Transferencias.repo().todos();
    var contas = Contas.repo().todos(function (c) { return c.ativo !== false; })
      .sort(function (a, b) { return (Number(a.ordem) || 0) - (Number(b.ordem) || 0); });
    var s = Contas.saldos(contas, lancs, transfs), hoje = Util.hoje();
    var r = { contas: [], cartoes: [], totais: { disponivel: 0, previsto: 0, investido: 0, faturas: 0, dividaCartoes: 0 } };

    contas.forEach(function (c) {
      var base = { id: c.id, nome: c.nome, tipo: c.tipo, instituicao: c.instituicao, icone: c.icone || Contas.ICONE[c.tipo], cor: c.cor || '#94A3B8', padrao: Util.bool(c.padrao) };
      if (c.tipo === 'credito') {
        var mesAtual = Contas.faturaMes(hoje, c);
        var anterior = Contas.fatura(c, Util.mesMais(mesAtual, -1), lancs, transfs);
        var atual = Contas.fatura(c, mesAtual, lancs, transfs);
        var aPagar = anterior.restante > 0 ? anterior : atual;
        var divida = Util.arred(-s[c.id].atual);
        var limite = Number(c.limite) || 0;
        r.cartoes.push(Object.assign(base, {
          limite: limite, usado: Math.max(0, divida), disponivel: Util.arred(limite - Math.max(0, divida)),
          pctUsado: limite > 0 ? Math.round(Math.max(0, divida) / limite * 100) : 0,
          diaFechamento: c.diaFechamento, diaVencimento: c.diaVencimento, contaPagamentoId: c.contaPagamentoId,
          faturaAtual: Contas.semItens_(atual), faturaAPagar: Contas.semItens_(aPagar)
        }));
        r.totais.faturas += aPagar.restante;
        r.totais.dividaCartoes += Math.max(0, divida);
      } else {
        r.contas.push(Object.assign(base, { saldo: s[c.id].atual, previsto: s[c.id].previsto }));
        if (c.tipo === 'investimento') r.totais.investido += s[c.id].atual;
        else { r.totais.disponivel += s[c.id].atual; r.totais.previsto += s[c.id].previsto; }
      }
    });
    Object.keys(r.totais).forEach(function (k) { r.totais[k] = Util.arred(r.totais[k]); });
    return r;
  },

  semItens_: function (f) { var x = Object.assign({}, f); x.qtd = f.itens.length; delete x.itens; return x; },

  /** Confirma transferências automáticas cuja data chegou. */
  autoConfirmar: function () {
    var hoje = Util.hoje(), repo = Transferencias.repo(), n = 0;
    repo.todos(function (t) { return t.status === 'pendente' && Util.bool(t.automatica) && t.data <= hoje; })
      .forEach(function (t) { repo.atualizar(t.id, { status: 'pago' }); n++; });
    return n;
  }
};

var Transferencias = {
  TABELA: {
    nome: 'Transferencias',
    prefixo: 'T',
    colunas: ['id', 'tipo', 'data', 'valor', 'origemId', 'destinoId', 'descricao', 'status', 'automatica',
      'faturaMes', 'grupoId', 'parcela', 'totalParcelas', 'criadoEm', 'atualizadoEm'],
    naoTexto: ['valor', 'automatica', 'parcela', 'totalParcelas']
  },
  repo: function () { return Db.repo(Transferencias.TABELA); }
};

var Modulos = Modulos || {};
Modulos.contas = {
  tabelas: [Contas.TABELA, Transferencias.TABELA],

  semear: function () {
    if (Contas.repo().todos().length) return;
    Contas.repo().inserir({ nome: 'Dinheiro', tipo: 'carteira', instituicao: 'Em mãos', icone: 'wallet2', cor: '#3DDC97',
      saldoInicial: 0, padrao: false, ativo: true, ordem: 1 });
  },

  acoes: {
    listar: function () {
      Contas.autoConfirmar();
      return Contas.resumo();
    },

    salvar: function (d) {
      var tipo = Util.opcao(d.tipo, Contas.TIPOS, 'Tipo de conta');
      var dados = {
        nome: Util.texto(d.nome, 'o nome da conta', { max: 40, obrigatorio: true }),
        tipo: tipo,
        instituicao: Util.texto(d.instituicao, 'a instituição', { max: 40 }),
        icone: /^[a-z0-9-]{1,40}$/.test(d.icone || '') ? d.icone : Contas.ICONE[tipo],
        cor: /^#[0-9a-fA-F]{6}$/.test(d.cor || '') ? d.cor : '#7C9CFF',
        padrao: Util.bool(d.padrao) && tipo !== 'credito'
      };
      if (tipo === 'credito') {
        dados.limite = Util.arred(Util.numero(d.limite || 0, 'Limite', { min: 0, max: 1e8 }));
        dados.diaFechamento = Util.numero(d.diaFechamento, 'Dia de fechamento', { min: 1, max: 31, inteiro: true });
        dados.diaVencimento = Util.numero(d.diaVencimento, 'Dia de vencimento', { min: 1, max: 31, inteiro: true });
        if (dados.diaFechamento === dados.diaVencimento) throw Util.erro('Fechamento e vencimento não podem ser no mesmo dia.');
        if (d.contaPagamentoId) {
          var cp = Contas.repo().porId(d.contaPagamentoId);
          if (!cp || cp.tipo === 'credito') throw Util.erro('Escolha uma conta bancária para pagar a fatura.');
          dados.contaPagamentoId = cp.id;
        } else dados.contaPagamentoId = '';
      }
      var repo = Contas.repo();
      if (dados.padrao) repo.todos(function (c) { return Util.bool(c.padrao) && c.id !== d.id; })
        .forEach(function (c) { repo.atualizar(c.id, { padrao: false }); });

      if (d.id) {
        var atual = repo.porId(d.id);
        if (!atual) throw Util.erro('Conta não encontrada.');
        if ((atual.tipo === 'credito') !== (tipo === 'credito')) throw Util.erro('Não é possível transformar conta em cartão (ou o contrário). Crie uma nova.');
        var salvo = repo.atualizar(d.id, dados);
        if (tipo === 'credito') {
          // Mudou fechamento/vencimento: recalcula a fatura das compras ainda não pagas.
          Lancamentos.repo().todos(function (l) { return l.contaId === d.id && l.status === 'pendente'; }).forEach(function (l) {
            var fm = Contas.faturaMes(l.data, salvo);
            if (fm !== l.faturaMes) Lancamentos.repo().atualizar(l.id, { faturaMes: fm });
          });
        }
        return salvo;
      }
      dados.saldoInicial = tipo === 'credito' ? 0 : Util.arred(Util.numero(d.saldoInicial || 0, 'Saldo', { min: -1e9, max: 1e9 }));
      dados.ativo = true;
      dados.ordem = repo.todos().length + 1;
      var nova = repo.inserir(dados)[0];
      // Dívida já existente no cartão (fatura em aberto antes de começar a usar o Prumo)
      if (tipo === 'credito' && Number(d.faturaInicial) > 0) {
        var cat = Categorias.repo().todos(function (c) { return c.nome === 'Outros gastos'; })[0] || Categorias.primeiraDoGrupo('desejo');
        Lancamentos.criar({ tipo: 'despesa', categoriaId: cat.id, valor: Number(d.faturaInicial), data: Util.hoje(),
          descricao: 'Saldo anterior da fatura', contaId: nova.id, modo: 'unico' });
      }
      return nova;
    },

    remover: function (d) {
      var repo = Contas.repo(), c = repo.porId(d.id);
      if (!c) throw Util.erro('Conta não encontrada.');
      var usada = Lancamentos.repo().todos(function (l) { return l.contaId === d.id; }).length +
        Transferencias.repo().todos(function (t) { return t.origemId === d.id || t.destinoId === d.id; }).length;
      if (usada) { repo.atualizar(d.id, { ativo: false, padrao: false }); return { desativada: true }; }
      repo.remover(d.id);
      return { removida: true };
    },

    /** Informe o saldo real (do app do banco) e o Prumo acerta a diferença. */
    ajustarSaldo: function (d) {
      var c = Contas.repo().porId(d.id);
      if (!c || c.tipo === 'credito') throw Util.erro('Conta não encontrada.');
      var real = Util.arred(Util.numero(d.saldoReal, 'Saldo', { min: -1e9, max: 1e9 }));
      var calc = Contas.saldos([c], Lancamentos.repo().todos(), Transferencias.repo().todos())[c.id].atual;
      var dif = Util.arred(real - calc);
      if (dif) Contas.repo().atualizar(c.id, { saldoInicial: Util.arred((Number(c.saldoInicial) || 0) + dif) });
      return { diferenca: dif, saldo: real };
    },

    transferir: function (d) {
      var origem = Contas.validar(d.origemId), destino = Contas.validar(d.destinoId);
      if (origem.id === destino.id) throw Util.erro('Origem e destino precisam ser diferentes.');
      if (origem.tipo === 'credito') throw Util.erro('Não é possível transferir a partir do cartão de crédito.');
      if (destino.tipo === 'credito') throw Util.erro('Para o cartão, use "Pagar fatura".');
      var valor = Util.arred(Util.numero(d.valor, 'Valor', { min: 0.01, max: 1e9 }));
      var data = Util.data(d.data || Util.hoje(), 'Data');
      var meses = d.repetir ? Util.numero(d.meses || 12, 'Meses', { min: 2, max: APP.MAX_MESES_RECORRENCIA, inteiro: true }) : 1;
      var automatica = Util.bool(d.automatica);
      var hoje = Util.hoje(), grupo = meses > 1 ? Util.id('R') : '';
      var descricao = Util.texto(d.descricao, 'a descrição', { max: 60 }) || ('Transferência ' + origem.nome + ' → ' + destino.nome);
      var linhas = [];
      for (var i = 0; i < meses; i++) {
        var dt = Util.addMeses(data, i);
        linhas.push({ tipo: 'transferencia', data: dt, valor: valor, origemId: origem.id, destinoId: destino.id, descricao: descricao,
          status: dt <= hoje ? 'pago' : 'pendente', automatica: automatica, faturaMes: '',
          grupoId: grupo, parcela: meses > 1 ? i + 1 : '', totalParcelas: meses > 1 ? meses : '' });
      }
      return { criadas: Transferencias.repo().inserir(linhas).length };
    },

    transferenciasMes: function (d) {
      var mes = Util.mes(d.mes || Util.mesAtual());
      return Transferencias.repo().todos(function (t) { return Util.mesDe(t.data) === mes; })
        .sort(function (a, b) { return a.data < b.data ? 1 : -1; });
    },

    confirmarTransferencia: function (d) {
      var t = Transferencias.repo().porId(d.id);
      if (!t) throw Util.erro('Transferência não encontrada.');
      var novo = Transferencias.repo().atualizar(t.id, { status: t.status === 'pago' ? 'pendente' : 'pago' });
      if (t.tipo === 'fatura') Contas.sincronizarFatura(t.destinoId, t.faturaMes);
      return novo;
    },

    removerTransferencia: function (d) {
      var repo = Transferencias.repo(), t = repo.porId(d.id);
      if (!t) throw Util.erro('Transferência não encontrada.');
      var escopo = Util.opcao(d.escopo, ['este', 'futuros', 'todos'], 'Escopo', 'este');
      var ids = (!t.grupoId || escopo === 'este') ? [t.id] : repo.todos(function (x) {
        return x.grupoId === t.grupoId && (escopo === 'todos' || Number(x.parcela) >= Number(t.parcela));
      }).map(function (x) { return x.id; });
      var n = repo.remover(ids);
      if (t.tipo === 'fatura') Contas.sincronizarFatura(t.destinoId, t.faturaMes);
      return { removidas: n };
    },

    fatura: function (d) {
      var c = Contas.repo().porId(d.contaId);
      if (!c || c.tipo !== 'credito') throw Util.erro('Cartão não encontrado.');
      var mes = d.mes ? Util.mes(d.mes) : Contas.faturaMes(Util.hoje(), c);
      var transfs = Transferencias.repo().todos();
      var f = Contas.fatura(c, mes, Lancamentos.repo().todos(), transfs);
      f.pagamentos = transfs.filter(function (t) { return t.destinoId === c.id && t.tipo === 'fatura' && t.faturaMes === mes; });
      f.cartao = { id: c.id, nome: c.nome, cor: c.cor, contaPagamentoId: c.contaPagamentoId };
      return f;
    },

    pagarFatura: function (d) {
      var c = Contas.repo().porId(d.contaId);
      if (!c || c.tipo !== 'credito') throw Util.erro('Cartão não encontrado.');
      var origem = Contas.validar(d.origemId);
      if (origem.tipo === 'credito') throw Util.erro('Pague a fatura com uma conta ou dinheiro.');
      var mes = Util.mes(d.mes);
      var valor = Util.arred(Util.numero(d.valor, 'Valor', { min: 0.01, max: 1e9 }));
      var data = Util.data(d.data || Util.hoje(), 'Data');
      Transferencias.repo().inserir({ tipo: 'fatura', data: data, valor: valor, origemId: origem.id, destinoId: c.id,
        descricao: 'Fatura ' + c.nome + ' · ' + Insights.nomeMes(mes), status: data <= Util.hoje() ? 'pago' : 'pendente',
        automatica: true, faturaMes: mes, grupoId: '', parcela: '', totalParcelas: '' });
      Contas.sincronizarFatura(c.id, mes);
      return Contas.semItens_(Contas.fatura(c, mes, Lancamentos.repo().todos(), Transferencias.repo().todos()));
    },

    /** Movimentação de uma conta (lançamentos + transferências), mais recentes primeiro. */
    extrato: function (d) {
      var c = Contas.repo().porId(d.id);
      if (!c) throw Util.erro('Conta não encontrada.');
      var mapa = Contas.mapa(), cats = Categorias.mapa(), lista = [];
      Lancamentos.repo().todos(function (l) { return l.contaId === c.id; }).forEach(function (l) {
        var cat = cats[l.categoriaId] || {};
        lista.push({ id: l.id, origem: 'lancamento', data: l.data, descricao: l.descricao, status: l.status,
          valor: (l.tipo === 'receita' ? 1 : -1) * Number(l.valor), icone: cat.icone || 'tag', cor: cat.cor || '#94A3B8',
          detalhe: (cat.nome || '') + (l.totalParcelas && l.recorrencia !== 'mensal' ? ' · ' + l.parcela + '/' + l.totalParcelas : '') });
      });
      Transferencias.repo().todos(function (t) { return t.origemId === c.id || t.destinoId === c.id; }).forEach(function (t) {
        var sai = t.origemId === c.id, outra = mapa[sai ? t.destinoId : t.origemId] || {};
        lista.push({ id: t.id, origem: 'transferencia', data: t.data, descricao: t.descricao, status: t.status,
          valor: (sai ? -1 : 1) * Number(t.valor), icone: t.tipo === 'fatura' ? 'credit-card' : 'arrow-left-right', cor: '#7C9CFF',
          detalhe: (sai ? 'Para ' : 'De ') + (outra.nome || '—') });
      });
      lista.sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : 0; });
      return { conta: { id: c.id, nome: c.nome, tipo: c.tipo }, itens: lista.slice(0, Number(d.limite) || 120) };
    }
  },

  /** Avisos de fatura (vencendo/atrasada) e limite do cartão quase no fim. */
  alertas: function (ctx) {
    var lista = [], limiteData = Util.addDias(ctx.hoje, ctx.ajustes.diasAviso);
    var r = Contas.resumo(ctx.lancamentos, Transferencias.repo().todos());
    r.cartoes.forEach(function (c) {
      var f = c.faturaAPagar, venc = f.vencimento.split('-').reverse().join('/');
      if (f.restante > 0 && f.estado === 'atrasada') {
        lista.push({ tipo: 'atraso', chave: 'fatatraso:' + c.id + ':' + f.mes, titulo: 'Fatura em atraso',
          mensagem: 'Fatura ' + c.nome + ' de ' + Util.moeda(f.restante) + ' venceu em ' + venc + '. Pague para evitar juros do rotativo.' });
      } else if (f.restante > 0 && f.vencimento <= limiteData) {
        var dias = Util.diffDias(ctx.hoje, f.vencimento);
        lista.push({ tipo: 'vencimento', chave: 'fat:' + c.id + ':' + f.mes + ':' + f.vencimento,
          titulo: dias === 0 ? 'Fatura vence hoje' : 'Fatura vence em ' + dias + (dias > 1 ? ' dias' : ' dia'),
          mensagem: c.nome + ': ' + Util.moeda(f.restante) + ' (vencimento ' + venc + ').' });
      }
      if (c.limite > 0 && c.pctUsado >= 90) {
        lista.push({ tipo: 'orcamento', chave: 'lim90:' + c.id + ':' + ctx.hoje.slice(0, 7), titulo: 'Limite do cartão quase no fim',
          mensagem: c.nome + ': ' + c.pctUsado + '% do limite usado. Disponível: ' + Util.moeda(c.disponivel) + '.' });
      }
    });
    return lista;
  }
};

;
/* ===== Mod_Educacao.gs ===== */
/**
 * Mod_Educacao.gs · Educação financeira personalizada.
 *
 *  - Saude: nota de 0 a 100 calculada com os SEUS dados
 *  - Regra 50/30/20 aplicada ao seu mês
 *  - Insights automáticos (o que mudou, onde prestar atenção)
 *  - Trilha de lições curtas com progresso + dicas diárias
 */

// ------------------------- Nota de saúde financeira -------------------------
var Saude = {
  calcular: function (mes, todos, cats) {
    var hoje = Util.hoje();
    var doMes = Lancamentos.doMes(mes, todos);
    var rec = Util.soma(doMes, function (l) { return l.tipo === 'receita'; });
    var desp = Util.soma(doMes, function (l) { return l.tipo === 'despesa'; });
    var clamp = function (v) { return Math.max(0, Math.min(1, v)); };
    var fatores = [];

    // 1. Taxa de poupança (30 pts) — meta: 20% da renda
    var taxa = rec > 0 ? (rec - desp) / rec : (desp > 0 ? -1 : 0);
    var p1 = Math.round(clamp(taxa / 0.2) * 30);
    fatores.push({ id: 'poupanca', titulo: 'Sobra do mês', pontos: p1, max: 30, valor: rec > 0 ? Util.pct(taxa) + ' da renda' : 'sem receitas',
      dica: taxa >= 0.2 ? 'Ótimo! Você guarda 20% ou mais do que ganha.' : taxa > 0 ? 'Tente chegar a 20% de sobra. Comece cortando um "desejo".' : 'Suas despesas estão iguais ou maiores que a renda. Priorize cortar gastos.' });

    // 2. Orçamentos respeitados (20 pts)
    var orc = Orcamentos.status(mes, todos, cats);
    var p2 = orc.length ? Math.round(orc.filter(function (o) { return o.pct <= 100; }).length / orc.length * 20) : 6;
    fatores.push({ id: 'orcamentos', titulo: 'Orçamentos', pontos: p2, max: 20,
      valor: orc.length ? orc.filter(function (o) { return o.pct <= 100; }).length + ' de ' + orc.length + ' no limite' : 'nenhum criado',
      dica: orc.length ? (p2 === 20 ? 'Todos os limites respeitados. Disciplina de ouro!' : 'Revise as categorias que estouraram.') : 'Crie limites para as categorias onde você mais gasta.' });

    // 3. Reserva de emergência (25 pts) — meta: 6 meses de despesas
    var media = Saude.mediaDespesas(mes, todos) || desp;
    var reserva = Metas.reservaAtual();
    var meses = media > 0 ? reserva / media : 0;
    var p3 = Math.round(clamp(meses / 6) * 25);
    fatores.push({ id: 'reserva', titulo: 'Reserva de emergência', pontos: p3, max: 25,
      valor: meses.toFixed(1).replace('.', ',') + ' de 6 meses',
      dica: meses >= 6 ? 'Reserva completa. Agora seus investimentos podem mirar o longo prazo.' : 'Crie uma meta do tipo "reserva" e faça aportes mensais.' });

    // 4. Contas em dia (15 pts)
    var contas = Contas.mapa();
    var atrasadas = todos.filter(function (l) {
      return l.tipo === 'despesa' && l.status === 'pendente' && l.data < hoje && !(contas[l.contaId] && contas[l.contaId].tipo === 'credito');
    }).length + Contas.resumo(todos).cartoes.filter(function (c) { return c.faturaAPagar.estado === 'atrasada'; }).length;
    var p4 = Math.max(0, 15 - atrasadas * 5);
    fatores.push({ id: 'emdia', titulo: 'Contas em dia', pontos: p4, max: 15,
      valor: atrasadas ? atrasadas + ' em atraso' : 'tudo em dia',
      dica: atrasadas ? 'Atraso gera multa e juros. Quite ou negocie as pendências.' : 'Perfeito. Nenhuma conta atrasada.' });

    // 5. Comprometimento com parcelas no próximo mês (10 pts) — saudável: até 30%
    var prox = Util.mesMais(mes, 1);
    var parcelas = Util.soma(todos, function (l) {
      return l.tipo === 'despesa' && l.grupoId && l.recorrencia !== 'mensal' && Util.mesDe(l.data) === prox;
    });
    var renda = rec || Util.soma(Lancamentos.doMes(prox, todos), function (l) { return l.tipo === 'receita'; });
    var comp = renda > 0 ? parcelas / renda : (parcelas > 0 ? 1 : 0);
    var p5 = comp <= 0.3 ? 10 : Math.max(0, Math.round(10 - (comp - 0.3) * 40));
    fatores.push({ id: 'parcelas', titulo: 'Parcelas futuras', pontos: p5, max: 10, valor: Util.pct(comp) + ' da renda',
      dica: comp <= 0.3 ? 'Parcelamentos sob controle.' : 'Mais de 30% da renda já está comprometida. Evite novas parcelas.' });

    var score = fatores.reduce(function (s, f) { return s + f.pontos; }, 0);
    return {
      score: score,
      nivel: score >= 80 ? 'Excelente' : score >= 60 ? 'Bom' : score >= 40 ? 'Atenção' : 'Crítico',
      fatores: fatores,
      reserva: { atual: reserva, mediaMensal: Util.arred(media), meses: Math.round(meses * 10) / 10, alvo: Util.arred(media * 6) }
    };
  },

  /** Média das despesas dos 3 meses anteriores (ignora meses vazios). */
  mediaDespesas: function (mes, todos) {
    var vals = [1, 2, 3].map(function (i) {
      var m = Util.mesMais(mes, -i);
      return Util.soma(todos, function (l) { return l.tipo === 'despesa' && Util.mesDe(l.data) === m; });
    }).filter(function (v) { return v > 0; });
    return vals.length ? Util.arred(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : 0;
  }
};

// ------------------------- Regra 50/30/20 -------------------------
var Regra503020 = {
  calcular: function (mes, todos, cats) {
    var doMes = Lancamentos.doMes(mes, todos);
    var renda = Util.soma(doMes, function (l) { return l.tipo === 'receita'; });
    var porGrupo = { necessidade: 0, desejo: 0, poupanca: 0 };
    doMes.forEach(function (l) {
      if (l.tipo !== 'despesa') return;
      var g = (cats[l.categoriaId] || {}).grupo || 'desejo';
      if (porGrupo[g] !== undefined) porGrupo[g] += Number(l.valor) || 0;
    });
    var sobra = Math.max(0, renda - porGrupo.necessidade - porGrupo.desejo - porGrupo.poupanca);
    var item = function (id, titulo, ideal, valor) {
      var pct = renda > 0 ? Math.round(valor / renda * 100) : 0;
      return { id: id, titulo: titulo, ideal: ideal, valor: Util.arred(valor), pct: pct, idealValor: Util.arred(renda * ideal / 100) };
    };
    return {
      renda: renda,
      itens: [
        item('necessidade', 'Necessidades', 50, porGrupo.necessidade),
        item('desejo', 'Desejos', 30, porGrupo.desejo),
        item('poupanca', 'Futuro (poupança + sobra)', 20, porGrupo.poupanca + sobra)
      ]
    };
  }
};

// ------------------------- Insights automáticos -------------------------
var Insights = {
  gerar: function (mes, todos, cats) {
    var lista = [];
    var doMes = Lancamentos.doMes(mes, todos);
    var ant = Lancamentos.doMes(Util.mesMais(mes, -1), todos);
    var rec = Util.soma(doMes, function (l) { return l.tipo === 'receita'; });
    var desp = Util.soma(doMes, function (l) { return l.tipo === 'despesa'; });
    var nomeMesAnt = Insights.nomeMes(Util.mesMais(mes, -1));

    if (!doMes.length) {
      return [{ tom: 'info', icone: 'stars', titulo: 'Comece pelo básico',
        texto: 'Lance seu salário como "fixo mensal" e suas contas recorrentes. Em minutos o Prumo prevê seu mês inteiro.' }];
    }
    if (rec === 0) {
      lista.push({ tom: 'info', icone: 'briefcase', titulo: 'Cadê a renda?', texto: 'Registre seus recebimentos deste mês para ver saldo e sobra reais.' });
    } else if (desp > rec) {
      lista.push({ tom: 'alerta', icone: 'exclamation-triangle', titulo: 'Mês no vermelho',
        texto: 'As despesas previstas superam as receitas em ' + Util.moeda(desp - rec) + '. Reveja o que pode esperar.' });
    } else if ((rec - desp) / rec >= 0.2) {
      lista.push({ tom: 'positivo', icone: 'trophy', titulo: 'Mandou bem!',
        texto: 'A previsão é sobrar ' + Util.pct((rec - desp) / rec) + ' da renda. Que tal direcionar para uma meta?' });
    }

    // Categoria que mais cresceu vs mês anterior
    var porCat = function (lista) {
      var m = {};
      lista.forEach(function (l) { if (l.tipo === 'despesa') m[l.categoriaId] = (m[l.categoriaId] || 0) + Number(l.valor); });
      return m;
    };
    var atualCat = porCat(doMes), antCat = porCat(ant);
    var maiorAlta = null;
    Object.keys(atualCat).forEach(function (id) {
      var a = atualCat[id], b = antCat[id] || 0;
      if (b > 0 && a - b > 50 && a / b > 1.3 && (!maiorAlta || a - b > maiorAlta.dif)) maiorAlta = { id: id, dif: a - b, pct: a / b - 1 };
    });
    if (maiorAlta) {
      lista.push({ tom: 'alerta', icone: 'graph-up', titulo: (cats[maiorAlta.id] || {}).nome + ' subiu',
        texto: Util.pct(maiorAlta.pct) + ' a mais que em ' + nomeMesAnt + ' (+' + Util.moeda(maiorAlta.dif) + ').' });
    }

    // Maior categoria
    var top = Object.keys(atualCat).sort(function (a, b) { return atualCat[b] - atualCat[a]; })[0];
    if (top && desp > 0) {
      lista.push({ tom: 'info', icone: 'pie-chart', titulo: 'Seu maior gasto',
        texto: (cats[top] || {}).nome + ' representa ' + Util.pct(atualCat[top] / desp) + ' das despesas do mês.' });
    }

    // Desejos pesando
    var desejos = Util.soma(doMes, function (l) { return l.tipo === 'despesa' && (cats[l.categoriaId] || {}).grupo === 'desejo'; });
    if (rec > 0 && desejos / rec > 0.35) {
      lista.push({ tom: 'alerta', icone: 'bag-heart', titulo: 'Desejos acima de 30%',
        texto: 'Gastos com desejos estão em ' + Util.pct(desejos / rec) + ' da renda. A referência saudável é até 30%.' });
    }

    // Pendências do mês
    var aPagar = Util.soma(doMes, function (l) { return l.tipo === 'despesa' && l.status === 'pendente'; });
    if (aPagar > 0) {
      lista.push({ tom: 'info', icone: 'calendar-check', titulo: 'Ainda a pagar',
        texto: Util.moeda(aPagar) + ' em contas pendentes neste mês. Fique de olho nos vencimentos.' });
    }
    return lista;
  },

  nomeMes: function (mes) {
    return ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(mes.slice(5, 7)) - 1];
  }
};

// ------------------------- Conteúdo educativo -------------------------
var Educacao = {
  LICOES: [
    { id: 'mapa', titulo: 'O mapa do seu dinheiro', nivel: 'Início', minutos: 3, icone: 'map',
      resumo: 'Você não controla o que não enxerga.',
      blocos: [
        'O primeiro passo de qualquer virada financeira é saber, com precisão, para onde vai cada real. A maioria das pessoas acerta os gastos grandes (aluguel, carro) e erra feio nos pequenos: o lanche, o app de corrida, a taxa do banco.',
        'Durante 30 dias, registre absolutamente tudo no Prumo — inclusive o cafezinho. Não é para se culpar: é para ter dados. Gastos pequenos e frequentes costumam somar mais do que um gasto grande e raro.',
        'Ao final do mês, olhe o gráfico "Para onde foi o dinheiro". Ele é o seu mapa. Só depois de ver o mapa faz sentido traçar a rota.'
      ],
      acao: 'Registre hoje cada gasto no momento em que ele acontecer. Use o botão + logo após pagar.' },

    { id: '503020', titulo: 'A regra 50/30/20', nivel: 'Início', minutos: 4, icone: 'pie-chart',
      resumo: 'Um jeito simples de dividir a renda.',
      blocos: [
        'A regra divide sua renda líquida em três partes: 50% para necessidades (moradia, mercado, contas, transporte, saúde), 30% para desejos (lazer, delivery, compras) e 20% para o futuro (reserva, investimentos, quitar dívidas).',
        'Ela não é lei, é bússola. Quem mora de aluguel em cidade cara pode ter necessidades em 60% — tudo bem, desde que compense nos desejos e preserve os 20% do futuro.',
        'No Prumo, cada categoria pertence a um desses grupos. Na aba Aprender você vê, em tempo real, como o seu mês se compara ao ideal.'
      ],
      acao: 'Confira seu 50/30/20 nesta tela e escolha um desejo para reduzir neste mês.' },

    { id: 'reserva', titulo: 'Reserva de emergência', nivel: 'Início', minutos: 4, icone: 'shield-check',
      resumo: 'O colchão que evita dívidas caras.',
      blocos: [
        'Imprevistos vão acontecer: o carro quebra, o celular cai, a renda some por um tempo. Sem reserva, a saída costuma ser cheque especial ou cartão rotativo — os juros mais altos do mercado.',
        'O alvo clássico é de 3 a 6 meses do seu custo de vida (autônomos e comissionados: mire 6 a 12). O Prumo calcula esse valor pela média das suas despesas.',
        'Guarde a reserva em algo seguro e com resgate imediato, como Tesouro Selic ou CDB de liquidez diária de banco sólido. Rentabilidade aqui é secundária: o que importa é estar disponível no dia que precisar.'
      ],
      acao: 'Crie uma meta do tipo "Reserva de emergência" e programe um aporte mensal, mesmo que pequeno.' },

    { id: 'pagueprimeiro', titulo: 'Pague-se primeiro', nivel: 'Início', minutos: 3, icone: 'person-check',
      resumo: 'Guardar no começo do mês, não no fim.',
      blocos: [
        'Se você espera o fim do mês para ver se sobra algo, quase nunca sobra. Os gastos se expandem até ocupar todo o dinheiro disponível.',
        'Inverta a ordem: assim que o salário cair, transfira um valor fixo para a reserva ou investimento. Trate isso como uma conta obrigatória — a conta mais importante, porque é para você.',
        'Comece com 5% se 20% parecer impossível. O hábito vale mais que o valor no começo; depois você aumenta.'
      ],
      acao: 'Lance um aporte fixo mensal na categoria "Investimentos e reserva" com a data do seu pagamento.' },

    { id: 'parcelar', titulo: 'Parcelar com consciência', nivel: 'Intermediário', minutos: 5, icone: 'calendar3',
      resumo: '"Sem juros" nem sempre é sem custo.',
      blocos: [
        'Muitas lojas embutem juros no preço parcelado. Pergunte sempre o preço à vista: se houver desconto, o "sem juros" tinha juros.',
        'Parcelas se acumulam silenciosamente. Cada compra parece pequena, mas dez parcelas de R$ 80 em paralelo são R$ 800 comprometidos todo mês, antes mesmo de o mês começar.',
        'Uma referência saudável: no máximo 30% da renda comprometida com parcelas. O Prumo mostra esse número na sua nota de saúde financeira.'
      ],
      acao: 'Antes do próximo parcelamento, veja quanto da sua renda do mês seguinte já está comprometido.' },

    { id: 'cartao', titulo: 'Cartão de crédito sem armadilhas', nivel: 'Intermediário', minutos: 5, icone: 'credit-card',
      resumo: 'Ferramenta ótima, patrão péssimo.',
      blocos: [
        'O cartão é útil: concentra gastos, dá prazo e às vezes benefícios. O perigo está em pagar menos que o total da fatura — o saldo restante entra no rotativo, com alguns dos juros mais altos do mercado.',
        'Regra de ouro: só passe no cartão o que você já tem em dinheiro hoje. O cartão adia o pagamento, não cria renda.',
        'Use a "data de melhor compra" (alguns dias antes do fechamento) a seu favor e registre cada compra no Prumo com a forma "crédito" para não ser surpreendido pela fatura.'
      ],
      acao: 'Lance as compras do cartão no dia em que fizer. Assim a fatura nunca é surpresa.' },

    { id: 'dividas', titulo: 'Saindo das dívidas', nivel: 'Intermediário', minutos: 6, icone: 'unlock',
      resumo: 'Um plano em 4 passos.',
      blocos: [
        '1) Liste todas as dívidas com valor, parcela e taxa de juros. 2) Pare de criar dívidas novas. 3) Negocie: bancos e lojas costumam dar descontos grandes para quitação, especialmente em mutirões de renegociação.',
        '4) Escolha uma estratégia: "avalanche" (quitar primeiro a de juros mais altos — economiza mais dinheiro) ou "bola de neve" (quitar primeiro a menor — dá vitórias rápidas e motivação).',
        'Troque dívida cara por barata quando possível: um consignado ou empréstimo com garantia pode substituir rotativo e cheque especial com juros bem menores. Mas só funciona se você não voltar a usar o crédito caro.'
      ],
      acao: 'Cadastre suas dívidas como lançamentos parcelados na categoria "Dívidas e empréstimos".' },

    { id: 'juros', titulo: 'Juros compostos a seu favor', nivel: 'Avançado', minutos: 4, icone: 'graph-up-arrow',
      resumo: 'Tempo é o ingrediente secreto.',
      blocos: [
        'Juros compostos são "juros sobre juros": o rendimento de hoje passa a render amanhã. No começo parece lento; com os anos, a curva dispara.',
        'Por isso começar cedo pesa mais do que começar com muito. Quem investe pouco por muitos anos frequentemente supera quem investe muito por poucos anos.',
        'A mesma força joga contra você nas dívidas. Por isso, quitar dívidas caras costuma ser o melhor "investimento" disponível.'
      ],
      acao: 'Use o simulador de juros compostos aqui embaixo com o valor que você conseguiria guardar por mês.' },

    { id: 'investir', titulo: 'Primeiros passos para investir', nivel: 'Avançado', minutos: 6, icone: 'bar-chart-line',
      resumo: 'Ordem certa: reserva, objetivos, longo prazo.',
      blocos: [
        'Antes de investir em renda variável, tenha a reserva de emergência pronta e as dívidas caras quitadas. Isso evita vender investimentos na hora errada.',
        'Para objetivos com data (viagem, carro, entrada de imóvel), prefira renda fixa com vencimento próximo do prazo: Tesouro Direto, CDBs, LCIs e LCAs. CDBs, LCIs e LCAs têm cobertura do FGC dentro dos limites.',
        'Para o longo prazo (10 anos ou mais), diversifique e estude antes de entrar em ações ou fundos. Desconfie de promessas de retorno alto e garantido: risco e retorno andam juntos.'
      ],
      acao: 'Defina uma meta com prazo para cada objetivo. O Prumo calcula quanto guardar por mês.' }
  ],

  DICAS: [
    'Espere 48 horas antes de qualquer compra não planejada acima de R$ 100. Se a vontade passar, era impulso.',
    'Cancele uma assinatura que você não usou nos últimos 30 dias.',
    'Leve lista ao mercado e evite ir com fome — compras por impulso caem bastante.',
    'Peça desconto para pagamento à vista ou no Pix. A pergunta é de graça.',
    'Revise seu plano de celular e internet uma vez por ano: ofertas para novos clientes costumam ser melhores.',
    'Aumento de salário? Destine pelo menos metade dele para o futuro antes de ajustar o padrão de vida.',
    'Separe as contas fixas para o dia do pagamento e automatize o que puder.',
    'Dinheiro "extra" (13º, restituição, comissão alta) é o atalho perfeito para a reserva ou para quitar dívidas.',
    'Compare preço por quilo ou litro, não pelo tamanho da embalagem.',
    'Cozinhar em maior quantidade e congelar porções reduz delivery nos dias corridos.',
    'Defina um valor mensal para "lazer sem culpa". Planejar o prazer evita exageros.',
    'Antes de parcelar, pergunte: eu compraria isso se tivesse que pagar tudo hoje?',
    'Revise seus lançamentos aos domingos: 5 minutos por semana mantêm tudo sob controle.',
    'Nunca pague só o mínimo da fatura do cartão. O rotativo está entre os juros mais caros do país.',
    'Tenha objetivos com nome e data. "Viagem a Porto Seguro em julho" motiva mais que "guardar dinheiro".',
    'Desconfie de ganhos rápidos e garantidos. Se parece bom demais, provavelmente é golpe.',
    'Combustível: calibrar os pneus e manter a manutenção em dia economiza no consumo.',
    'Use a lista de desejos: anote o que quer comprar e revise no mês seguinte.',
    'Fale de dinheiro em casa. Metas em família são mais fáceis de cumprir.',
    'Seguro e plano de saúde também se renegociam: faça cotações periodicamente.',
    'Comissão e renda variável: planeje o mês com o valor mínimo que você costuma receber.',
    'Pequenas vitórias contam: cada meta concluída merece ser comemorada.'
  ],

  progresso: function () {
    try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('prumo_licoes') || '[]'); }
    catch (e) { return []; }
  },

  dicaDoDia: function (iso) {
    var n = Number(String(iso || Util.hoje()).replace(/-/g, ''));
    return Educacao.DICAS[n % Educacao.DICAS.length];
  }
};

var Modulos = Modulos || {};
Modulos.educacao = {
  acoes: {
    painel: function (d) {
      var mes = Util.mes(d.mes || Util.mesAtual());
      var todos = Lancamentos.repo().todos(), cats = Categorias.mapa();
      var feitas = Educacao.progresso();
      return {
        saude: Saude.calcular(mes, todos, cats),
        regra: Regra503020.calcular(mes, todos, cats),
        dicaDoDia: Educacao.dicaDoDia(),
        licoes: Educacao.LICOES.map(function (l) {
          return { id: l.id, titulo: l.titulo, nivel: l.nivel, minutos: l.minutos, icone: l.icone, resumo: l.resumo, concluida: feitas.indexOf(l.id) >= 0 };
        })
      };
    },

    licao: function (d) {
      var l = Educacao.LICOES.filter(function (x) { return x.id === d.id; })[0];
      if (!l) throw Util.erro('Lição não encontrada.');
      return Object.assign({}, l, { concluida: Educacao.progresso().indexOf(l.id) >= 0 });
    },

    concluirLicao: function (d) {
      if (!Educacao.LICOES.some(function (x) { return x.id === d.id; })) throw Util.erro('Lição não encontrada.');
      var feitas = Educacao.progresso();
      if (feitas.indexOf(d.id) < 0) feitas.push(d.id);
      PropertiesService.getScriptProperties().setProperty('prumo_licoes', JSON.stringify(feitas));
      return { concluidas: feitas.length, total: Educacao.LICOES.length };
    },

    dicas: function () { return Educacao.DICAS; }
  },

  /** Dica semanal (segundas) e resumo do mês anterior (dia 1º). */
  alertas: function (ctx) {
    var lista = [];
    var dow = new Date(ctx.hoje + 'T12:00:00Z').getUTCDay();
    if (ctx.ajustes.dicaSemanal && dow === 1) {
      lista.push({ tipo: 'dica', chave: 'dica:' + ctx.hoje, titulo: 'Dica da semana', mensagem: Educacao.dicaDoDia(ctx.hoje) });
    }
    if (ctx.hoje.slice(8) === '01') {
      var ant = Util.mesMais(ctx.hoje.slice(0, 7), -1);
      var doAnt = Lancamentos.doMes(ant, ctx.lancamentos);
      var r = Util.soma(doAnt, function (l) { return l.tipo === 'receita'; });
      var dsp = Util.soma(doAnt, function (l) { return l.tipo === 'despesa'; });
      lista.push({ tipo: 'resumo', chave: 'resumo:' + ant, titulo: 'Resumo de ' + Insights.nomeMes(ant),
        mensagem: 'Receitas ' + Util.moeda(r) + ' · Despesas ' + Util.moeda(dsp) + ' · ' + (r - dsp >= 0 ? 'Sobrou ' : 'Faltou ') + Util.moeda(Math.abs(r - dsp)) + '.' });
    }
    return lista;
  }
};

;
/* ===== Mod_Historico.gs ===== */
/**
 * Mod_Historico.gs · Registro de tudo que muda (log) e restauração.
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Como funciona:
 *  - Cada ação do app (ex.: "lancamentos.pagar") abre um LOTE.
 *  - O Repo avisa a Auditoria a cada inserir/atualizar/remover, com o
 *    registro ANTES e DEPOIS. Tudo vai para a aba "Historico".
 *  - Desfazer um lote aplica o inverso, do último passo para o primeiro.
 *    Desfazer também é registrado, então dá para "refazer".
 *  - Vale para qualquer tabela, inclusive de módulos futuros.
 */
var Auditoria = {
  TABELA: {
    nome: 'Historico',
    prefixo: 'H',
    colunas: ['id', 'quando', 'loteId', 'acao', 'resumo', 'tabela', 'operacao', 'registroId', 'antes', 'depois', 'desfeito', 'criadoEm', 'atualizadoEm'],
    naoTexto: ['desfeito']
  },
  IGNORAR: { Historico: true, Notificacoes: true },
  ROTULOS: {
    'lancamentos.criar': 'Novo lançamento', 'lancamentos.atualizar': 'Lançamento editado', 'lancamentos.remover': 'Lançamento excluído',
    'lancamentos.alternarStatus': 'Situação alterada', 'lancamentos.pagar': 'Pagamento', 'lancamentos.editarParcelas': 'Parcelas editadas',
    'lancamentos.removerVarios': 'Parcelas excluídas', 'contas.salvar': 'Conta salva', 'contas.remover': 'Conta excluída',
    'contas.ajustarSaldo': 'Saldo ajustado', 'contas.transferir': 'Transferência', 'contas.pagarFatura': 'Fatura paga',
    'contas.confirmarTransferencia': 'Transferência confirmada', 'contas.removerTransferencia': 'Transferência excluída',
    'categorias.salvar': 'Categoria salva', 'categorias.remover': 'Categoria excluída', 'orcamentos.salvar': 'Orçamento salvo',
    'orcamentos.remover': 'Orçamento excluído', 'metas.salvar': 'Meta salva', 'metas.aportar': 'Movimento em meta', 'metas.remover': 'Meta excluída'
  },
  MAX_DIAS: 180,
  MAX_LINHAS: 6000,

  atual: null,
  repo: function () { return Db.repo(Auditoria.TABELA); },

  iniciar: function (acao) { Auditoria.atual = { loteId: Util.id('B'), acao: acao, itens: [], resumoFixo: '' }; },

  registrar: function (tabela, operacao, id, antes, depois) {
    var a = Auditoria.atual;
    if (!a || Auditoria.IGNORAR[tabela]) return;
    if (operacao === 'atualizar' && antes && depois) {
      var x = Object.assign({}, antes), y = Object.assign({}, depois);
      delete x.atualizadoEm; delete y.atualizadoEm;
      if (JSON.stringify(x) === JSON.stringify(y)) return;      // nada mudou de fato
    }
    a.itens.push({ tabela: tabela, operacao: operacao, registroId: id, antes: antes || null, depois: depois || null });
  },

  /** Grava o lote (se houve mudança) e devolve { loteId, resumo } ou null. */
  finalizar: function (comErro) {
    var a = Auditoria.atual;
    Auditoria.atual = null;
    if (!a || !a.itens.length) return null;
    var resumo = a.resumoFixo || Auditoria.resumir_(a);
    if (comErro) resumo += ' (interrompido por erro)';
    var agora = Util.agora();
    Auditoria.repo().inserir(a.itens.map(function (i) {
      return { quando: agora, loteId: a.loteId, acao: a.acao, resumo: resumo, tabela: i.tabela, operacao: i.operacao, registroId: i.registroId,
        antes: i.antes ? JSON.stringify(i.antes) : '', depois: i.depois ? JSON.stringify(i.depois) : '', desfeito: false };
    }));
    return { loteId: a.loteId, resumo: resumo };
  },

  resumir_: function (a) {
    var rotulo = Auditoria.ROTULOS[a.acao] || 'Atualização automática';
    var ref = a.itens[0].depois || a.itens[0].antes || {};
    var nome = ref.descricao || ref.nome || '';
    var txt = rotulo + (nome ? ': ' + nome : '') + (ref.valor ? ' · ' + Util.moeda(ref.valor) : '');
    var registros = {};
    a.itens.forEach(function (i) { registros[i.tabela + i.registroId] = 1; });
    var n = Object.keys(registros).length;
    return txt + (n > 1 ? ' (' + n + ' registros)' : '');
  },

  /** Apaga registros antigos (mais de 180 dias ou além de 6000 linhas). */
  limpar: function () {
    var sh = Db.ss().getSheetByName(Auditoria.TABELA.nome);
    if (!sh) return 0;
    var linhas = Auditoria.repo().todos();
    var corte = Util.addDias(Util.hoje(), -Auditoria.MAX_DIAS);
    var velhas = 0;
    for (var i = 0; i < linhas.length; i++) { if (String(linhas[i].quando).slice(0, 10) < corte) velhas++; else break; }
    velhas = Math.max(velhas, linhas.length - Auditoria.MAX_LINHAS);
    if (velhas > 0) { sh.deleteRows(2, velhas); Db._repos[Auditoria.TABELA.nome] = null; delete Db._repos[Auditoria.TABELA.nome]; }
    return velhas;
  },

  repoDaTabela_: function (nome) {
    var t = Instalador.tabelas().filter(function (x) { return x.nome === nome; })[0];
    if (!t) throw Util.erro('Tabela "' + nome + '" não existe mais.');
    return Db.repo(t);
  },

  ler_: function (linha) {
    var p = function (s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
    return { id: linha.id, quando: linha.quando, loteId: linha.loteId, acao: linha.acao, resumo: linha.resumo, tabela: linha.tabela,
      operacao: linha.operacao, registroId: linha.registroId, antes: p(linha.antes), depois: p(linha.depois), desfeito: Util.bool(linha.desfeito) };
  }
};

var Modulos = Modulos || {};
Modulos.historico = {
  tabela: Auditoria.TABELA,
  acoes: {
    /** Lotes mais recentes primeiro. */
    listar: function (d) {
      var limite = Math.min(Number(d.limite) || 80, 300), lotes = {}, ordem = [];
      var linhas = Auditoria.repo().todos();
      for (var i = linhas.length - 1; i >= 0 && ordem.length < limite; i--) {
        var l = linhas[i];
        if (!lotes[l.loteId]) { lotes[l.loteId] = { loteId: l.loteId, quando: l.quando, acao: l.acao, resumo: l.resumo, qtd: 0, desfeito: true }; ordem.push(l.loteId); }
        lotes[l.loteId].qtd++;
        if (!Util.bool(l.desfeito)) lotes[l.loteId].desfeito = false;
      }
      return ordem.map(function (k) { return lotes[k]; });
    },

    detalhe: function (d) {
      var itens = Auditoria.repo().todos(function (l) { return l.loteId === d.loteId; }).map(Auditoria.ler_);
      if (!itens.length) throw Util.erro('Registro não encontrado no histórico.');
      return { loteId: d.loteId, quando: itens[0].quando, acao: itens[0].acao, resumo: itens[0].resumo,
        desfeito: itens.every(function (i) { return i.desfeito; }), itens: itens };
    },

    /** Desfaz um lote: volta cada registro ao estado anterior (último passo primeiro). */
    desfazer: function (d) {
      var linhas = Auditoria.repo().todos(function (l) { return l.loteId === d.loteId; });
      if (!linhas.length) throw Util.erro('Registro não encontrado no histórico.');
      if (linhas.every(function (l) { return Util.bool(l.desfeito); })) throw Util.erro('Esta ação já foi desfeita.');
      var itens = linhas.map(Auditoria.ler_).reverse(), n = 0;
      if (Auditoria.atual) Auditoria.atual.resumoFixo = 'Desfeito: ' + itens[0].resumo.replace(/^Desfeito: /, '');

      itens.forEach(function (i) {
        var repo = Auditoria.repoDaTabela_(i.tabela), existe = repo.porId(i.registroId);
        if (i.operacao === 'inserir') {
          if (existe) { repo.remover(i.registroId); n++; }
        } else if (i.antes) {
          var volta = Object.assign({}, i.antes);
          if (existe) repo.atualizar(i.registroId, volta);
          else repo.inserir(volta);
          n++;
        }
      });
      // Faturas de cartão afetadas voltam a refletir a situação certa
      var faturas = {};
      itens.forEach(function (i) {
        [i.antes, i.depois].forEach(function (x) { if (x && x.faturaMes && x.contaId) faturas[x.contaId + '|' + x.faturaMes] = 1; });
        if (i.tabela === 'Transferencias' && (i.antes || i.depois || {}).tipo === 'fatura') { var t = i.antes || i.depois; faturas[t.destinoId + '|' + t.faturaMes] = 1; }
      });
      Object.keys(faturas).forEach(function (k) { var x = k.split('|'); Contas.sincronizarFatura(x[0], x[1]); });

      var repoH = Auditoria.repo();
      linhas.forEach(function (l) { repoH.atualizar(l.id, { desfeito: true }); });
      return { restaurados: n };
    }
  }
};

;
/* ===== Mod_Lancamentos.gs ===== */
/**
 * Mod_Lancamentos.gs · Coração do app: receitas e despesas.
 *
 * Modos de criação:
 *  - unico       → um lançamento
 *  - parcelado   → N parcelas mensais (centavos distribuídos sem perda)
 *  - recorrente  → fixo mensal (salário, aluguel, assinatura...) por N meses
 * Parcelas e recorrências compartilham um "grupoId" para editar/excluir em bloco.
 */
var Lancamentos = {
  TABELA: {
    nome: 'Lancamentos',
    prefixo: 'L',
    colunas: ['id', 'tipo', 'descricao', 'valor', 'categoriaId', 'data', 'status', 'formaPagamento',
      'grupoId', 'parcela', 'totalParcelas', 'recorrencia', 'obs', 'criadoEm', 'atualizadoEm', 'contaId', 'faturaMes',
      'valorOriginal', 'juros', 'desconto', 'pagoEm'],
    naoTexto: ['valor', 'parcela', 'totalParcelas', 'valorOriginal', 'juros', 'desconto']
  },
  FORMAS: ['pix', 'debito', 'credito', 'dinheiro', 'boleto', 'transferencia', 'outro'],

  repo: function () { return Db.repo(Lancamentos.TABELA); },

  doMes: function (mes, lista) {
    return (lista || Lancamentos.repo().todos()).filter(function (l) { return Util.mesDe(l.data) === mes; });
  },

  /** Liga o lançamento à conta. No cartão: forma "crédito", fatura do mês e pendente até pagar a fatura. */
  aplicarConta_: function (l, conta) {
    l.contaId = conta ? conta.id : '';
    if (conta && conta.tipo === 'credito') {
      l.formaPagamento = 'credito';
      l.faturaMes = Contas.faturaMes(l.data, conta);
      l.status = 'pendente';
    } else {
      l.faturaMes = '';
      if (conta && conta.tipo === 'carteira' && l.tipo === 'despesa') l.formaPagamento = 'dinheiro';
    }
    return l;
  },

  categoriaValida_: function (id, tipo) {
    var cat = Categorias.repo().porId(id);
    if (!cat) throw Util.erro('Escolha uma categoria.');
    if (cat.tipo !== tipo) throw Util.erro('A categoria não combina com o tipo do lançamento.');
    return cat;
  },

  criar: function (d) {
    var tipo = Util.opcao(d.tipo, ['receita', 'despesa'], 'Tipo');
    var cat = Lancamentos.categoriaValida_(d.categoriaId, tipo);
    var valor = Util.numero(d.valor, 'Valor', { min: 0.01, max: 1e9 });
    var data = Util.data(d.data || Util.hoje(), 'Data');
    var status = Util.opcao(d.status, ['pago', 'pendente'], 'Situação', 'pago');
    var modo = Util.opcao(d.modo, ['unico', 'parcelado', 'recorrente'], 'Repetição', 'unico');
    var hoje = Util.hoje();
    var conta = d.contaId ? Contas.validar(d.contaId, tipo) : null;

    var base = {
      tipo: tipo,
      descricao: Util.texto(d.descricao, 'a descrição', { max: 80 }) || cat.nome,
      categoriaId: cat.id,
      formaPagamento: tipo === 'despesa' ? Util.opcao(d.formaPagamento, Lancamentos.FORMAS, 'Forma de pagamento', 'pix') : '',
      obs: Util.texto(d.obs, 'a observação', { max: 500 }),
      grupoId: '', parcela: '', totalParcelas: '', recorrencia: 'nenhuma'
    };

    var linhas = [];
    if (modo === 'unico') {
      linhas.push(Object.assign({}, base, { valor: Util.arred(valor), data: data, status: status }));

    } else if (modo === 'parcelado') {
      var n = Util.numero(d.parcelas, 'Número de parcelas', { min: 2, max: APP.MAX_PARCELAS, inteiro: true });
      var totalCent = Math.round((d.valorEhParcela ? valor * n : valor) * 100);
      var parcelaCent = Math.floor(totalCent / n), resto = totalCent - parcelaCent * n;
      var grupo = Util.id('G');
      for (var i = 0; i < n; i++) {
        var dt = Util.addMeses(data, i);
        linhas.push(Object.assign({}, base, {
          valor: (parcelaCent + (i < resto ? 1 : 0)) / 100,
          data: dt,
          status: i === 0 ? status : (dt < hoje ? 'pago' : 'pendente'),
          grupoId: grupo, parcela: i + 1, totalParcelas: n
        }));
      }

    } else {
      var meses = Util.numero(d.meses || APP.MESES_RECORRENCIA_PADRAO, 'Quantidade de meses',
        { min: 2, max: APP.MAX_MESES_RECORRENCIA, inteiro: true });
      var g = Util.id('R');
      for (var j = 0; j < meses; j++) {
        var dr = Util.addMeses(data, j);
        linhas.push(Object.assign({}, base, {
          valor: Util.arred(valor),
          data: dr,
          status: j === 0 ? status : (dr < hoje ? 'pago' : 'pendente'),
          grupoId: g, parcela: j + 1, totalParcelas: meses, recorrencia: 'mensal'
        }));
      }
    }
    linhas.forEach(function (l) { Lancamentos.aplicarConta_(l, conta); });
    return Lancamentos.repo().inserir(linhas);
  },

  /** Acrescenta uma anotação datada à observação (histórico de pagamentos e edições). */
  anotar: function (obs, texto) {
    var nota = '[' + Util.hoje().split('-').reverse().join('/') + '] ' + texto;
    var tudo = (obs ? String(obs) + ' | ' : '') + nota;
    return tudo.length > 500 ? '…' + tudo.slice(-499) : tudo;
  },

  /** Reparte um valor em centavos proporcionalmente aos pesos, sem perder centavos. */
  repartir: function (total, pesos) {
    var cent = Math.round(total * 100), soma = pesos.reduce(function (a, b) { return a + b; }, 0);
    if (!cent || !soma) return pesos.map(function () { return 0; });
    var partes = pesos.map(function (p) { return Math.floor(cent * p / soma); });
    var resto = cent - partes.reduce(function (a, b) { return a + b; }, 0);
    for (var i = 0; resto > 0; i = (i + 1) % partes.length, resto--) partes[i]++;
    return partes.map(function (c) { return c / 100; });
  },

  /** Desfaz um pagamento: volta ao valor original e limpa juros/desconto. */
  desfazerPagamento_: function (l) {
    var patch = { status: 'pendente', pagoEm: '', juros: '', desconto: '' };
    if (l.valorOriginal !== '' && l.valorOriginal !== null && l.valorOriginal !== undefined) { patch.valor = Number(l.valorOriginal); patch.valorOriginal = ''; }
    return Lancamentos.repo().atualizar(l.id, patch);
  },

  /** Lista de ids → lançamentos válidos (não de cartão) ou erro. */
  carregarIds_: function (ids, permitirCartao) {
    if (!Array.isArray(ids) || !ids.length) throw Util.erro('Selecione ao menos um lançamento.');
    if (ids.length > 120) throw Util.erro('Selecione no máximo 120 itens por vez.');
    var contas = Contas.mapa();
    return ids.map(function (id) {
      var l = Lancamentos.repo().porId(String(id));
      if (!l) throw Util.erro('Lançamento não encontrado.');
      if (!permitirCartao && contas[l.contaId] && contas[l.contaId].tipo === 'credito') throw Util.erro('"' + l.descricao + '" é compra no cartão: ela é quitada ao pagar a fatura.');
      return l;
    });
  },

  /** Itens afetados por uma edição/exclusão conforme o escopo escolhido. */
  alvo_: function (atual, escopo) {
    if (!atual.grupoId || escopo === 'este') return [atual];
    return Lancamentos.repo().todos(function (l) {
      return l.grupoId === atual.grupoId && (escopo === 'todos' || Number(l.parcela) >= Number(atual.parcela));
    });
  }
};

var Modulos = Modulos || {};
Modulos.lancamentos = {
  tabela: Lancamentos.TABELA,

  acoes: {
    listar: function (d) {
      var mes = Util.mes(d.mes || Util.mesAtual());
      return Lancamentos.doMes(mes).sort(function (a, b) {
        if (a.data !== b.data) return a.data < b.data ? 1 : -1;
        return a.criadoEm < b.criadoEm ? 1 : -1;
      });
    },

    criar: function (d) {
      var criados = Lancamentos.criar(d);
      return { criados: criados.length, primeiro: criados[0] };
    },

    atualizar: function (d) {
      var repo = Lancamentos.repo();
      var atual = repo.porId(d.id);
      if (!atual) throw Util.erro('Lançamento não encontrado.');
      var escopo = Util.opcao(d.escopo, ['este', 'futuros', 'todos'], 'Escopo', 'este');

      var comum = {};
      if ('descricao' in d) comum.descricao = Util.texto(d.descricao, 'a descrição', { max: 80, obrigatorio: true });
      if ('valor' in d) comum.valor = Util.arred(Util.numero(d.valor, 'Valor', { min: 0.01, max: 1e9 }));
      if ('categoriaId' in d) comum.categoriaId = Lancamentos.categoriaValida_(d.categoriaId, atual.tipo).id;
      if ('formaPagamento' in d && atual.tipo === 'despesa') {
        comum.formaPagamento = Util.opcao(d.formaPagamento, Lancamentos.FORMAS, 'Forma de pagamento');
      }
      if ('obs' in d) comum.obs = Util.texto(d.obs, 'a observação', { max: 500 });
      var trocaConta = 'contaId' in d && (d.contaId || '') !== (atual.contaId || '');
      var conta = trocaConta && d.contaId ? Contas.validar(d.contaId, atual.tipo) : null;
      var faturas = {};

      var alvo = Lancamentos.alvo_(atual, escopo);
      alvo.forEach(function (l) {
        var p = Object.assign({}, comum);
        if (trocaConta) {
          var tmp = Lancamentos.aplicarConta_(Object.assign({}, l, p), conta);
          p.contaId = tmp.contaId; p.faturaMes = tmp.faturaMes; p.formaPagamento = tmp.formaPagamento;
          if (conta && conta.tipo === 'credito') p.status = 'pendente';
          if (l.faturaMes) faturas[l.contaId + '|' + l.faturaMes] = 1;
        }
        if (Object.keys(p).length) repo.atualizar(l.id, p);
      });

      // Data e situação valem só para o item escolhido.
      var proprio = {};
      var depois = repo.porId(atual.id);
      var cartao = depois.contaId && Contas.ehCartao(depois.contaId);
      if ('data' in d) {
        proprio.data = Util.data(d.data);
        if (cartao) proprio.faturaMes = Contas.faturaMes(proprio.data, Contas.repo().porId(depois.contaId));
      }
      if ('status' in d && !cartao) proprio.status = Util.opcao(d.status, ['pago', 'pendente'], 'Situação');
      if (Object.keys(proprio).length) repo.atualizar(atual.id, proprio);

      // Se saiu ou entrou em alguma fatura, recalcula a situação dela.
      Lancamentos.repo().todos(function (l) { return alvo.some(function (a) { return a.id === l.id; }) && l.faturaMes; })
        .forEach(function (l) { faturas[l.contaId + '|' + l.faturaMes] = 1; });
      Object.keys(faturas).forEach(function (k) { var x = k.split('|'); Contas.sincronizarFatura(x[0], x[1]); });

      return { atualizados: alvo.length };
    },

    alternarStatus: function (d) {
      var l = Lancamentos.repo().porId(d.id);
      if (!l) throw Util.erro('Lançamento não encontrado.');
      if (l.contaId && Contas.ehCartao(l.contaId)) throw Util.erro('Compras no cartão são quitadas quando você paga a fatura (em Contas).');
      if (l.status === 'pago') return Lancamentos.desfazerPagamento_(l);
      return Lancamentos.repo().atualizar(l.id, { status: 'pago', pagoEm: Util.hoje() });
    },

    /**
     * Paga (ou recebe) um ou vários lançamentos, com juros/multa e desconto opcionais.
     * Juros e desconto informados como TOTAL são repartidos proporcionalmente entre os itens.
     * O valor previsto fica guardado em "valorOriginal"; "valor" passa a ser o que foi pago.
     */
    pagar: function (d) {
      var itens = Lancamentos.carregarIds_(d.ids || (d.id ? [d.id] : []))
        .filter(function (l) { return l.status !== 'pago'; });
      if (!itens.length) throw Util.erro('Os itens selecionados já estão pagos.');
      var data = Util.data(d.data || Util.hoje(), 'Data do pagamento');
      var juros = Util.arred(Util.numero(d.juros || 0, 'Juros', { min: 0, max: 1e8 }));
      var desconto = Util.arred(Util.numero(d.desconto || 0, 'Desconto', { min: 0, max: 1e8 }));
      var previsto = Util.soma(itens);
      if (desconto >= previsto + juros) throw Util.erro('O desconto não pode ser maior ou igual ao valor a pagar.');
      var obs = Util.texto(d.obs, 'a observação', { max: 200 });
      var conta = d.contaId ? Contas.validar(d.contaId, itens[0].tipo) : null;
      var noCartao = conta && conta.tipo === 'credito';
      var forma = itens[0].tipo === 'despesa' && d.formaPagamento ? Util.opcao(d.formaPagamento, Lancamentos.FORMAS, 'Forma de pagamento') : '';
      if (noCartao) forma = 'credito';
      var faturas = {};

      var pesos = itens.map(function (l) { return Number(l.valor); });
      var js = Lancamentos.repartir(juros, pesos), ds = Lancamentos.repartir(desconto, pesos);
      var verbo = itens[0].tipo === 'receita' ? 'Recebido' : 'Pago';
      itens.forEach(function (l, i) {
        var orig = Number(l.valor), final = Util.arred(orig + js[i] - ds[i]);
        var partes = [verbo + ' ' + Util.moeda(final)];
        if (noCartao) partes[0] = 'Pago no cartão ' + conta.nome + ' (' + Util.moeda(final) + ')';
        else if (forma) partes[0] += ' via ' + { pix: 'Pix', debito: 'débito', credito: 'crédito', dinheiro: 'dinheiro', boleto: 'boleto', transferencia: 'transferência', outro: 'outro meio' }[forma];
        if (js[i]) partes.push('juros/multa ' + Util.moeda(js[i]));
        if (ds[i]) partes.push('desconto ' + Util.moeda(ds[i]));
        if (itens.length > 1) partes.push('pagamento de ' + itens.length + ' itens');
        var patch = { status: 'pago', pagoEm: data, valor: final, juros: js[i] || '', desconto: ds[i] || '',
          obs: Lancamentos.anotar(l.obs, partes.join(', ') + (obs ? ' — ' + obs : '')) };
        if (js[i] || ds[i]) patch.valorOriginal = orig;
        if (forma) patch.formaPagamento = forma;
        if (conta) patch.contaId = conta.id;
        if (noCartao) {
          // Vai para a fatura: fica pendente até a fatura ser paga
          patch.status = 'pendente'; patch.faturaMes = Contas.faturaMes(data, conta);
          faturas[conta.id + '|' + patch.faturaMes] = 1;
        }
        Lancamentos.repo().atualizar(l.id, patch);
      });
      Object.keys(faturas).forEach(function (k) { var x = k.split('|'); Contas.sincronizarFatura(x[0], x[1]); });
      return { pagos: itens.length, previsto: previsto, total: Util.arred(previsto + juros - desconto) };
    },

    /** Edita uma ou várias parcelas (valor e/ou dia do vencimento). A observação é obrigatória. */
    editarParcelas: function (d) {
      var itens = Lancamentos.carregarIds_(d.ids, true);
      var obs = Util.texto(d.obs, 'o motivo da alteração (observação)', { max: 200, obrigatorio: true });
      var temValor = d.valor !== undefined && d.valor !== null && d.valor !== '';
      var valor = temValor ? Util.arred(Util.numero(d.valor, 'Valor', { min: 0.01, max: 1e9 })) : null;
      var dia = d.dia ? Util.numero(d.dia, 'Dia', { min: 1, max: 31, inteiro: true }) : null;
      var data = d.data ? Util.data(d.data, 'Data') : null;
      if (!temValor && !dia && !data && !d.soObs) throw Util.erro('Informe o novo valor, a nova data ou o novo dia.');
      var contas = Contas.mapa(), faturas = {};
      itens.forEach(function (l) {
        var patch = {}, partes = [];
        if (temValor && Number(l.valor) !== valor) {
          partes.push('valor ' + Util.moeda(l.valor) + ' → ' + Util.moeda(valor));
          patch.valor = valor;
          if (l.valorOriginal !== '' && l.valorOriginal !== undefined && l.status === 'pago') patch.valorOriginal = '';
        }
        var novaData = data || (dia ? (function () {
          var mes = l.data.slice(0, 7); return mes + '-' + ('0' + Math.min(dia, Util.diasNoMes(mes))).slice(-2);
        })() : null);
        if (novaData && novaData !== l.data) {
          partes.push('data ' + l.data.split('-').reverse().join('/') + ' → ' + novaData.split('-').reverse().join('/'));
          patch.data = novaData;
          var c = contas[l.contaId];
          if (c && c.tipo === 'credito') { faturas[l.contaId + '|' + l.faturaMes] = 1; patch.faturaMes = Contas.faturaMes(novaData, c); faturas[l.contaId + '|' + patch.faturaMes] = 1; }
        }
        patch.obs = Lancamentos.anotar(l.obs, (partes.length ? 'Editado: ' + partes.join('; ') + ' — ' : 'Obs.: ') + obs);
        Lancamentos.repo().atualizar(l.id, patch);
      });
      Object.keys(faturas).forEach(function (k) { var x = k.split('|'); Contas.sincronizarFatura(x[0], x[1]); });
      return { editados: itens.length };
    },

    removerVarios: function (d) {
      var itens = Lancamentos.carregarIds_(d.ids, true), faturas = {};
      itens.forEach(function (l) { if (l.faturaMes) faturas[l.contaId + '|' + l.faturaMes] = 1; });
      var n = Lancamentos.repo().remover(itens.map(function (l) { return l.id; }));
      Object.keys(faturas).forEach(function (k) { var x = k.split('|'); Contas.sincronizarFatura(x[0], x[1]); });
      return { removidos: n };
    },

    /** Todas as parcelas (ou meses de um fixo) de um grupo, com totais. */
    grupo: function (d) {
      var itens = Lancamentos.repo().todos(function (l) { return l.grupoId && l.grupoId === d.grupoId; })
        .sort(function (a, b) { return Number(a.parcela) - Number(b.parcela); });
      if (!itens.length) throw Util.erro('Parcelamento não encontrado.');
      var pagos = itens.filter(function (l) { return l.status === 'pago'; });
      return {
        itens: itens,
        total: Util.soma(itens), pagas: pagos.length, totalPago: Util.soma(pagos),
        restante: Util.soma(itens, function (l) { return l.status !== 'pago'; }),
        juros: Util.arred(itens.reduce(function (s, l) { return s + (Number(l.juros) || 0); }, 0)),
        descontos: Util.arred(itens.reduce(function (s, l) { return s + (Number(l.desconto) || 0); }, 0))
      };
    },

    remover: function (d) {
      var atual = Lancamentos.repo().porId(d.id);
      if (!atual) throw Util.erro('Lançamento não encontrado.');
      var escopo = Util.opcao(d.escopo, ['este', 'futuros', 'todos'], 'Escopo', 'este');
      var alvo = Lancamentos.alvo_(atual, escopo);
      var n = Lancamentos.repo().remover(alvo.map(function (l) { return l.id; }));
      var faturas = {};
      alvo.forEach(function (l) { if (l.faturaMes) faturas[l.contaId + '|' + l.faturaMes] = 1; });
      Object.keys(faturas).forEach(function (k) { var x = k.split('|'); Contas.sincronizarFatura(x[0], x[1]); });
      return { removidos: n };
    },

    /** Busca textual em todo o histórico. */
    buscar: function (d) {
      var termo = Util.texto(d.termo, 'o termo', { max: 40 }).toLowerCase();
      if (termo.length < 2) return [];
      return Lancamentos.repo().todos(function (l) {
        return String(l.descricao).toLowerCase().indexOf(termo) >= 0 || String(l.obs).toLowerCase().indexOf(termo) >= 0;
      }).sort(function (a, b) { return a.data < b.data ? 1 : -1; }).slice(0, 60);
    }
  },

  /** Alertas de vencimento, atraso e recebimentos (usados pelo Notificador). */
  alertas: function (ctx) {
    var lista = [], limite = Util.addDias(ctx.hoje, ctx.ajustes.diasAviso);
    ctx.lancamentos.forEach(function (l) {
      if (l.status !== 'pendente') return;
      if (l.contaId && ctx.contas && ctx.contas[l.contaId] && ctx.contas[l.contaId].tipo === 'credito') return; // vai na fatura
      var nome = l.descricao + (l.totalParcelas && l.recorrencia !== 'mensal' ? ' (' + l.parcela + '/' + l.totalParcelas + ')' : '');
      if (l.tipo === 'despesa' && l.data < ctx.hoje) {
        lista.push({ tipo: 'atraso', chave: 'atraso:' + l.id, titulo: 'Conta em atraso',
          mensagem: nome + ' — ' + Util.moeda(l.valor) + ' venceu em ' + l.data.split('-').reverse().join('/') + '.' });
      } else if (l.tipo === 'despesa' && l.data <= limite) {
        var dias = Util.diffDias(ctx.hoje, l.data);
        lista.push({ tipo: 'vencimento', chave: 'venc:' + l.id + ':' + l.data, titulo: dias === 0 ? 'Vence hoje' : 'Vence em ' + dias + (dias > 1 ? ' dias' : ' dia'),
          mensagem: nome + ' — ' + Util.moeda(l.valor) + '.' });
      } else if (l.tipo === 'receita' && l.data === ctx.hoje) {
        lista.push({ tipo: 'receita', chave: 'receb:' + l.id, titulo: 'Recebimento previsto hoje',
          mensagem: nome + ' — ' + Util.moeda(l.valor) + '. Confirme quando cair na conta.' });
      }
    });
    return lista;
  }
};

;
/* ===== Mod_Notificacoes.gs ===== */
/**
 * Mod_Notificacoes.gs · Central de alertas (no app + e-mail).
 *
 * O Notificador pergunta a TODOS os módulos se têm alertas
 * (função "alertas(ctx)"). Um módulo novo só precisa declarar essa
 * função para passar a notificar — sem alterar nada aqui.
 * A "chave" de cada alerta evita avisos repetidos.
 */
var Notificacoes = {
  TABELA: {
    nome: 'Notificacoes',
    prefixo: 'N',
    colunas: ['id', 'data', 'tipo', 'titulo', 'mensagem', 'lida', 'chave', 'criadoEm', 'atualizadoEm'],
    naoTexto: ['lida']
  },
  repo: function () { return Db.repo(Notificacoes.TABELA); },
  naoLidas: function () { return Notificacoes.repo().todos(function (n) { return !Util.bool(n.lida); }).length; }
};

var Notificador = {

  executar: function () {
    var ctx = {
      hoje: Util.hoje(),
      ajustes: Ajustes.obter(),
      lancamentos: Lancamentos.repo().todos(),
      categorias: Categorias.mapa(),
      contas: Contas.mapa()
    };
    Contas.autoConfirmar();
    var alertas = [];
    Object.keys(Modulos).forEach(function (k) {
      var m = Modulos[k];
      if (typeof m.alertas !== 'function') return;
      try { alertas = alertas.concat(m.alertas(ctx) || []); }
      catch (e) { console.error('Alertas de ' + k + ': ' + e); }
    });

    var repo = Notificacoes.repo(), existentes = {};
    repo.todos().forEach(function (n) { existentes[n.chave] = true; });
    var novas = alertas.filter(function (a) {
      if (!a.chave || existentes[a.chave]) return false;
      existentes[a.chave] = true;
      return true;
    }).map(function (a) {
      return { data: ctx.hoje, tipo: a.tipo || 'info', titulo: a.titulo, mensagem: a.mensagem, lida: false, chave: a.chave };
    });
    if (novas.length) repo.inserir(novas);

    Notificador.limparAntigas_(ctx.hoje);
    try { Auditoria.limpar(); } catch (e) { console.error('Histórico: ' + e); }

    var email = ctx.ajustes.email || Ajustes.emailPadrao();
    if (novas.length && ctx.ajustes.emailAtivo && email) {
      try { Notificador.enviarEmail_(email, novas, ctx); } catch (e) { console.error('E-mail: ' + e); }
    }
    CacheService.getScriptCache().put('prumo_verif', ctx.hoje, 6 * 60 * 60);
    return { novas: novas.length };
  },

  /** Ao abrir o app, gera alertas se o gatilho ainda não rodou hoje. */
  verificarSeNecessario: function () {
    if (CacheService.getScriptCache().get('prumo_verif') === Util.hoje()) return;
    Notificador.executar();
  },

  limparAntigas_: function (hoje) {
    var corte = Util.addDias(hoje, -90);
    var repo = Notificacoes.repo();
    var velhas = repo.todos(function (n) { return Util.bool(n.lida) && String(n.data) < corte; }).map(function (n) { return n.id; });
    if (velhas.length) repo.remover(velhas);
  },

  enviarEmail_: function (para, novas, ctx) {
    var cor = { atraso: '#FF5D5D', vencimento: '#FFB547', orcamento: '#FF8A5B', receita: '#3DDC97', meta: '#C8F031', dica: '#7C9CFF', resumo: '#5CC8FF' };
    var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var itens = novas.map(function (n) {
      return '<tr><td style="padding:14px 16px;border-bottom:1px solid #1F2925">' +
        '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + (cor[n.tipo] || '#94A3B8') + ';margin-right:8px"></span>' +
        '<b style="color:#EAF2EC">' + esc(n.titulo) + '</b><br><span style="color:#9AAAA1;font-size:14px">' + esc(n.mensagem) + '</span></td></tr>';
    }).join('');
    var html =
      '<div style="background:#0D1210;padding:32px 12px;font-family:Arial,sans-serif">' +
      '<table role="presentation" style="max-width:520px;margin:0 auto;background:#151C19;border-radius:18px;overflow:hidden;width:100%">' +
      '<tr><td style="padding:24px 16px;background:#C8F031;color:#0D1210"><div style="font-size:13px;letter-spacing:2px;font-weight:bold">PRUMO</div>' +
      '<div style="font-size:22px;font-weight:bold;margin-top:4px">Você tem ' + novas.length + (novas.length > 1 ? ' novos avisos' : ' novo aviso') + '</div></td></tr>' +
      itens +
      '<tr><td style="padding:16px;color:#6F7F76;font-size:12px">Enviado automaticamente pelo seu app Prumo · ' + ctx.hoje.split('-').reverse().join('/') + '</td></tr>' +
      '</table></div>';
    MailApp.sendEmail({ to: para, subject: 'Prumo · ' + novas[0].titulo + (novas.length > 1 ? ' (+' + (novas.length - 1) + ')' : ''), htmlBody: html, name: 'Prumo Finanças' });
  },

  gatilhoAtivo: function () {
    try {
      return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'jobDiario'; });
    } catch (e) { return false; }
  },

  instalarGatilho: function () {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === 'jobDiario') ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger('jobDiario').timeBased().everyDays(1).atHour(APP.HORA_JOB_DIARIO).inTimezone(APP.FUSO).create();
  }
};

var Modulos = Modulos || {};
Modulos.notificacoes = {
  tabela: Notificacoes.TABELA,
  acoes: {
    listar: function () {
      return Notificacoes.repo().todos()
        .sort(function (a, b) { return a.criadoEm < b.criadoEm ? 1 : -1; })
        .slice(0, 60);
    },
    marcarLidas: function () {
      var repo = Notificacoes.repo();
      var ids = repo.todos(function (n) { return !Util.bool(n.lida); }).map(function (n) { return n.id; });
      ids.forEach(function (id) { repo.atualizar(id, { lida: true }); });
      return { marcadas: ids.length };
    },
    gerarAgora: function () { return Notificador.executar(); }
  }
};

;
/* ===== Mod_Painel.gs ===== */
/**
 * Mod_Painel.gs · Tela inicial: tudo o que importa em UMA chamada ao servidor.
 */
var Modulos = Modulos || {};
Modulos.painel = {
  acoes: {
    resumo: function (d) {
      var mes = Util.mes(d.mes || Util.mesAtual());
      Notificador.verificarSeNecessario();
      Contas.autoConfirmar();

      var todos = Lancamentos.repo().todos();
      var cats = Categorias.mapa();
      var hoje = Util.hoje();
      var doMes = Lancamentos.doMes(mes, todos);
      var R = function (l) { return l.tipo === 'receita'; };
      var D = function (l) { return l.tipo === 'despesa'; };

      var r = {
        mes: mes,
        hoje: hoje,
        receitas: Util.soma(doMes, R),
        recebido: Util.soma(doMes, function (l) { return R(l) && l.status === 'pago'; }),
        despesas: Util.soma(doMes, D),
        pago: Util.soma(doMes, function (l) { return D(l) && l.status === 'pago'; }),
        qtd: doMes.length
      };
      r.saldoPrevisto = Util.arred(r.receitas - r.despesas);
      r.saldoAtual = Util.arred(r.recebido - r.pago);
      r.aPagar = Util.arred(r.despesas - r.pago);
      r.aReceber = Util.arred(r.receitas - r.recebido);

      // Despesas por categoria
      var porCat = {};
      doMes.filter(D).forEach(function (l) { porCat[l.categoriaId] = (porCat[l.categoriaId] || 0) + Number(l.valor); });
      r.categorias = Object.keys(porCat).map(function (id) {
        var c = cats[id] || {};
        return { id: id, nome: c.nome || 'Sem categoria', cor: c.cor || '#94A3B8', icone: c.icone || 'tag', valor: Util.arred(porCat[id]) };
      }).sort(function (a, b) { return b.valor - a.valor; });

      // Últimos 6 meses
      r.serie = [];
      for (var i = 5; i >= 0; i--) {
        var m = Util.mesMais(mes, -i), lm = Lancamentos.doMes(m, todos);
        r.serie.push({ mes: m, receitas: Util.soma(lm, R), despesas: Util.soma(lm, D) });
      }

      // Evolução do saldo dia a dia (para o gráfico do cartão principal)
      var dias = Util.diasNoMes(mes), acumulado = 0, porDia = {};
      doMes.forEach(function (l) {
        var dd = Number(l.data.slice(8, 10));
        porDia[dd] = (porDia[dd] || 0) + (R(l) ? 1 : -1) * Number(l.valor);
      });
      r.diario = [];
      for (var dia = 1; dia <= dias; dia++) { acumulado += porDia[dia] || 0; r.diario.push(Util.arred(acumulado)); }

      // Contas e cartões
      var mapaContas = Contas.mapa();
      r.contas = Contas.resumo(todos);
      r.temContas = r.contas.contas.length + r.contas.cartoes.length > 0;

      // Próximos vencimentos (atrasados + próximos 15 dias). Compras no cartão entram como UMA fatura.
      var limite = Util.addDias(hoje, 15);
      r.proximos = todos.filter(function (l) {
        return l.status === 'pendente' && l.data <= limite && !(mapaContas[l.contaId] && mapaContas[l.contaId].tipo === 'credito');
      }).map(function (l) { return Object.assign(l, { dias: Util.diffDias(hoje, l.data) }); });
      r.contas.cartoes.forEach(function (c) {
        var f = c.faturaAPagar;
        if (f.restante > 0 && f.vencimento <= limite) {
          r.proximos.push({ id: 'F|' + c.id + '|' + f.mes, fatura: true, contaId: c.id, faturaMes: f.mes, tipo: 'despesa',
            descricao: 'Fatura ' + c.nome + (f.estado === 'aberta' ? ' (aberta)' : ''), valor: f.restante,
            data: f.vencimento, dias: Util.diffDias(hoje, f.vencimento), cor: c.cor });
        }
      });
      r.proximos = r.proximos.sort(function (a, b) { return a.data < b.data ? -1 : 1; }).slice(0, 8);

      r.orcamentos = Orcamentos.status(mes, todos, cats);
      r.insights = Insights.gerar(mes, todos, cats).slice(0, 5);
      r.saude = Saude.calcular(mes, todos, cats);
      r.dica = Educacao.dicaDoDia();
      r.naoLidas = Notificacoes.naoLidas();
      return r;
    }
  }
};

;
/* ===== Mod_Planejamento.gs ===== */
/**
 * Mod_Planejamento.gs · Orçamentos por categoria e Metas (sonhos e reserva).
 */

// ============================ ORÇAMENTOS ============================
var Orcamentos = {
  TABELA: {
    nome: 'Orcamentos',
    prefixo: 'O',
    colunas: ['id', 'categoriaId', 'limite', 'ativo', 'criadoEm', 'atualizadoEm'],
    naoTexto: ['limite', 'ativo']
  },
  repo: function () { return Db.repo(Orcamentos.TABELA); },

  /** Situação de cada orçamento no mês (gasto inclui pendentes do mês). */
  status: function (mes, lancamentos, cats) {
    cats = cats || Categorias.mapa();
    var doMes = Lancamentos.doMes(mes, lancamentos);
    return Orcamentos.repo().todos(function (o) { return o.ativo !== false; }).map(function (o) {
      var gasto = Util.soma(doMes, function (l) { return l.tipo === 'despesa' && l.categoriaId === o.categoriaId; });
      var limite = Number(o.limite) || 0;
      var pct = limite > 0 ? Math.round(gasto / limite * 100) : 0;
      var c = cats[o.categoriaId] || {};
      return {
        id: o.id, categoriaId: o.categoriaId, nome: c.nome || '—', icone: c.icone || 'tag', cor: c.cor || '#94A3B8',
        limite: limite, gasto: gasto, restante: Util.arred(limite - gasto), pct: pct,
        estado: pct > 100 ? 'estourado' : pct >= 80 ? 'atencao' : 'ok'
      };
    }).sort(function (a, b) { return b.pct - a.pct; });
  }
};

var Modulos = Modulos || {};
Modulos.orcamentos = {
  tabela: Orcamentos.TABELA,
  acoes: {
    listar: function (d) { return Orcamentos.status(Util.mes(d.mes || Util.mesAtual())); },

    salvar: function (d) {
      Lancamentos.categoriaValida_(d.categoriaId, 'despesa');
      var limite = Util.arred(Util.numero(d.limite, 'Limite', { min: 1, max: 1e8 }));
      var repo = Orcamentos.repo();
      var existente = repo.todos(function (o) { return o.categoriaId === d.categoriaId; })[0];
      if (existente) return repo.atualizar(existente.id, { limite: limite, ativo: true });
      return repo.inserir({ categoriaId: d.categoriaId, limite: limite, ativo: true })[0];
    },

    remover: function (d) { return { removidos: Orcamentos.repo().remover(d.id) }; }
  },

  alertas: function (ctx) {
    var mes = ctx.hoje.slice(0, 7);
    var lista = [];
    Orcamentos.status(mes, ctx.lancamentos, ctx.categorias).forEach(function (o) {
      if (o.pct > 100) {
        lista.push({ tipo: 'orcamento', chave: 'orc100:' + o.categoriaId + ':' + mes, titulo: 'Orçamento estourado',
          mensagem: o.nome + ': ' + Util.moeda(o.gasto) + ' de ' + Util.moeda(o.limite) + ' (' + o.pct + '%).' });
      } else if (o.pct >= 80) {
        lista.push({ tipo: 'orcamento', chave: 'orc80:' + o.categoriaId + ':' + mes, titulo: 'Orçamento quase no limite',
          mensagem: o.nome + ': já usou ' + o.pct + '%. Restam ' + Util.moeda(o.restante) + ' este mês.' });
      }
    });
    return lista;
  }
};

// ============================ METAS ============================
var Metas = {
  TABELA: {
    nome: 'Metas',
    prefixo: 'M',
    colunas: ['id', 'nome', 'tipo', 'alvo', 'atual', 'prazo', 'icone', 'cor', 'concluidaEm', 'criadoEm', 'atualizadoEm'],
    naoTexto: ['alvo', 'atual']
  },
  repo: function () { return Db.repo(Metas.TABELA); },

  enriquecer: function (m) {
    var alvo = Number(m.alvo) || 0, atual = Number(m.atual) || 0, hoje = Util.hoje();
    var falta = Math.max(0, Util.arred(alvo - atual));
    var mesesRestantes = null, porMes = null;
    if (m.prazo && m.prazo > hoje) {
      mesesRestantes = Math.max(1, Math.ceil(Util.diffDias(hoje, m.prazo) / 30.44));
      porMes = Util.arred(falta / mesesRestantes);
    }
    return Object.assign({}, m, {
      alvo: alvo, atual: atual, falta: falta,
      pct: alvo > 0 ? Math.min(100, Math.round(atual / alvo * 100)) : 0,
      mesesRestantes: mesesRestantes, porMes: porMes
    });
  },

  reservaAtual: function () {
    return Util.arred(Metas.repo().todos(function (m) { return m.tipo === 'reserva'; })
      .reduce(function (s, m) { return s + (Number(m.atual) || 0); }, 0));
  }
};

Modulos.metas = {
  tabela: Metas.TABELA,
  acoes: {
    listar: function () {
      return Metas.repo().todos().map(Metas.enriquecer).sort(function (a, b) {
        if (a.tipo !== b.tipo) return a.tipo === 'reserva' ? -1 : 1;
        return (a.prazo || '9999') < (b.prazo || '9999') ? -1 : 1;
      });
    },

    salvar: function (d) {
      var dados = {
        nome: Util.texto(d.nome, 'o nome da meta', { max: 50, obrigatorio: true }),
        tipo: Util.opcao(d.tipo, ['reserva', 'objetivo'], 'Tipo', 'objetivo'),
        alvo: Util.arred(Util.numero(d.alvo, 'Valor da meta', { min: 1, max: 1e9 })),
        prazo: d.prazo ? Util.data(d.prazo, 'Prazo') : '',
        icone: /^[a-z0-9-]{1,40}$/.test(d.icone || '') ? d.icone : 'flag',
        cor: /^#[0-9a-fA-F]{6}$/.test(d.cor || '') ? d.cor : '#C8F031'
      };
      var repo = Metas.repo();
      if (d.id) return Metas.enriquecer(repo.atualizar(d.id, dados));
      dados.atual = Util.arred(Util.numero(d.atual || 0, 'Valor inicial', { min: 0, max: 1e9 }));
      return Metas.enriquecer(repo.inserir(dados)[0]);
    },

    /** Aporte (+) ou retirada (−). Opcionalmente registra como despesa de "poupança". */
    aportar: function (d) {
      var repo = Metas.repo();
      var m = repo.porId(d.id);
      if (!m) throw Util.erro('Meta não encontrada.');
      var valor = Util.numero(d.valor, 'Valor', { min: -1e9, max: 1e9 });
      if (!valor) throw Util.erro('Informe um valor.');
      var atual = Math.max(0, Util.arred((Number(m.atual) || 0) + valor));
      var patch = { atual: atual };
      if (atual >= Number(m.alvo) && !m.concluidaEm) patch.concluidaEm = Util.hoje();
      if (atual < Number(m.alvo)) patch.concluidaEm = '';
      var r = Metas.enriquecer(repo.atualizar(m.id, patch));

      if (valor > 0 && Util.bool(d.registrar)) {
        var cat = Categorias.primeiraDoGrupo('poupanca');
        if (cat) Lancamentos.criar({ tipo: 'despesa', categoriaId: cat.id, valor: valor, data: Util.hoje(),
          status: 'pago', descricao: 'Aporte: ' + m.nome, formaPagamento: 'transferencia' });
      }
      return r;
    },

    remover: function (d) { return { removidos: Metas.repo().remover(d.id) }; }
  },

  alertas: function (ctx) {
    var lista = [];
    Metas.repo().todos().map(Metas.enriquecer).forEach(function (m) {
      if (m.concluidaEm) {
        lista.push({ tipo: 'meta', chave: 'metaok:' + m.id, titulo: 'Meta conquistada!',
          mensagem: 'Você completou "' + m.nome + '". Comemore — e defina o próximo passo.' });
      } else if (m.prazo && m.mesesRestantes === 1 && m.falta > 0) {
        lista.push({ tipo: 'meta', chave: 'meta30:' + m.id, titulo: 'Prazo de meta chegando',
          mensagem: '"' + m.nome + '" vence em ' + m.prazo.split('-').reverse().join('/') + '. Faltam ' + Util.moeda(m.falta) + '.' });
      }
    });
    return lista;
  }
};

;
/* ===== Mod_Sistema.gs ===== */
/**
 * Mod_Sistema.gs · Manutenção: apagar todos os dados (para recomeçar ou repassar o app).
 * © 2026 Adilton Andre · Todos os direitos reservados.
 */
var Modulos = Modulos || {};
Modulos.sistema = {
  acoes: {
    /**
     * Apaga TODOS os lançamentos, contas, metas, orçamentos, avisos, o PIN e os ajustes.
     * Exige o PIN atual e a palavra APAGAR. As abas continuam (só os dados somem).
     */
    zerar: function (d, ctx) {
      Auditoria.atual = null;   // apagar tudo não entra no histórico (o histórico também é apagado)
      var p = PropertiesService.getScriptProperties();
      if (Auth.hash_(String(d.pin || ''), p.getProperty('prumo_sal')) !== p.getProperty('prumo_pin')) throw Util.erro('PIN incorreto.');
      if (String(d.confirmacao || '').trim().toUpperCase() !== 'APAGAR') throw Util.erro('Digite APAGAR para confirmar.');

      Instalador.tabelas().forEach(function (t) {
        var sh = Db.ss().getSheetByName(t.nome);
        if (!sh) return;
        var ultima = sh.getLastRow();
        if (ultima > 1) sh.deleteRows(2, ultima - 1);
      });
      Db._repos = {};
      ['prumo_pin', 'prumo_sal', 'prumo_ajustes', 'prumo_licoes'].forEach(function (k) { p.deleteProperty(k); });
      var cache = CacheService.getScriptCache();
      cache.remove('prumo_s_' + ctx.token);
      cache.remove('prumo_verif');
      cache.remove('prumo_tent');

      Instalador.sincronizar();   // recria categorias padrão e a conta "Dinheiro"
      return { zerado: true };
    }
  }
};

;
/* ===== Util.gs ===== */
/**
 * Util.gs · Funções utilitárias: datas, dinheiro e validação.
 * Toda entrada que vem do navegador passa por aqui antes de tocar a planilha.
 */
var Util = {

  /** Erro "amigável": a mensagem é mostrada ao usuário. */
  erro: function (msg, codigo) {
    var e = new Error(msg);
    e.amigavel = true;
    e.codigo = codigo || null;
    return e;
  },

  /** IDs sempre começam com letra (evita que a planilha converta em número). */
  id: function (prefixo) {
    return (prefixo || 'X') + Utilities.getUuid().replace(/-/g, '').slice(0, 11).toUpperCase();
  },

  // ---------- Datas (sempre como texto ISO: yyyy-MM-dd) ----------
  agora: function () { return Utilities.formatDate(new Date(), APP.FUSO, 'yyyy-MM-dd HH:mm:ss'); },
  hoje: function () { return Utilities.formatDate(new Date(), APP.FUSO, 'yyyy-MM-dd'); },
  mesAtual: function () { return Util.hoje().slice(0, 7); },
  mesDe: function (iso) { return String(iso || '').slice(0, 7); },

  /** Soma meses preservando o dia (31/01 + 1 mês = 28/02). */
  addMeses: function (iso, n) {
    var p = String(iso).split('-').map(Number);
    var alvo = new Date(Date.UTC(p[0], p[1] - 1 + n, 1, 12));
    var ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0, 12)).getUTCDate();
    alvo.setUTCDate(Math.min(p[2] || 1, ultimo));
    return alvo.toISOString().slice(0, 10);
  },
  addDias: function (iso, n) {
    var d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  },
  diffDias: function (de, ate) {
    return Math.round((new Date(ate + 'T12:00:00Z') - new Date(de + 'T12:00:00Z')) / 86400000);
  },
  /** Mês deslocado: mesMais('2026-11', -2) => '2026-09' */
  mesMais: function (mes, n) { return Util.addMeses(mes + '-01', n).slice(0, 7); },
  diasNoMes: function (mes) {
    var p = mes.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1], 0, 12)).getUTCDate();
  },

  // ---------- Dinheiro ----------
  arred: function (n) { return Math.round((Number(n) || 0) * 100) / 100; },
  soma: function (lista, filtro) {
    return Util.arred(lista.reduce(function (s, l) {
      return (!filtro || filtro(l)) ? s + (Number(l.valor) || 0) : s;
    }, 0));
  },
  moeda: function (n) {
    var v = Util.arred(n), neg = v < 0;
    var partes = Math.abs(v).toFixed(2).split('.');
    partes[0] = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + 'R$ ' + partes[0] + ',' + partes[1];
  },
  pct: function (n) { return Math.round((Number(n) || 0) * 100) + '%'; },

  // ---------- Validação ----------
  texto: function (v, nome, opt) {
    opt = opt || {};
    var s = String(v === null || v === undefined ? '' : v)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (opt.obrigatorio && !s) throw Util.erro('Informe ' + nome + '.');
    return s.slice(0, opt.max || 120);
  },

  numero: function (v, nome, opt) {
    opt = opt || {};
    var n = typeof v === 'number' ? v : Number(String(v === null || v === undefined ? '' : v).replace(',', '.'));
    if (!isFinite(n)) throw Util.erro(nome + ' inválido.');
    if (opt.inteiro) n = Math.round(n);
    if (opt.min !== undefined && n < opt.min) throw Util.erro(nome + ' deve ser no mínimo ' + opt.min + '.');
    if (opt.max !== undefined && n > opt.max) throw Util.erro(nome + ' deve ser no máximo ' + opt.max + '.');
    return n;
  },

  data: function (v, nome) {
    var s = String(v || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw Util.erro((nome || 'Data') + ' inválida.');
    var d = new Date(s + 'T12:00:00Z');
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw Util.erro((nome || 'Data') + ' inválida.');
    return s;
  },

  mes: function (v) {
    var s = String(v || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw Util.erro('Mês inválido.');
    return s;
  },

  opcao: function (v, lista, nome, padrao) {
    if ((v === undefined || v === null || v === '') && padrao !== undefined) return padrao;
    if (lista.indexOf(v) < 0) throw Util.erro(nome + ' inválido(a).');
    return v;
  },

  bool: function (v) { return v === true || v === 'true' || v === 'TRUE' || v === 1; },

  /** Converte o que vem da planilha para tipos previsíveis. */
  normalizar: function (v) {
    if (v instanceof Date) {
      var s = Utilities.formatDate(v, APP.FUSO, 'yyyy-MM-dd HH:mm:ss');
      return s.slice(11) === '00:00:00' ? s.slice(0, 10) : s;
    }
    if (v === 'TRUE') return true;
    if (v === 'FALSE') return false;
    return v;
  },

  /** Evita injeção de fórmulas (=, +, -, @) ao gravar texto na planilha. */
  celula: function (v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
    return v;
  }
};

;
/* ===== servidor-loja.js (extensões da versão loja) ===== */
/*
 * servidor-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Extensões do "servidor" que existem só na versão loja. Seguem o mesmo padrão de
 * módulos do Prumo (Modulos.x.acoes) e não alteram os arquivos originais.
 */
var Modulos = Modulos || {};

/* ---------- Ordem das contas: "minha ordem" ou "usadas recentemente" ---------- */
var OrdemContas = {
  CHAVE: 'prumo_ordem_contas',
  modo: function () {
    var m = PropertiesService.getScriptProperties().getProperty(OrdemContas.CHAVE);
    return m === 'recente' ? 'recente' : 'manual';
  },
  /** Data do último lançamento ou transferência de cada conta (texto "aaaa-mm-dd hh:mm:ss"). */
  ultimoUso: function () {
    var uso = {};
    var marca = function (id, quando) { if (id && quando && (!uso[id] || String(quando) > uso[id])) uso[id] = String(quando); };
    Lancamentos.repo().todos().forEach(function (l) { marca(l.contaId, l.criadoEm); });
    Transferencias.repo().todos().forEach(function (t) { marca(t.origemId, t.criadoEm); marca(t.destinoId, t.criadoEm); });
    return uso;
  },
  ordenar: function (lista, uso) {
    return lista.sort(function (a, b) {
      var ua = uso[a.id] || '', ub = uso[b.id] || '';
      if (ua !== ub) return ua < ub ? 1 : -1;
      return (Number(a.ordem) || 0) - (Number(b.ordem) || 0);
    });
  }
};

(function () {
  var resumoOriginal = Contas.resumo;
  Contas.resumo = function () {
    var r = resumoOriginal.apply(Contas, arguments);
    if (r && OrdemContas.modo() === 'recente') {
      var uso = OrdemContas.ultimoUso();
      OrdemContas.ordenar(r.contas, uso);
      OrdemContas.ordenar(r.cartoes, uso);
    }
    return r;
  };
})();

Modulos.ordemContas = {
  acoes: {
    obter: function () {
      var ids = Contas.repo().todos()
        .sort(function (a, b) { return (Number(a.ordem) || 0) - (Number(b.ordem) || 0); })
        .map(function (c) { return c.id; });
      return { modo: OrdemContas.modo(), ids: ids };
    },
    /** d.modo: 'manual' | 'recente'; d.ids: ids na ordem desejada (modo manual). */
    salvar: function (d) {
      var modo = Util.opcao(d.modo, ['manual', 'recente'], 'Ordem');
      PropertiesService.getScriptProperties().setProperty(OrdemContas.CHAVE, modo);
      if (modo === 'manual' && Array.isArray(d.ids)) {
        var repo = Contas.repo(), existe = {};
        repo.todos().forEach(function (c) { existe[c.id] = c; });
        var pos = 0;
        d.ids.slice(0, 200).forEach(function (id) {
          id = String(id);
          if (!existe[id]) return;
          pos++;
          if (Number(existe[id].ordem) !== pos) repo.atualizar(id, { ordem: pos });
        });
      }
      return { modo: modo };
    }
  }
};

// Nome amigável no Histórico e na barra "Desfazer"
if (typeof Auditoria !== 'undefined' && Auditoria.ROTULOS) Auditoria.ROTULOS['ordemContas.salvar'] = 'Ordem das contas';

/* ---------- Fixa mensal "sem data para acabar" (até cancelar) ---------- */
var SemFim = {
  CHAVE: 'prumo_sem_fim',
  MANTER: 12,   // sempre 12 meses à frente
  grupos: function () {
    try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(SemFim.CHAVE) || '[]'); } catch (e) { return []; }
  },
  gravar: function (lista) {
    PropertiesService.getScriptProperties().setProperty(SemFim.CHAVE, JSON.stringify(lista));
  },
  marcar: function (grupoId) {
    var l = SemFim.grupos();
    if (grupoId && l.indexOf(grupoId) < 0) { l.push(grupoId); SemFim.gravar(l); }
  },
  /** Cria os meses que faltam para manter 12 cobranças futuras. Se todas as futuras foram excluídas, a cobrança foi cancelada. */
  estender: function () {
    var lista = SemFim.grupos(), ficam = [], criados = 0, hoje = Util.hoje(), repo = Lancamentos.repo();
    lista.forEach(function (g) {
      var itens = repo.todos(function (l) { return l.grupoId === g; })
        .sort(function (a, b) { return (Number(a.parcela) || 0) - (Number(b.parcela) || 0); });
      var futuros = itens.filter(function (l) { return l.data > hoje; }).length;   // depois de hoje
      if (!itens.length || !futuros) return;          // cancelada: para de criar
      ficam.push(g);
      var primeiro = itens[0], ultimo = itens[itens.length - 1];
      var conta = ultimo.contaId ? Contas.repo().porId(ultimo.contaId) : null;
      var novos = [], n = Number(ultimo.parcela) || itens.length;
      for (var k = futuros; k < SemFim.MANTER; k++) {
        n++;
        var l = {
          tipo: ultimo.tipo, descricao: ultimo.descricao, categoriaId: ultimo.categoriaId, formaPagamento: ultimo.formaPagamento,
          obs: '', valor: ultimo.valor, data: Util.addMeses(primeiro.data, n - 1), status: 'pendente',
          grupoId: g, parcela: n, totalParcelas: n, recorrencia: 'mensal'
        };
        Lancamentos.aplicarConta_(l, conta);
        novos.push(l);
      }
      if (novos.length) { repo.inserir(novos); criados += novos.length; }
    });
    if (ficam.length !== lista.length) SemFim.gravar(ficam);
    return { criados: criados, ativas: ficam.length };
  }
};

(function () {
  var criarOriginal = Modulos.lancamentos.acoes.criar;
  Modulos.lancamentos.acoes.criar = function (d) {
    if (d && d.semFim && d.modo === 'recorrente') d.meses = SemFim.MANTER;
    var r = criarOriginal.apply(this, arguments);
    if (d && d.semFim && d.modo === 'recorrente' && r && r.primeiro) SemFim.marcar(r.primeiro.grupoId);
    return r;
  };
})();

Modulos.semFim = {
  acoes: {
    estender: function () { return SemFim.estender(); },
    listar: function () { return { grupos: SemFim.grupos() }; }
  }
};
if (typeof Auditoria !== 'undefined' && Auditoria.ROTULOS) Auditoria.ROTULOS['semFim.estender'] = 'Cobrança fixa sem fim (meses seguintes)';

/* ---------- Data do pagamento informada no formulário ("Pago em") ---------- */
(function () {
  function dataPago_(d, l) {
    var h = Util.hoje();
    if (d && d.pagoEm) {
      var v = Util.data(d.pagoEm, 'Data do pagamento');
      if (v > h) throw Util.erro('A data do pagamento não pode ser depois de hoje.');
      return v;
    }
    if (l.pagoEm) return String(l.pagoEm).slice(0, 10);
    return l.data && l.data < h ? l.data : h;
  }
  var acoes = Modulos.lancamentos.acoes;
  var criarAntes = acoes.criar;
  acoes.criar = function (d) {
    var r = criarAntes.apply(this, arguments);
    var l = r && r.primeiro && Lancamentos.repo().porId(r.primeiro.id);
    if (l && l.status === 'pago' && !(l.contaId && Contas.ehCartao(l.contaId))) {
      Lancamentos.repo().atualizar(l.id, { pagoEm: dataPago_(d, { data: l.data }) });
    }
    return r;
  };
  var atualizarAntes = acoes.atualizar;
  acoes.atualizar = function (d) {
    var r = atualizarAntes.apply(this, arguments);
    var l = Lancamentos.repo().porId(d.id);
    if (l && !(l.contaId && Contas.ehCartao(l.contaId))) {
      if (l.status === 'pago') {
        var v = dataPago_(d, l);
        if (String(l.pagoEm || '').slice(0, 10) !== v) Lancamentos.repo().atualizar(l.id, { pagoEm: v });
      } else if (l.pagoEm && 'status' in d) Lancamentos.repo().atualizar(l.id, { pagoEm: '' });
    }
    return r;
  };
})();

/* ---------- Extrato pela data do pagamento ----------
 * Conta paga (fora do cartão) aparece no Extrato no dia em que foi paga ("Pago em").
 * O vencimento original continua gravado e vai junto no campo "vencimento". */
var DataPagamento = {
  cartoes_: function () {
    var m = {}; Contas.repo().todos().forEach(function (c) { if (c.tipo === 'credito') m[c.id] = 1; }); return m;
  },
  efetiva: function (l, cartoes) {
    if (l.status === 'pago' && l.pagoEm && !(l.contaId && cartoes[l.contaId])) {
      var p = String(l.pagoEm).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    }
    return l.data;
  }
};
(function () {
  Modulos.lancamentos.acoes.listar = function (d) {
    var mes = Util.mes(d.mes || Util.mesAtual()), cartoes = DataPagamento.cartoes_();
    return Lancamentos.repo().todos().map(function (l) {
      var ef = DataPagamento.efetiva(l, cartoes);
      if (Util.mesDe(ef) !== mes) return null;
      return ef === l.data ? l : Object.assign({}, l, { data: ef, vencimento: l.data });
    }).filter(Boolean).sort(function (a, b) {
      if (a.data !== b.data) return a.data < b.data ? 1 : -1;
      return a.criadoEm < b.criadoEm ? 1 : -1;
    });
  };
})();
