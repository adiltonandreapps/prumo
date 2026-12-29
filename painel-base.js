/* Gaveta - desenvolvido por Adilton Andre (adiltonandre@gmail.com). (c) 2026 Todos os direitos reservados. */
/* Peças de tela usadas pelo app e pelo painel. */
var pilha = [];
var $ = function (s, r) { return (r || document).querySelector(s); };
function esc(v) { return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var FORMAS = {
  pasta: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.5l3.5 2"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16"/>',
  familia: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M16 5.2a3.2 3.2 0 0 1 0 5.8M17.5 14.4c2.2.8 3.5 2.8 3.5 5.6"/>',
  conta: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>',
  busca: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>', voltar: '<path d="M15 5l-7 7 7 7"/>', seta: '<path d="M9 5l7 7-7 7"/>',
  estrela: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  baixar: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>', enviar: '<path d="M12 15V4M7.5 8 12 3.5 16.5 8M5 12v7h14v-7"/>',
  lapis: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/>', lixo: '<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 13h8.4L17 7"/>',
  foto: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 4 3 3-2.500 4 3.500"/>',
  clipe: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 18v-6M9.500 14.500 12 12l2.500 2.500"/>',
  mais: '<path d="M12 5v14M5 12h14"/>', girar: '<path d="M19 12a7 7 0 1 1-2.200-5.100L19 9M19 4v5h-5"/>', recorte: '<path d="M7 2v15h15M2 7h15v15"/>',
  google: '<path d="M20.500 12.200c0-.6-.1-1.100-.2-1.600H12v3.200h4.800a4.100 4.100 0 0 1-1.800 2.700v2.200h2.900c1.700-1.600 2.600-3.900 2.600-6.500z" fill="#4285F4" stroke="none"/><path d="M12 21c2.400 0 4.500-.8 5.900-2.200L15 16.500c-.8.5-1.800.9-3 .9-2.300 0-4.300-1.600-5-3.700H4v2.300A9 9 0 0 0 12 21z" fill="#34A853" stroke="none"/><path d="M7 13.700a5.400 5.400 0 0 1 0-3.400V8H4a9 9 0 0 0 0 8z" fill="#FBBC05" stroke="none"/><path d="M12 6.600c1.300 0 2.500.5 3.400 1.300l2.600-2.600A9 9 0 0 0 4 8l3 2.300c.7-2.100 2.700-3.700 5-3.700z" fill="#EA4335" stroke="none"/>',
  painel: '<path d="M12 3l8 3v5.500c0 4.700-3.300 8-8 9.500-4.700-1.500-8-4.800-8-9.500V6z"/><path d="m9 12 2.200 2.200L15.200 10"/>',
  ajuda: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.700 2.200c-.8.5-1.200 1-1.200 1.800M12 16.800v.1"/>',
  cadeado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', celular: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>', dinheiro: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/>', ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  chave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.500-8.500M16 7l3 3"/>', sair: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>'
};
function ic(n) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + FORMAS[n] + '</svg>'; }
function dois(n) { return ('0' + n).slice(-2); }
function iso(d) { return d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()); }
function hoje() { return iso(new Date()); }
function dataBr(s) { return s ? s.slice(0, 10).split('-').reverse().join('/') : ''; }
function quando(s) { return s ? new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; }
function dinheiro(v) { return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function tamanho(b) { return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB'; }
function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
function lerValor(t) {
  t = String(t || '').replace(/[R$\s]/g, '');
  if (!t) return null;
  if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) throw new Error('Confira o valor. Exemplo: 1.250,90');
  return Math.round(Number(t) * 100) / 100;
}
function respirar() { return new Promise(function (r) { setTimeout(r, 40); }); }
function avisar(t, erro) {
  var p = document.createElement('p');
  p.textContent = t; if (erro) p.className = 'e';
  $('#avisos').replaceChildren(p);
  setTimeout(function () { p.remove(); }, erro ? 6000 : 3200);
}
function tampa(t) {
  var d = $('.tampa');
  if (!t) { if (d) d.remove(); return; }
  if (!d) { d = document.createElement('div'); d.className = 'tampa'; d.setAttribute('role', 'alert'); d.innerHTML = '<div><span class="giro"></span><b></b></div>'; document.body.appendChild(d); }
  $('b', d).textContent = t;
}
/* Barra de andamento dentro da tampa, de 0 a 1. */
function andamento(v) {
  var c = $('.tampa div');
  if (!c) return;
  var a = $('.anda', c);
  if (!a) { a = document.createElement('div'); a.className = 'anda'; a.innerHTML = '<i></i>'; c.appendChild(a); }
  a.firstChild.style.width = Math.round(v * 100) + '%';
}

/* ---------- servidor ---------- */
/* Login só do painel. Não mexe na conta que está aberta no Prumo e fica só na memória desta página:
   ao sair ou recarregar, some. Assim dá para abrir o painel até no aparelho de um cliente. */
var acessoPainel = null, veioDoApp = false;
try { veioDoApp = sessionStorage.getItem('prumoPainel') === '1'; sessionStorage.removeItem('prumoPainel'); } catch (e) { console.info('Sem memória no navegador'); }
function entrarNoPainel() {
  return new Promise(function (ok, falha) {
    if (!(window.google && google.accounts && google.accounts.oauth2)) return falha(new Error('O login do Google ainda não carregou. Confira a internet e tente de novo.'));
    google.accounts.oauth2.initTokenClient({
      client_id: window.PRUMO_LOJA.CLIENT_ID, scope: 'openid email profile', include_granted_scopes: false,
      callback: function (r) {
        if (!r || !r.access_token) return falha(new Error('Não foi possível entrar com o Google.'));
        acessoPainel = { t: r.access_token, e: Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000 }; ok();
      },
      error_callback: function (e) { falha(new Error(e && e.type === 'popup_closed' ? 'Login cancelado.' : 'O navegador não abriu a janela do Google. Libere pop-ups e tente de novo.')); }
    }).requestAccessToken({ prompt: 'select_account' });
  });
}
function pedeLogin(msg) { var e = new Error(msg || ''); e.codigo = 'PAINEL'; return e; }
/* Voltar para esta página pelo navegador não pode reabrir o painel já fechado. */
window.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });

/* Vindo de dentro do Prumo, com o PIN digitado, tenta a conta que já está aberta nele.
   O acesso do Google vale 1 hora. Vencido, o serviço de chave do Prumo renova sem pedir login. */
async function acessoGoogle() {
  if (acessoPainel) {
    if (acessoPainel.e > Date.now()) return acessoPainel.t;
    acessoPainel = null; throw pedeLogin('O acesso venceu. Entre de novo.');
  }
  if (!veioDoApp) throw pedeLogin();
  var CFG = window.PRUMO_LOJA, t = null, k = '';
  try { t = JSON.parse(localStorage.getItem('prumoLojaToken')); k = localStorage.getItem('prumoLojaChave'); } catch (e) { console.info('Sem memória no navegador'); }
  if (t && t.t && t.e > Date.now()) return t.t;
  var j = {};
  if (k) try { j = await (await fetch(CFG.CHAVE_URL, { method: 'POST', body: JSON.stringify({ acao: 'renovar', refresh: k }) })).json(); } catch (e) { throw new Error('Sem conexão com o Google. Confira a internet e tente de novo.'); }
  if (!j.access_token) throw pedeLogin();
  localStorage.setItem('prumoLojaToken', JSON.stringify({ t: j.access_token, e: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 120000 }));
  return j.access_token;
}
function servidor(acao, token, dados) {
  return fetch(window.PRUMO_LOJA.CENTRAL_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: acao, token: token, dados: dados || {} }) })
    .then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
    .catch(function () { throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.'); })
    .then(function (r) {
      if (r.ok) return r.dados;
      var e = new Error(r.erro); e.codigo = r.codigo; throw e;
    });
}
/* O navegador pode bloquear a memória do site; o app funciona, só pede login de novo. */
var Memoria = {
  ler: function (k) { try { return sessionStorage.getItem('gaveta_' + k) || localStorage.getItem('gaveta_' + k) || ''; } catch (e) { return ''; } },
  gravar: function (k, v, soAgora) {
    try {
      localStorage.removeItem('gaveta_' + k); sessionStorage.removeItem('gaveta_' + k);
      if (v) (soAgora ? sessionStorage : localStorage).setItem('gaveta_' + k, v);
    } catch (e) { console.info('Sem memória no navegador'); }
  }
};
function linkZap(fone, msg) { return 'https://wa.me/' + encodeURIComponent(fone) + (msg ? '?text=' + encodeURIComponent(msg) : ''); }
function linkApp() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }

/* ---------- folhas (janelas) ---------- */
function abrir(html, op) {
  op = op || {};
  var f = document.createElement('div');
  f.className = 'folha' + (op.cheia ? ' cheia' : '');
  f.innerHTML = '<div role="dialog" aria-modal="true" tabindex="-1">' + html + '</div>';
  var item = { el: f, antes: document.activeElement, tentar: op.tentar, fechou: op.fechou };
  f.addEventListener('click', function (e) { if (e.target === f) tentarFechar(); });
  document.body.appendChild(f);
  document.body.style.overflow = 'hidden';
  pilha.push(item);
  f.firstChild.focus({ preventScroll: true });
  history.pushState({ folha: pilha.length }, '');
  return f;
}
function fechar(el) {
  var i = pilha.findIndex(function (p) { return p.el === el; });
  if (i < 0) return;
  var p = pilha.splice(i, 1)[0];
  p.el.remove();
  if (p.fechou) p.fechou();
  if (!pilha.length) document.body.style.overflow = '';
  if (p.antes && p.antes.isConnected) p.antes.focus({ preventScroll: true });
}
function topo() { return pilha.length ? pilha[pilha.length - 1] : null; }
function tentarFechar() { var t = topo(); if (!t || $('.tampa')) return; if (t.tentar) t.tentar(); else fechar(t.el); }
function fecharTudo() { while (pilha.length) fechar(topo().el); }
function cab(t, voltar) { return '<div class="cab"><button class="ic" data-a="fechar" aria-label="' + (voltar ? 'Voltar' : 'Fechar') + '">' + ic(voltar ? 'voltar' : 'fechar') + '</button><h2>' + esc(t) + '</h2></div>'; }
function confirmar(titulo, texto, botao, perigo) {
  return new Promise(function (ok) {
    var r = false;
    var f = abrir('<div class="pilha"><h2>' + esc(titulo) + '</h2><p>' + esc(texto) + '</p><button class="bt t ' + (perigo ? 'px' : 'p') + '" data-sim>' + esc(botao) + '</button><button class="bt t" data-a="fechar">Cancelar</button></div>', { fechou: function () { ok(r); } });
    $('[data-sim]', f).onclick = function () { r = true; fechar(f); };
  });
}
window.addEventListener('popstate', function () { tentarFechar(); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') tentarFechar(); });

/* Envio de formulário: trava o botão, mostra o erro no lugar certo. */
function aoEnviar(form, texto, f) {
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var b = $('[type=submit]', form), er = $('.erro', form), antes = b.innerHTML;
    if (b.disabled) return;
    er.textContent = ''; b.disabled = true; b.textContent = texto;
    try { await f(form.elements); }
    catch (x) { er.textContent = x.message; er.scrollIntoView({ block: 'nearest' }); }
    b.disabled = false; b.innerHTML = antes;
  });
}
function campo(rot, attrs, dica) { return '<label class="campo"><span>' + rot + '</span><input ' + attrs + '>' + (dica ? '<small>' + dica + '</small>' : '') + '</label>'; }

function item(a, id, esq, t, sub, dir) { return '<button class="item" data-a="' + a + '" data-id="' + esc(id) + '">' + esq + '<span class="txt">' + esc(t) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (dir || ic('seta')) + '</button>'; }
