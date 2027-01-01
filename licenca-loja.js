/*
 * licenca-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Teste grátis, assinatura e o escudinho do desenvolvedor. A central (CENTRAL_URL)
 * só sabe quem é o cliente e até quando; as finanças nunca são enviadas para ela.
 * Vencido ou suspenso: continua vendo e baixando tudo, mas não lança nada novo.
 */
(function (G) {
  'use strict';
  const CFG = G.PRUMO_LOJA || {}, Loja = G.Loja, P = G.Prumo;
  const CHAVE = 'prumoLojaLicenca', DIA = 864e5;
  const esc = s => UI.esc(s);
  const hoje = () => P.hoje();
  const dataBr = s => (s ? s.split('-').reverse().join('/') : '');
  const zap = (c, msg) => 'https://wa.me/' + encodeURIComponent(c.whatsapp) + '?text=' + encodeURIComponent(msg);
  const MESES = [1, 2, 3, 6, 12].map(n => '<option value="' + n + '">' + n + (n === 1 ? ' mês' : ' meses') + '</option>').join('');
  let atual = null;

  // ---------------- Central ----------------
  async function central(acao, dados) {
    const token = await Loja.acesso();
    let r;
    try {
      const x = await fetch(CFG.CENTRAL_URL, { method: 'POST', body: JSON.stringify({ acao, token, dados: dados || {} }) });   // text/plain: sem pré-verificação CORS
      if (!x.ok) throw new Error('x');
      r = await x.json();
    } catch (e) { throw new Error('Não consegui conferir sua assinatura. Verifique a internet e tente de novo.'); }
    if (r.ok) return r.dados;
    const e = new Error(r.erro); e.codigo = r.codigo; throw e;
  }
  function guardada() { try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { return null; } }
  function aplicar(l, salvar) {
    atual = l;
    if (salvar) try { localStorage.setItem(CHAVE, JSON.stringify({ l, em: Date.now() })); } catch (e) { console.info('Sem memória no navegador'); }
    faixa();
    escudo(document.querySelector('#lock .lock-card'));   // também na tela do PIN
    return l;
  }
  /* A data vale mesmo com o app aberto há dias ou sem falar com a central. */
  function situacao() {
    if (!atual) return 'ativa';
    return atual.situacao === 'ativa' && atual.validade && atual.validade < hoje() ? 'vencida' : atual.situacao;
  }
  const pode = () => situacao() === 'ativa';
  const faltam = () => Math.round((Date.parse(atual.validade) - Date.parse(hoje())) / DIA);
  const nome = () => ({ ativa: atual.teste ? 'Teste grátis' : 'Assinatura ativa', vencida: atual.teste ? 'O teste grátis terminou' : 'Assinatura vencida', bloqueado: 'Assinatura suspensa' }[situacao()] || 'Assinatura');
  async function atualizar() { return aplicar(await central('licenca'), true); }

  /* Antes de abrir a planilha. achar(): diz se a pessoa já tem uma planilha do Prumo. */
  async function abrir(achar) {
    if (!CFG.CENTRAL_URL) return;
    const g = guardada(), firme = g && ['ativa', 'vencida', 'bloqueado'].indexOf(g.l.situacao) >= 0;
    if (firme && g.l.pode && Date.now() - g.em < 7 * DIA && Date.now() >= g.em) {
      aplicar(g.l);
      if (pode()) { atualizar().catch(e => console.info('Assinatura fica para depois:', e.message)); return; }
    }
    let l;
    try { l = await central('licenca'); }
    catch (e) {
      if (e.codigo === 'INSTALAR') return;                                        // central ainda não ligada
      if (firme && Date.now() - g.em < 15 * DIA) { aplicar(g.l); return; }        // central fora do ar: segue com o que sabia
      throw e;
    }
    if (l.situacao === 'novo' && await achar()) l = await central('licenca', { jaUsava: true });
    if (!l.pode && (l.situacao === 'novo' || !(await achar()))) l = await escolher(l);
    aplicar(l, true);
  }

  // ---------------- Telas antes de entrar ----------------
  let vigia = 0;
  function escolher(l) {
    return new Promise(ok => {
      const seguir = n => {
        clearInterval(vigia);
        if (n.pode) { Loja.telaCarregando('Abrindo o seu Prumo...'); return ok(n); }
        ({ novo: telaModo, pendente: telaEspera }[n.situacao] || telaParada)(n, seguir);
      };
      seguir(l);
    });
  }
  const conta = l => '<p class="lic-conta">Conta: ' + esc(l.email) + ' · <button type="button" class="lic-link" data-trocar>trocar</button></p>';
  function montar(html) {
    const el = Loja.tela(Loja.logo + html + Loja.rodape());
    const t = el.querySelector('[data-trocar]');
    if (t) t.onclick = () => { clearInterval(vigia); Loja.sairDoGoogle(); };
    return el;
  }
  function enviar(form, f) {
    form.onsubmit = async e => {
      e.preventDefault();
      const b = form.querySelector('[type=submit]'), m = form.querySelector('.lic-erro');
      m.textContent = ''; UI.carregando(b, true);
      try { await f(form.elements); } catch (x) { m.textContent = x.message; }
      if (b.isConnected) UI.carregando(b, false);
    };
  }
  function telaModo(l, seguir) {
    const t = l.diasTeste;
    const op = (v, a, b, on) => '<label class="lic-op"><input type="radio" name="modo" value="' + v + '"' + (on ? ' checked' : '') + '><span><b>' + a + '</b><small>' + b + '</small></span></label>';
    const el = montar('<h1 class="lock-titulo">Como você quer começar?</h1>' + conta(l) + '<form class="lic-form">' +
      (t ? op('teste', 'Testar grátis por ' + t + ' dias', 'Começa agora, sem pagar e sem cartão.', true) : '') +
      op('assinar', 'Quero assinar', esc(l.contato.nome) + ' combina o valor com você e libera.', !t) + op('codigo', 'Tenho um código de ativação', 'O app abre liberado na hora.') +
      '<div data-so="assinar"><label class="lbl">Por quanto tempo?</label><select name="interesse" class="form-select">' + MESES + '</select></div>' +
      '<div data-so="codigo"><label class="lbl">Código de ativação</label><input name="codigo" class="form-control" autocomplete="off" autocapitalize="characters"></div>' +
      '<label class="lbl">Seu WhatsApp com DDD</label><input name="whatsapp" type="tel" inputmode="tel" autocomplete="tel-national" class="form-control" required>' +
      '<p class="lic-nota">Ao continuar, você aceita os <a href="termos.html" target="_blank">termos</a>. Seu nome, e-mail e WhatsApp vão para o desenvolvedor. Suas finanças, não.</p>' +
      '<p class="lic-erro" role="alert"></p><button class="btn btn-prumo btn-lg w-100" type="submit">Continuar</button></form>');
    const f = el.querySelector('form'), c = f.elements;
    const mostra = () => f.querySelectorAll('[data-so]').forEach(x => { x.hidden = x.dataset.so !== c.modo.value; });
    f.onchange = mostra; mostra();
    enviar(f, async () => {
      const m = c.modo.value;
      if (m === 'codigo' && !c.codigo.value.trim()) throw new Error('Digite o código de ativação.');
      seguir(await central('pedir', { modo: m, whatsapp: c.whatsapp.value, interesse: c.interesse.value, codigo: m === 'codigo' ? c.codigo.value : '' }));
    });
  }
  function telaEspera(l, seguir) {
    const el = montar('<h1 class="lock-titulo">Pedido enviado</h1><p class="lock-sub">Assim que ' + esc(l.contato.nome) + ' liberar, esta tela muda sozinha. Você também recebe um e-mail.</p>' + conta(l) +
      '<a class="btn btn-prumo btn-lg w-100" target="_blank" rel="noopener" href="' + esc(zap(l.contato, 'Olá! Pedi a liberação do Prumo com a conta ' + l.email + '.')) + '"><i class="bi bi-whatsapp"></i> Falar no WhatsApp</a>' +
      '<button class="btn btn-suave w-100 mt-2" data-ver>Já fui liberado</button><button class="btn btn-suave w-100 mt-2" data-outro>Tenho um código ou quero testar</button><p class="lic-erro mt-2" role="alert"></p>');
    const ver = async quieto => {
      try { const n = await central('licenca'); if (n.situacao !== l.situacao) seguir(n); else if (!quieto) el.querySelector('.lic-erro').textContent = 'Ainda não foi liberado.'; }
      catch (e) { if (!quieto) el.querySelector('.lic-erro').textContent = e.message; }
    };
    el.querySelector('[data-ver]').onclick = () => ver();
    el.querySelector('[data-outro]').onclick = () => { clearInterval(vigia); telaModo(l, seguir); };
    vigia = setInterval(() => { if (!document.hidden) ver(true); }, 30000);
  }
  function telaParada(l, seguir) {
    const el = montar('<h1 class="lock-titulo">' + (l.situacao === 'bloqueado' ? 'Assinatura suspensa' : 'Seu prazo terminou') + '</h1><p class="lock-sub">Fale com ' + esc(l.contato.nome) + ' para continuar.</p>' + conta(l) +
      '<a class="btn btn-prumo btn-lg w-100" target="_blank" rel="noopener" href="' + esc(zap(l.contato, 'Olá! Quero assinar o Prumo com a conta ' + l.email + '.')) + '"><i class="bi bi-whatsapp"></i> Falar no WhatsApp</a>' +
      '<button class="btn btn-suave w-100 mt-2" data-ver>Conferir de novo</button><p class="lic-erro mt-2" role="alert"></p>');
    el.querySelector('[data-ver]').onclick = async () => { try { const n = await central('licenca'); if (n.pode) seguir(n); else el.querySelector('.lic-erro').textContent = 'Ainda não foi liberado.'; } catch (e) { el.querySelector('.lic-erro').textContent = e.message; } };
  }

  // ---------------- Trava: só o que grava coisa nova ----------------
  const GRAVA = /^(categorias\.(salvar|remover)|contas\.(salvar|remover|ajustarSaldo|transferir|confirmarTransferencia|removerTransferencia|pagarFatura)|historico\.desfazer|lancamentos\.(criar|atualizar|alternarStatus|pagar|editarParcelas|removerVarios|remover)|orcamentos\.(salvar|remover)|metas\.(salvar|aportar|remover))$/;
  const aviso = () => nome() + '. Você continua vendo e baixando tudo. Para lançar de novo, assine em Ajustes.';
  const apiOriginal = G.api;
  G.api = function (token, acao, dados) {
    if (!pode()) {
      if (acao === 'semFim.estender') return JSON.stringify({ ok: true, data: { criados: 0, ativas: 0 } });
      if (GRAVA.test(String(acao))) return JSON.stringify({ ok: false, erro: aviso(), codigo: 'LICENCA' });
    }
    return apiOriginal(token, acao, dados);
  };

  // ---------------- Dentro do app ----------------
  function faixa() {
    const v = document.getElementById('view');
    if (!v) return;
    teste();
    let f = document.getElementById('licFaixa'), t = '';
    if (atual) {
      if (!pode()) t = nome() + '. Toque para renovar.';
      else if (atual.validade && faltam() <= 7) t = (atual.teste ? 'O teste grátis' : 'Sua assinatura') + (faltam() === 0 ? ' termina hoje.' : ' termina em ' + faltam() + (faltam() === 1 ? ' dia.' : ' dias.'));
    }
    if (!t) { if (f) f.remove(); return; }
    if (!f) { f = document.createElement('button'); f.id = 'licFaixa'; f.type = 'button'; f.className = 'lic-faixa'; f.onclick = folha; v.parentNode.insertBefore(f, v); }
    f.innerHTML = '<i class="bi bi-key"></i><span>' + esc(t) + '</span>';
  }
  /* Teste grátis: na tela inicial desde o primeiro dia. Nos últimos 7 dias, a faixa amarela assume em todas as telas. */
  function teste() {
    const v = document.getElementById('view'), f = document.getElementById('licTeste');
    if (f) f.remove();
    if (P.estado.view !== 'inicio' || !atual || !atual.teste || !atual.validade || !pode() || faltam() <= 7) return;
    const b = document.createElement('button');
    b.id = 'licTeste'; b.type = 'button'; b.className = 'lic-faixa lic-teste'; b.onclick = folha;
    b.innerHTML = '<i class="bi bi-gift"></i><span>Teste grátis: faltam ' + faltam() + ' dias</span><b>Assinar</b>';
    v.insertBefore(b, v.firstChild);
  }
  function folha() {
    const l = atual, c = l.contato;
    UI.folha({
      titulo: 'Assinatura',
      corpo: '<div class="lic-resumo"><b>' + esc(nome()) + '</b><span>' + (l.validade ? (pode() ? 'Vale até ' : 'Terminou em ') + dataBr(l.validade) : 'Sem vencimento') + '</span></div>' +
        (pode() ? '' : '<p class="text-muted">Você continua vendo e baixando tudo. Só não dá para lançar nada novo.</p>') +
        (l.validade || !pode() ? '<form class="lic-form" data-assinar><label class="lbl">' + (l.teste ? 'Quero assinar por' : 'Quero renovar por') + '</label><select name="interesse" class="form-select">' + MESES + '</select><p class="lic-erro" role="alert"></p><button class="btn btn-prumo w-100" type="submit">Enviar pedido</button></form>' +
          (l.situacao === 'bloqueado' ? '' : '<form class="lic-form" data-codigo><label class="lbl">Tenho um código de ativação</label><input name="codigo" class="form-control" autocomplete="off" autocapitalize="characters" required><label class="lbl">Seu WhatsApp com DDD</label><input name="whatsapp" type="tel" inputmode="tel" class="form-control" required><p class="lic-erro" role="alert"></p><button class="btn btn-suave w-100" type="submit">Ativar código</button></form>') : '') +
        '<a class="btn btn-suave w-100 mt-3" target="_blank" rel="noopener" href="' + esc(zap(c, 'Olá! Uso o Prumo com a conta ' + l.email + ' e quero falar sobre a assinatura.')) + '"><i class="bi bi-whatsapp"></i> Falar com ' + esc(c.nome) + '</a>' +
        '<button class="btn btn-suave w-100 mt-2" type="button" data-conferir>Conferir agora</button>',
      aoAbrir(el) {
        const a = el.querySelector('[data-assinar]'), k = el.querySelector('[data-codigo]');
        if (a) enviar(a, async e => { await central('assinar', { interesse: e.interesse.value }); UI.fecharFolha(); UI.toast('Pedido enviado. ' + c.nome + ' vai falar com você.'); });
        if (k) enviar(k, async e => { aplicar(await central('pedir', { codigo: e.codigo.value, whatsapp: e.whatsapp.value }), true); UI.fecharFolha(); UI.toast(nome() + (atual.validade ? ' até ' + dataBr(atual.validade) : '') + '.'); P.recarregar(); });
        el.querySelector('[data-conferir]').onclick = ev => UI.acao(ev.currentTarget, async () => { await atualizar(); UI.fecharFolha(); UI.toast(nome() + (pode() && atual.validade ? ' até ' + dataBr(atual.validade) : '') + '.'); P.recarregar(); }).catch(() => { });
      }
    });
  }
  /* O escudinho só aparece nas contas do desenvolvedor. Em qualquer conta, 5 toques seguidos no
     símbolo do Prumo também levam ao painel. Nenhum dos dois dá acesso: quem decide é a central. */
  function marcarVinda() {   // veio de dentro do app, com o PIN já digitado
    try { if (P.estado.token) sessionStorage.setItem('prumoPainel', '1'); else sessionStorage.removeItem('prumoPainel'); } catch (e) { console.info('Sem memória no navegador'); }
  }
  document.addEventListener('click', e => { if (e.target.closest('.lic-escudo')) marcarVinda(); }, true);
  let toques = [];
  document.addEventListener('click', e => {
    if (!e.target.closest('.lock-brand,.side-brand,.topo-logo')) { toques = []; return; }
    toques = toques.filter(t => Date.now() - t < 3000).concat(Date.now());
    if (toques.length < 5) return;
    toques = []; marcarVinda(); location.href = 'painel.html';
  }, true);
  function escudo(el) {
    if (!el) return;
    const tem = el.querySelector('.lic-escudo');
    if (!atual || !atual.painel) { if (tem) tem.remove(); return; }
    if (!tem) el.insertAdjacentHTML('beforeend', '<a class="lic-escudo" href="painel.html" title="Painel do desenvolvedor" aria-label="Painel do desenvolvedor"><i class="bi bi-shield-check"></i></a>');
  }
  ['ajustes', 'sobre'].forEach(id => {
    const v = P.views[id];
    if (!v) return;
    const antes = v.render;
    v.render = async function (el) {
      await antes.call(this, el);
      if (!atual) return;
      if (id === 'ajustes' && !el.querySelector('#licBloco')) {
        const s = document.createElement('section');
        s.className = 'painel'; s.id = 'licBloco';
        s.innerHTML = '<div class="painel-cab"><h3><i class="bi bi-key"></i> Assinatura</h3></div><div class="ajuste"><div><b>' + esc(nome()) + '</b><small>' + (atual.validade ? (pode() ? 'Vale até ' : 'Terminou em ') + dataBr(atual.validade) : 'Sem vencimento') + '</small></div><button class="btn btn-suave" type="button">Ver</button></div>';
        s.querySelector('button').onclick = folha;
        const col = el.querySelector('.row > div'); if (col) col.insertBefore(s, col.firstChild); else el.appendChild(s);
        el.addEventListener('click', e => { if (!pode() && e.target.closest('#lojaImportar')) { e.stopPropagation(); UI.toast(aviso(), 'erro'); } }, true);
      }
      escudo(el);
    };
  });
  if (P.views.inicio) {
    const antes = P.views.inicio.render;
    P.views.inicio.render = async function (el) { await antes.call(this, el); teste(); };
  }
  P.on('entrou', faixa);
  let conferido = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !atual || !Loja.planilhaId || Date.now() - conferido < 36e5) return;
    conferido = Date.now(); atualizar().catch(() => { });
  });

  /* Abriu sem internet: usa a última resposta da central guardada no aparelho. */
  function semInternet() { const g = guardada(); if (g && g.l) aplicar(g.l); }
  /* A internet voltou: confere de novo, sem atrapalhar se a central não responder. */
  function conferir() { if (CFG.CENTRAL_URL) atualizar().catch(e => console.info('Assinatura fica para depois:', e.message)); }
  G.PrumoLicenca = { abrir, pode, folha, semInternet, conferir };
})(window);
