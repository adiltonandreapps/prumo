/* Prumo, painel do desenvolvedor. Desenvolvido por Adilton Andre. (c) 2026 Todos os direitos reservados. */
var Painel = (function () {
'use strict';
var D = null, aba = 'clientes', filtro = '', texto = '', app = $('#app');

var sair = null;
function chamar(acao, dados) {
  return acessoGoogle().then(function (t) { return servidor(acao, t, dados); }).catch(function (e) { if (/^(PAINEL|SESSAO)$/.test(e.codigo) && sair) { fecharTudo(); tampa(); sair(e.message); } throw e; });
}
function falhou(e) { if (!/^(PAINEL|SESSAO)$/.test(e.codigo)) avisar(e.message, true); }
function cli(id) { return D.clientes.find(function (c) { return c.id === id; }); }
function quer(c) { return c.status !== 'pendente' && /^(Interesse:|Quer assinar)/.test(c.obs); }
function plano(id) { return (D.planos.find(function (p) { return p.id === id; }) || { nome: '' }).nome; }
function dias(c) { return Math.round((Date.parse(c.validade + 'T12:00:00Z') - Date.parse(D.hoje + 'T12:00:00Z')) / 864e5); }
/* pedido, convite, suspenso, vencido, vencendo, ativo */
function fase(c) {
  if (c.status === 'pendente' || quer(c)) return 'pedido';
  if (c.status === 'convite') return 'convite';
  if (c.status === 'bloqueado') return 'suspenso';
  if (c.plano === 'teste' && dias(c) >= 0) return 'teste';
  if (!c.validade || dias(c) > 7) return 'ativo';
  return dias(c) < 0 ? 'vencido' : 'vencendo';
}
var FASES = { pedido: ['Pedidos', '#b8860b'], vencendo: ['Vencendo', '#c2410c'], vencido: ['Vencidos', '#be2456'], teste: ['Em teste', '#0e7490'], ativo: ['Ativos', '#0f7b5f'], convite: ['Convites', '#2456d6'], suspenso: ['Suspensos', '#5b6472'] };
var ORDEM = Object.keys(FASES);
function frase(c) {
  var f = fase(c), n = c.validade ? dias(c) : 0;
  return { pedido: quer(c) ? 'Quer assinar ou renovar' : 'Aguardando sua liberação', teste: n === 0 ? 'Teste termina hoje' : 'Teste: ' + (n === 1 ? 'falta 1 dia' : 'faltam ' + n + ' dias'), convite: 'Código ainda não usado', suspenso: 'Suspenso por você', vencido: 'Venceu em ' + dataBr(c.validade), vencendo: n === 0 ? 'Vence hoje' : 'Vence em ' + plural(n, 'dia', 'dias'), ativo: c.validade ? 'Até ' + dataBr(c.validade) : 'Sem vencimento' }[f];
}
function zap(c, msg) { return linkZap(c.whatsapp, msg); }
function mensagem(c) {
  var oi = 'Olá, ' + c.nome.split(' ')[0] + '! ', preco = c.valor ? ' (' + dinheiro(c.valor) + ')' : '';
  return {
    pedido: oi + (quer(c) ? 'Vi que você quer continuar com o Prumo. Vamos combinar o pagamento?' : 'Recebi seu pedido para usar o Prumo. Podemos combinar o plano?'),
    convite: oi + 'Seu Prumo está pronto.\n\n1. Abra: ' + linkApp() + '\n2. Toque em Entrar com Google.\n3. Escolha "Tenho um código de ativação" e digite: ' + c.codigo,
    suspenso: oi + 'Sua assinatura do Prumo está suspensa. Suas finanças continuam na sua planilha do Google. Vamos resolver?',
    vencido: oi + (c.plano === 'teste' ? 'Seu teste do Prumo terminou. Gostou? Vamos assinar' + preco + '?' : 'Sua assinatura do Prumo venceu em ' + dataBr(c.validade) + '. Você continua vendo tudo; para fazer novos lançamentos, é só renovar' + preco + '.'),
    vencendo: oi + 'Sua assinatura do Prumo vence em ' + dataBr(c.validade) + '. Quer renovar' + preco + '?',
    teste: oi + 'Está gostando do teste do Prumo? Se precisar de ajuda, me chame.', ativo: oi + 'Tudo certo com o seu Prumo?'
  }[fase(c)];
}

function desenhar() {
  var pedidos = D.clientes.filter(function (c) { return fase(c) === 'pedido'; }).length, ativos = D.clientes.filter(function (c) { return ['ativo', 'vencendo'].indexOf(fase(c)) >= 0; }).length;
  app.innerHTML = '<header class="topo"><div class="larg"><div class="etiqueta"><h1>' + 'Painel' + '</h1><span>' + plural(ativos, 'cliente ativo', 'clientes ativos') + '</span></div>' +
    (aba === 'clientes' ? '<label class="busca">' + ic('busca') + '<input id="busca" type="search" placeholder="Buscar cliente…" aria-label="Buscar cliente" value="' + esc(texto) + '"></label>' : '') + '</div></header><main class="larg" id="corpo"></main><nav class="nav">' +
    [['clientes', 'familia', 'Clientes'], ['receita', 'dinheiro', 'Pagamentos'], ['+'], ['ajustes', 'ajustes', 'Ajustes'], ['voltar', 'pasta', 'Meu app']].map(function (a) {
      return a[0] === '+' ? '<button class="mais" data-a="convite"><span>' + ic('mais') + '</span>Novo cliente</button>' :
        '<button data-a="aba" data-id="' + a[0] + '"' + (aba === a[0] ? ' aria-current="page"' : '') + '>' + ic(a[1]) + a[2] + (a[0] === 'clientes' && pedidos ? '<em>' + pedidos + '</em>' : '') + '</button>';
    }).join('') + '</nav>';
  var b = $('#busca');
  if (b) b.oninput = function () { texto = b.value; corpo(); };
  corpo();
}
function corpo() {
  $('#corpo').innerHTML = { clientes: htmlClientes, receita: htmlReceita, ajustes: htmlAjustes }[aba]();
  if (aba === 'ajustes') aoEnviar($('#corpo form'), 'Salvando…', async function (c) {
    D.ajustes = await chamar('salvarAjustes', { whatsapp: c.whatsapp.value, teste: c.teste.checked, link: linkApp() });
    avisar('Ajustes salvos.');
  });
}
function htmlClientes() {
  if (!D.clientes.length) return '<div class="vazio"><h2>Nenhum cliente ainda</h2><p>Crie um cliente para gerar o código de ativação. Quem entrar pelo link e escolher testar ou assinar também aparece aqui.</p><button class="bt p" data-a="convite">' + ic('mais') + 'Novo cliente</button></div>';
  var t = texto.toLowerCase(), l = D.clientes.filter(function (c) { return (!filtro || fase(c) === filtro) && (c.nome + ' ' + c.whatsapp + ' ' + c.email).toLowerCase().indexOf(t) >= 0; })
    .sort(function (a, b) { return ORDEM.indexOf(fase(a)) - ORDEM.indexOf(fase(b)) || (a.validade || '9').localeCompare(b.validade || '9') || a.nome.localeCompare(b.nome, 'pt-BR'); });
  return '<div class="fila"><button class="chip" data-a="filtro" data-id="" aria-pressed="' + !filtro + '">Todos ' + D.clientes.length + '</button>' + ORDEM.map(function (f) {
    var n = D.clientes.filter(function (c) { return fase(c) === f; }).length;
    return n ? '<button class="chip" data-a="filtro" data-id="' + f + '" aria-pressed="' + (filtro === f) + '" style="--c:' + FASES[f][1] + '"><i></i>' + FASES[f][0] + ' ' + n + '</button>' : '';
  }).join('') + '</div><div style="height:14px"></div>' + (l.length ? '<section class="bloco">' + l.map(function (c) {
    return item('cliente', c.id, '<span class="bola" style="--c:' + FASES[fase(c)][1] + '">' + esc(c.nome.charAt(0).toUpperCase()) + '</span>', c.nome, frase(c) + (c.plano && plano(c.plano) !== frase(c) ? ' · ' + plano(c.plano) : ''));
  }).join('') + '</section>' : '<div class="vazio"><h2>Nada encontrado</h2></div>');
}
function htmlReceita() {
  var mes = D.hoje.slice(0, 7), ano = D.hoje.slice(0, 4), sm = 0, sa = 0;
  D.pagamentos.forEach(function (p) { if (p.data.slice(0, 7) === mes) sm += p.valor; if (p.data.slice(0, 4) === ano) sa += p.valor; });
  return '<dl style="margin-bottom:18px"><div><dt>Recebido neste mês</dt><dd><b>' + dinheiro(sm) + '</b></dd></div><div><dt>Recebido em ' + ano + '</dt><dd><b>' + dinheiro(sa) + '</b></dd></div></dl>' +
    (D.pagamentos.length ? '<section class="bloco">' + D.pagamentos.slice(0, 200).map(function (p) { return '<div class="item"><span class="txt">' + esc(p.cliente) + '<small>' + dataBr(p.data) + ' · ' + esc(p.plano) + (p.validade ? ' · até ' + dataBr(p.validade) : '') + '</small></span><b>' + dinheiro(p.valor) + '</b></div>'; }).join('') + '</section>' :
      '<div class="vazio"><h2>Nenhum pagamento</h2><p>Abra um cliente e toque em Registrar pagamento. A validade é renovada na hora.</p></div>');
}
function htmlAjustes() {
  var a = D.ajustes;
  return '<form>' + campo('Seu WhatsApp de suporte', 'name="whatsapp" type="tel" inputmode="tel" value="' + esc(a.whatsapp) + '"', 'Aparece no app do cliente, no botão Falar com o desenvolvedor.') +
    '<label class="marcar"><input type="checkbox" name="teste"' + (a.teste ? ' checked' : '') + '> Oferecer teste grátis de 15 dias</label>' +
    '<p class="erro" role="alert"></p><button class="bt p t" type="submit">Salvar ajustes</button></form><p style="margin-top:14px"><button class="bt t" data-a="atualizar">Atualizar a lista de clientes</button></p>';
}

/* Prazo: meses à escolha, uma data, teste ou sem vencimento. */
function escolhaPrazo(meses) {
  return '<label class="campo"><span>Prazo</span><select name="prazo">' + Array.from({ length: 24 }, function (_, i) { return i + 1; }).filter(function (n) { return n <= 12 || n % 6 === 0; }).map(function (n) { return '<option value="' + n + '"' + (n === meses ? ' selected' : '') + '>' + plural(n, 'mês', 'meses') + '</option>'; }).join('') +
    '<option value="data">Até uma data…</option><option value="teste"' + (meses === 'teste' ? ' selected' : '') + '>Teste de 15 dias</option><option value="vitalicio">Sem vencimento</option></select></label><div data-ate hidden>' + campo('Até quando', 'name="ate" type="date" min="' + D.hoje + '"') + '</div>';
}
function ligarPrazo(f) { var s = $('[name=prazo]', f); if (s) s.onchange = function () { $('[data-ate]', f).hidden = s.value !== 'data'; }; }
function lerPrazo(c) { var v = c.prazo.value; return Number(v) ? { plano: 'meses', meses: Number(v) } : { plano: v, ate: c.ate.value }; }
function mesesPedidos(c) { var m = String(c.obs).match(/^Interesse: (\d+)/); return m ? Number(m[1]) : 1; }
function troca(n) { var i = D.clientes.findIndex(function (c) { return c.id === n.id; }); if (i < 0) D.clientes.push(n); else D.clientes[i] = n; }
function ficha(c) {
  return campo('Nome', 'name="nome" maxlength="60" required value="' + esc(c.nome) + '"') + campo('WhatsApp com DDD', 'name="whatsapp" type="tel" inputmode="tel" value="' + esc(c.whatsapp) + '"') +
    (c.novo ? escolhaPrazo(12) : '') + campo('Preço combinado (R$)', 'name="valor" inputmode="decimal" value="' + (c.valor === null ? '' : c.valor.toFixed(2).replace('.', ',')) + '"') +
    (c.status !== 'convite' && c.status !== 'pendente' ? campo('Válida até', 'name="validade" type="date" value="' + esc(c.validade) + '"', 'Em branco é sem vencimento.') : '') +
    '<label class="campo"><span>Anotações</span><textarea name="obs" maxlength="1000">' + esc(c.obs) + '</textarea></label><p class="erro" role="alert"></p>';
}
function lerFicha(c) { return Object.assign({ nome: c.nome.value, whatsapp: c.whatsapp.value, valor: lerValor(c.valor.value), validade: c.validade ? c.validade.value : undefined, obs: c.obs.value }, c.prazo ? lerPrazo(c) : {}); }

function telaConvite() {
  var f = abrir(cab('Novo cliente') + '<p class="sub" style="margin-bottom:14px">Gera um código. O prazo só começa quando a pessoa ativar.</p><form>' + ficha({ nome: '', whatsapp: '', email: '', status: 'convite', novo: true, valor: null, obs: '' }) + '<button class="bt p t" type="submit">Gerar código de ativação</button></form>');
  ligarPrazo(f);
  aoEnviar($('form', f), 'Gerando…', async function (c) {
    var n = await chamar('convidar', lerFicha(c));
    troca(n); fechar(f); aba = 'clientes'; desenhar(); telaCliente(n.id);
  });
}
function telaEditar(id) {
  var c = cli(id), f = abrir(cab('Editar cliente') + '<form>' + ficha(c) + '<button class="bt p t" type="submit">Salvar</button></form>');
  aoEnviar($('form', f), 'Salvando…', async function (e) { troca(await chamar('salvarCliente', Object.assign(lerFicha(e), { id: id }))); fecharTudo(); desenhar(); telaCliente(id); avisar('Cliente salvo.'); });
}
function l(t, v) { return v ? '<div><dt>' + t + '</dt><dd>' + v + '</dd></div>' : ''; }
function telaCliente(id) {
  var c = cli(id), f = fase(c), b = '';
  if (c.status === 'pendente') b = '<button class="bt p t" data-a="liberar" data-id="' + id + '">Liberar acesso</button>';
  else if (f === 'convite') b = '<button class="bt t" data-copiar>Copiar código</button>';
  else b = '<button class="bt p t" data-a="pagar" data-id="' + id + '">' + ic('dinheiro') + 'Registrar pagamento</button>';
  if (c.whatsapp) b += '<a class="bt t" target="_blank" rel="noopener" href="' + esc(zap(c, mensagem(c))) + '">Chamar no WhatsApp</a>';
  b += '<button class="bt t" data-a="editar" data-id="' + id + '">' + ic('lapis') + 'Editar</button>';
  if (c.status === 'ativo') b += '<button class="bt x t" data-a="suspender" data-id="' + id + '">Suspender</button>';
  if (c.status === 'bloqueado') b += '<button class="bt t" data-a="reativar" data-id="' + id + '">Reativar</button>';
  if (c.status === 'pendente' || c.status === 'convite') b += '<button class="bt x t" data-a="excluir" data-id="' + id + '">' + ic('lixo') + 'Excluir</button>';
  var j = abrir(cab(c.nome) + '<dl style="margin-bottom:16px">' + l('Situação', '<b>' + esc(frase(c)) + '</b>') + (f === 'convite' ? l('Código', '<b style="letter-spacing:.08em">' + esc(c.codigo) + '</b>') : '') + l('Plano', esc(plano(c.plano))) + l('Preço', c.valor !== null ? dinheiro(c.valor) : '') +
    l('WhatsApp', esc(c.whatsapp)) + l('E-mail', esc(c.email)) + l('Último contato', quando(c.ultimoContato)) + l('Cadastro', quando(c.criadoEm)) + l('Anotações', esc(c.obs)) + '</dl><div class="pilha">' + b + '</div>');
  var k = $('[data-copiar]', j);
  if (k) k.onclick = function () { navigator.clipboard.writeText(c.codigo).then(function () { avisar('Código copiado.'); }, function () { avisar('Não deu para copiar. O código é ' + c.codigo, true); }); };
}
function telaLiberar(id) {
  var f = abrir(cab('Liberar ' + cli(id).nome) + '<form>' + escolhaPrazo(mesesPedidos(cli(id))) + '<p class="erro" role="alert"></p><button class="bt p t" type="submit">Liberar agora</button></form>');
  ligarPrazo(f);
  aoEnviar($('form', f), 'Liberando…', async function (c) { troca(await chamar('liberar', Object.assign({ id: id }, lerPrazo(c)))); fecharTudo(); desenhar(); telaCliente(id); avisar('Liberado. O cliente recebe um e-mail e já pode entrar.'); });
}
function telaPagar(id) {
  var c = cli(id), pid = crypto.randomUUID();
  var f = abrir(cab('Registrar pagamento') + '<form>' + escolhaPrazo(mesesPedidos(c)) + '<div class="par">' + campo('Valor recebido (R$)', 'name="valor" inputmode="decimal" required value="' + (c.valor === null ? '' : c.valor.toFixed(2).replace('.', ',')) + '"') + campo('Data', 'name="data" type="date" required value="' + D.hoje + '"') + '</div><p class="sub">' +
    (c.validade && dias(c) >= 0 ? 'O prazo soma ao que falta, a partir de ' + dataBr(c.validade) + '.' : 'O prazo começa hoje.') + '</p><p class="erro" role="alert"></p><button class="bt p t" type="submit">Registrar e renovar</button></form>');
  ligarPrazo(f);
  aoEnviar($('form', f), 'Registrando…', async function (e) {
    var n = await chamar('renovar', Object.assign({ id: id, pagamentoId: pid, valor: lerValor(e.valor.value), data: e.data.value }, lerPrazo(e)));
    troca(n); D.pagamentos.unshift({ id: pid, clienteId: id, cliente: n.nome, data: e.data.value, valor: lerValor(e.valor.value), plano: plano(lerPrazo(e).plano), validade: n.validade });
    fecharTudo(); desenhar(); telaCliente(id); avisar('Pagamento registrado' + (n.validade ? '. Válida até ' + dataBr(n.validade) : '') + '.');
  });
}
async function acao(nome, id, tx, ok) {
  tampa(tx);
  try { var n = await chamar(nome, { id: id }); if (n) troca(n); else D.clientes = D.clientes.filter(function (c) { return c.id !== id; }); fecharTudo(); desenhar(); if (n) telaCliente(id); avisar(ok); } catch (e) { falhou(e); }
  tampa();
}
var TOQUES = {
  fechar: tentarFechar, convite: telaConvite, cliente: telaCliente, editar: telaEditar, liberar: telaLiberar, pagar: telaPagar,
  aba: function (id) { if (id === 'voltar') { var s = sair; sair = null; s(); return; } aba = id; desenhar(); scrollTo(0, 0); }, filtro: function (id) { filtro = id; corpo(); },
  suspender: async function (id) { if (await confirmar('Suspender ' + cli(id).nome + '?', 'O cliente continua vendo e baixando tudo, mas não faz lançamentos novos. Vale quando ele abrir o app.', 'Suspender', true)) acao('suspender', id, 'Suspendendo…', 'Cliente suspenso.'); },
  reativar: function (id) { acao('reativar', id, 'Reativando…', 'Cliente reativado.'); },
  excluir: async function (id) { if (await confirmar('Excluir ' + cli(id).nome + '?', 'O pedido ou convite sai do painel e não volta.', 'Excluir', true)) acao('excluir', id, 'Excluindo…', 'Cliente excluído.'); },
  atualizar: async function () { tampa('Atualizando…'); try { await carregar(); avisar('Lista atualizada.'); } catch (e) { falhou(e); } tampa(); }
};
document.addEventListener('click', function (e) { if (window.MODO !== 'painel') return; e.stopImmediatePropagation(); var b = e.target.closest('[data-a]'); if (b && TOQUES[b.dataset.a]) TOQUES[b.dataset.a](b.dataset.id); });
async function carregar() { D = await chamar('painel'); aba = 'clientes'; if (window.MODO === 'painel') desenhar(); }
return {
  abrir: function (voltar) {
    sair = voltar; tampa('Abrindo o painel…');
    carregar().then(function () { window.MODO = 'painel'; desenhar(); scrollTo(0, 0); }).catch(function (e) { if (!/^(PAINEL|SESSAO)$/.test(e.codigo)) voltar(e.message); }).then(function () { tampa(); });
  }
};
})();
/* Sem permissão ou sem login: pede a conta do desenvolvedor. motivo undefined = saiu pelo botão Meu app. */
function portaPainel(motivo) {
  if (motivo === undefined) { location.href = './'; return; }
  var deApp = veioDoApp && !acessoPainel && /^Só o desenvolvedor/.test(motivo);   // a conta do Prumo não é a do painel: só pede o login
  acessoPainel = null; veioDoApp = false; window.MODO = '';
  $('#app').innerHTML = '<div class="entrada"><div><div class="cartao"><h2>Área do desenvolvedor</h2><p>Entre com a conta Google do desenvolvedor. A conta aberta no Prumo continua a mesma.</p><p class="erro" role="alert">' + esc(deApp ? '' : motivo) + '</p>' +
    '<button class="bt p t" type="button" id="entrarPainel">Entrar com Google</button><a class="bt t" href="./">Voltar ao Prumo</a></div></div></div>';
  $('#entrarPainel').onclick = function () {
    $('.erro').textContent = '';
    entrarNoPainel().then(function () { Painel.abrir(portaPainel); }, function (e) { $('.erro').textContent = e.message; });
  };
}
Painel.abrir(portaPainel);
