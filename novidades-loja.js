/*
 * novidades-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * O que mudou em cada versão. A cada atualização, escreva aqui, em cima da lista, em palavras simples.
 * A versão do app é a primeira da lista. Cada pessoa vê uma vez, mesmo usando dois aparelhos:
 * a última versão vista fica na planilha dela. Para ler de novo: Ajustes > Novidades.
 */
(function (G) {
  'use strict';
  const LISTA = [
    { versao: '2.4', data: '2027-01-01', itens: [
      { t: 'Lançar pela nota fiscal', d: 'No Novo lançamento, toque em Ler nota fiscal e aponte a câmera para o QR Code do cupom. O Prumo preenche o nome da loja, a categoria e a data. Quando a nota traz o valor, ele também vem; se não, é só digitar. Também dá para usar uma foto da nota.' }
    ] },
    { versao: '2.3', data: '2027-01-01', itens: [
      { t: 'Abre sem internet', d: 'Caiu a internet? O Prumo abre com seus dados guardados no aparelho. Pode lançar normalmente: tudo vai para a planilha quando a internet voltar.' },
      { t: 'Aviso de contas vencendo', d: 'Ao abrir o app, aparece uma tela com as contas e faturas que vencem logo ou que já atrasaram, com o botão para pagar. Quantos dias antes avisar você escolhe em Ajustes (o padrão é 3).' },
      { t: 'Relatório do mês', d: 'Todo começo de mês, um resumo do mês que passou: quanto entrou e saiu, onde foi o dinheiro e dicas do que cuidar. Dá para baixar em PDF. Também em Ajustes.' }
    ] },
    { versao: '2.2', data: '2026-12-30', itens: [
      { t: 'Aviso de novidades', d: 'Quando o Prumo mudar, você vê aqui o que mudou, uma vez só. Para ler de novo, abra Ajustes e toque em Novidades.' }
    ] },
    { versao: '2.1', data: '2026-12-29', itens: [
      { t: 'Celular e computador juntos', d: 'Lance nos dois ao mesmo tempo. Um não apaga o que você fez no outro.' },
      { t: 'Internet caiu? Pode lançar', d: 'Com o app aberto, o lançamento fica guardado no aparelho e vai para a planilha quando a internet voltar.' },
      { t: 'Assinatura dentro do app', d: 'Em Ajustes você vê até quando vale e pede a renovação.' }
    ] }
  ];
  const numero = v => { const p = String(v || '0').split('.'); return Number(p[0]) * 1000 + Number(p[1] || 0); };
  const novas = vista => LISTA.filter(v => numero(v.versao) > numero(vista));
  if (typeof module !== 'undefined') { module.exports = { LISTA, novas }; return; }

  const P = G.Prumo, D = G.PrumoDados, Loja = G.Loja, CHAVE = 'prumo_novidades', ATUAL = LISTA[0].versao;
  P.info.versao = ATUAL;
  const dataBr = s => s.split('-').reverse().join('/');

  function marcar() {
    Loja.enfileirar(async () => {
      D.props[CHAVE] = ATUAL; D.propsSujas = true;
      await Loja.salvar();
    }).catch(e => console.info('Fica guardado no aparelho até a internet voltar:', e.message));
  }
  function mostrar(lista, aviso) {
    UI.folha({
      titulo: aviso ? 'O app foi atualizado' : 'Novidades',
      corpo: lista.map(v => '<section class="nov"><span class="eyebrow">Versão ' + UI.esc(v.versao) + ' · ' + dataBr(v.data) + '</span><ul>' +
        v.itens.map(i => '<li><b>' + UI.esc(i.t) + '</b><span>' + UI.esc(i.d) + '</span></li>').join('') + '</ul></section>').join(''),
      rodape: '<button class="btn btn-prumo w-100" data-bs-dismiss="modal">Entendi</button>',
      fechar: aviso ? marcar : null
    });
  }
  /* Só aparece com o app aberto e sem outra janela por cima. */
  function esperar(n) {
    if (n > 40 || !P.estado.token) return;
    if (P.estado.view !== 'inicio' || document.hidden || document.querySelector('.modal.show')) return void setTimeout(() => esperar(n + 1), 700);
    const l = novas(D.props[CHAVE]);
    if (l.length) mostrar(l, true);
  }
  P.on('entrou', () => {
    if (!novas(D.props[CHAVE]).length) return;
    /* Quem acabou de criar o Prumo não precisa saber o que mudou antes de ele chegar. */
    if (!D.props[CHAVE] && (D.abas.Lancamentos || []).length < 2) return marcar();
    setTimeout(() => esperar(0), 900);
  });

  const v = P.views.ajustes;
  if (v) {
    const antes = v.render;
    v.render = async function (el) {
      await antes.call(this, el);
      const sobre = el.querySelector('[data-nav="sobre"]'), linha = sobre && sobre.closest('.ajuste');
      if (!linha || el.querySelector('#novVer')) return;
      linha.insertAdjacentHTML('beforebegin', '<div class="ajuste"><div><b>Novidades</b><small>O que mudou em cada versão</small></div><button class="btn btn-suave" id="novVer"><i class="bi bi-stars"></i> Ver</button></div>');
      el.querySelector('#novVer').onclick = () => mostrar(LISTA, false);
    };
  }
})(typeof window === 'undefined' ? {} : window);
