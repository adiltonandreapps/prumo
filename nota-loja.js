/*
 * nota-loja.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Lançar pela nota fiscal: lê o QR Code da nota (NFC-e) com a câmera ou por uma foto
 * e abre o "Novo lançamento" já preenchido.
 *
 *  - Do QR Code sai a chave da nota: CNPJ da loja, mês e número. Em algumas notas
 *    (emitidas sem internet, ou no modelo antigo) vem também o valor e o dia.
 *  - O nome da loja vem de uma consulta pública ao CNPJ (BrasilAPI). Só o CNPJ da loja
 *    é enviado; nada das suas finanças sai do aparelho. O nome fica guardado para a
 *    próxima vez, e sem internet o lançamento sai com o CNPJ.
 *  - A categoria vem da última compra na mesma loja ou, se for a primeira, do ramo da loja.
 *  - A chave fica na observação do lançamento: se a mesma nota for lida de novo, o app avisa.
 */
(function (G) {
  'use strict';
  const P = G.Prumo;
  if (!P || !G.UI) return;

  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const so = s => String(s || '').replace(/\D/g, '');
  const esc = s => UI.esc(s);

  // =====================================================================
  //  1. Entender o QR Code
  // =====================================================================
  /** Devolve { chave, cnpj, modelo, numero, valor, data } ou null se não for nota fiscal. */
  function lerConteudo(txt, hoje) {
    txt = String(txt || '').trim();
    let chave = '', valor = 0, dia = 0, dataV1 = '';
    let params = null;
    try { params = new URL(txt).searchParams; } catch (e) { params = null; }
    const p = params && params.get('p');
    if (p) {
      const f = p.split('|');
      chave = so(f[0]);
      // Nota emitida sem internet (contingência): chave|versão|ambiente|dia|valor|...
      if (f.length >= 8 && /^\d{1,2}$/.test(f[3]) && /^\d+(\.\d{1,2})?$/.test(f[4])) { dia = Number(f[3]); valor = Number(f[4]); }
    } else if (params && params.get('chNFe')) {
      // Modelo antigo (versão 1): a própria URL traz o valor e a data (em hexadecimal).
      chave = so(params.get('chNFe'));
      valor = Number(params.get('vNF')) || 0;
      const h = params.get('dhEmi') || '';
      try { if (/^[0-9a-f]+$/i.test(h)) dataV1 = h.match(/../g).map(x => String.fromCharCode(parseInt(x, 16))).join('').slice(0, 10); } catch (e) { }
    } else {
      const m = txt.match(/\d{44}/); if (m) chave = m[0];
    }
    if (!/^\d{44}$/.test(chave)) return null;
    const aa = chave.slice(2, 4), mm = chave.slice(4, 6), cnpj = chave.slice(6, 20), modelo = chave.slice(20, 22);
    if (Number(mm) < 1 || Number(mm) > 12) return null;
    const mes = '20' + aa + '-' + mm;
    let data = '', confirmarDia = false;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataV1)) data = dataV1;
    else if (dia) data = mes + '-' + String(dia).padStart(2, '0');
    else if (mes === hoje.slice(0, 7)) data = hoje;            // nota deste mês: normalmente é de hoje
    else { data = mes + '-01'; confirmarDia = true; }           // nota antiga: o QR só diz o mês
    if (data > hoje) data = hoje;
    return { chave, cnpj, modelo, numero: String(Number(chave.slice(25, 34))), valor: Math.round(valor * 100) / 100, data, confirmarDia, url: /^https?:/i.test(txt) ? txt : '' };
  }

  // =====================================================================
  //  2. Nome da loja e categoria
  // =====================================================================
  const titulo = s => String(s || '').toLowerCase().replace(/(^|[\s/.-])(\S)/g, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(Ltda|Me|Epp|Eireli|S\/?a)\b\.?/gi, '').replace(/\s{2,}/g, ' ').trim();
  async function buscar(url, ms) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 7000);
    try { const r = await fetch(url, { signal: ctl.signal }); return r.ok ? r.json() : null; }
    catch (e) { return null; } finally { clearTimeout(t); }
  }
  async function loja(cnpj) {
    const guardada = P.store.get('loja_' + cnpj);
    if (guardada) { try { return JSON.parse(guardada); } catch (e) { } }
    if (/^0{3}/.test(cnpj)) return null;                          // produtor pessoa física
    let j = await buscar('https://brasilapi.com.br/api/cnpj/v1/' + cnpj), l = null;
    if (j && (j.razao_social || j.nome_fantasia)) l = { nome: titulo(j.nome_fantasia || j.razao_social), ramo: j.cnae_fiscal_descricao || '' };
    if (!l) {
      j = await buscar('https://publica.cnpj.ws/cnpj/' + cnpj);
      const e = j && j.estabelecimento;
      if (j && (j.razao_social || (e && e.nome_fantasia))) l = { nome: titulo((e && e.nome_fantasia) || j.razao_social), ramo: (e && e.atividade_principal && e.atividade_principal.descricao) || '' };
    }
    if (l && l.nome) { l.nome = l.nome.slice(0, 60); P.store.set('loja_' + cnpj, JSON.stringify(l)); }
    return l;
  }
  const RAMOS = [
    [/supermercad|hipermercad|mercearia|minimercad|acougue|hortifrut|padaria|panificad|atacad|distribuidora de alimentos|laticin/, ['mercado', 'supermercado', 'alimenta']],
    [/farmac|drogaria|medicament|perfumaria|otica|laborator|odontolog|clinica|hospital/, ['saude', 'farmacia']],
    [/combustive|posto|derivados do petroleo|lubrificant|estacionamento|pecas e acessorios para veiculo|manutencao e reparacao de veiculo/, ['transporte', 'combustivel', 'carro']],
    [/restaurante|lanchonete|bar|sorvet|pizzar|alimentacao|bebidas|delivery|cafe/, ['restaurante', 'alimenta', 'lanche']],
    [/material de construcao|ferragen|eletrodomestic|moveis|madeira|tintas|vidracaria/, ['moradia', 'casa']],
    [/vestuario|calcado|roupa|confeccao|tecido|acessorios do vestuario|bijuter|magazine|departamento|eletronic|informatica|telefon/, ['compras', 'vestuario']],
    [/pet|veterinar|animais/, ['pet']],
    [/livraria|papelaria|ensino|escola|curso/, ['educa']],
    [/cinema|diversao|recreacao|esportiv|brinquedo/, ['lazer']],
    [/cabeleir|estetica|beleza|cosmetic/, ['cuidados', 'beleza']]
  ];
  function categoriaPara(nota, l) {
    const cats = P.cats('despesa');
    // a) última compra na mesma loja
    const todos = Lancamentos.repo().todos().filter(x => x.tipo === 'despesa')
      .sort((a, b) => String(b.criadoEm || b.data) < String(a.criadoEm || a.data) ? -1 : 1);
    const mesma = todos.find(x => String(x.obs || '').indexOf('CNPJ ' + nota.cnpj) >= 0) ||
      (l && todos.find(x => norm(x.descricao) === norm(l.nome)));
    if (mesma && cats.some(c => c.id === mesma.categoriaId)) return mesma.categoriaId;
    // b) ramo da loja
    const texto = norm(((l && l.ramo) || '') + ' ' + ((l && l.nome) || ''));
    for (const [re, nomes] of RAMOS) {
      if (!re.test(texto)) continue;
      const c = cats.find(c => nomes.some(n => norm(c.nome).indexOf(n) === 0)) || cats.find(c => nomes.some(n => norm(c.nome).indexOf(n) >= 0));
      if (c) return c.id;
    }
    return null;
  }
  function jaLancada(chave) {
    return Lancamentos.repo().todos().find(x => String(x.obs || '').indexOf(chave) >= 0) || null;
  }
  const cnpjBonito = c => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

  /** Do texto do QR Code ao formulário preenchido. */
  async function lancar(texto) {
    const nota = lerConteudo(texto, P.hoje());
    if (!nota) return UI.toast('Esse QR Code não é de nota fiscal. Procure o QR Code no fim do cupom.', 'erro');
    const ja = jaLancada(nota.chave);
    if (ja && !(await UI.confirmar({ titulo: 'Nota já lançada', texto: 'Esta nota já virou o lançamento "' + esc(ja.descricao) + '" de ' + UI.data(ja.data, 'curta') + '. Lançar de novo?', ok: 'Lançar de novo' }))) return;
    UI.toast('Buscando o nome da loja...');
    const l = await loja(nota.cnpj);
    const descricao = l ? l.nome : 'Compra CNPJ ' + cnpjBonito(nota.cnpj);
    P.novoLancamento({ tipo: 'despesa', valor: nota.valor || 0, descricao, data: nota.data, categoriaId: categoriaPara(nota, l) || undefined, status: 'pago' });
    setTimeout(() => {
      const box = document.getElementById('sheetConteudo');
      if (!box) return;
      const obs = box.querySelector('#fObs');
      if (obs) {
        obs.value = ('Nota ' + nota.numero + ' · CNPJ ' + nota.cnpj + ' · chave ' + nota.chave).slice(0, 200);
        const det = obs.closest('details'); if (det) det.open = true;
      }
      const aviso = document.createElement('div');
      aviso.className = 'nota-aviso';
      aviso.innerHTML = '<i class="bi bi-qr-code-scan"></i><span>' + (nota.valor ? 'Lido da nota: loja, valor e data. Confira e toque em Adicionar.' :
        'Lido da nota: loja e data. <b>Digite o valor total</b> da nota, confira e toque em Adicionar.') + (nota.confirmarDia ? ' <b>Confira o dia</b>: a nota só diz o mês.' : '') + '</span>';
      const vb = box.querySelector('.valor-box');
      if (vb) vb.parentNode.insertBefore(aviso, vb);
      const v = box.querySelector('#fValor');
      if (v && !nota.valor) {
        // a janela pega o foco quando termina de abrir: o cursor vai para o valor depois disso
        const foco = () => { if (document.body.contains(v)) { v.focus(); v.select && v.select(); } };
        const m = document.getElementById('sheet');
        if (m) m.addEventListener('shown.bs.modal', foco, { once: true });
        setTimeout(foco, 450);
      }
    }, 350);
  }

  // =====================================================================
  //  3. Câmera e foto
  // =====================================================================
  function carregarJsQR() {
    if (G.jsQR) return Promise.resolve(G.jsQR);
    return new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = 'vendor/jsQR.min.js';
      s.onload = () => (G.jsQR ? ok(G.jsQR) : falha(new Error('Leitor indisponível.')));
      s.onerror = () => falha(new Error('Não consegui abrir o leitor de QR Code. Tente de novo.'));
      document.head.appendChild(s);
    });
  }
  /** Procura o QR Code numa imagem, em alguns tamanhos (foto grande do celular ou cupom pequeno). */
  function decodificar(fonte, w, h, jsQR) {
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    for (const lado of [1000, 1600, 700, 2200]) {
      const k = Math.min(1, lado / Math.max(w, h));
      cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      cx.drawImage(fonte, 0, 0, cv.width, cv.height);
      const r = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'attemptBoth' });
      if (r && r.data) return r.data;
    }
    return null;
  }
  async function lerFoto(arquivo) {
    const jsQR = await carregarJsQR();
    const url = URL.createObjectURL(arquivo);
    try {
      const img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Não consegui abrir a foto.')); i.src = url; });
      return decodificar(img, img.naturalWidth, img.naturalHeight, jsQR);
    } finally { URL.revokeObjectURL(url); }
  }

  let fluxo = null, rodando = false;
  function pararCamera() {
    rodando = false;
    if (fluxo) { fluxo.getTracks().forEach(t => t.stop()); fluxo = null; }
  }
  function abrirLeitor() {
    UI.folha({
      titulo: 'Lançar pela nota fiscal',
      corpo: '<div class="nota-cam"><video id="notaVideo" playsinline muted></video><div class="nota-mira"></div>' +
        '<p id="notaMsg">Aponte a câmera para o <b>QR Code</b> no fim do cupom.</p></div>' +
        '<label class="btn btn-suave w-100 mt-3" for="notaFoto"><i class="bi bi-image"></i> Usar uma foto da nota</label>' +
        '<input type="file" id="notaFoto" accept="image/*" hidden>' +
        '<p class="nota-dica">Dica: com boa luz, deixe o QR Code ocupando boa parte do quadrado. Cupom apagado ou amassado pode não ler: aí é só lançar do jeito de sempre.</p>',
      rodape: '<button class="btn btn-suave w-100" data-bs-dismiss="modal">Cancelar</button>',
      fechar: pararCamera,
      aoAbrir: box => {
        const msg = box.querySelector('#notaMsg');
        box.querySelector('#notaFoto').onchange = async e => {
          const a = e.target.files && e.target.files[0]; if (!a) return;
          msg.textContent = 'Lendo a foto...';
          try {
            const txt = await lerFoto(a);
            if (!txt) { msg.innerHTML = 'Não achei o QR Code nessa foto. Tire outra mais de perto, com boa luz.'; return; }
            pararCamera(); UI.fecharFolha(); setTimeout(() => lancar(txt), 350);
          } catch (er) { msg.textContent = er.message; }
          e.target.value = '';
        };
        ligarCamera(box, msg);
      }
    });
  }
  async function ligarCamera(box, msg) {
    const video = box.querySelector('#notaVideo');
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      box.querySelector('.nota-cam').classList.add('sem');
      msg.innerHTML = 'A câmera não abre aqui. Toque em <b>Usar uma foto da nota</b>.';
      return;
    }
    try {
      const jsQR = await carregarJsQR();
      const detector = ('BarcodeDetector' in G) ? await (async () => { try { const f = await G.BarcodeDetector.getSupportedFormats(); return f.indexOf('qr_code') >= 0 ? new G.BarcodeDetector({ formats: ['qr_code'] }) : null; } catch (e) { return null; } })() : null;
      fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (!document.body.contains(video)) return pararCamera();
      video.srcObject = fluxo; await video.play();
      rodando = true;
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      const passo = async () => {
        if (!rodando || !document.body.contains(video)) return pararCamera();
        let txt = null;
        if (video.videoWidth) {
          try {
            if (detector) { const r = await detector.detect(video); txt = r && r[0] && r[0].rawValue; }
            if (!txt) {
              const k = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
              cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k);
              cx.drawImage(video, 0, 0, cv.width, cv.height);
              const r = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
              txt = r && r.data;
            }
          } catch (e) { }
        }
        if (txt && lerConteudo(txt, P.hoje())) {
          if (navigator.vibrate) navigator.vibrate(80);
          pararCamera(); UI.fecharFolha(); setTimeout(() => lancar(txt), 350);
          return;
        }
        if (txt) msg.innerHTML = 'Esse QR Code não é de nota fiscal. Procure o do cupom.';
        setTimeout(passo, 180);
      };
      passo();
    } catch (e) {
      pararCamera();
      box.querySelector('.nota-cam').classList.add('sem');
      msg.innerHTML = e && e.name === 'NotAllowedError' ? 'O acesso à câmera foi negado. Libere a câmera para o Prumo nas configurações do navegador, ou toque em <b>Usar uma foto da nota</b>.'
        : 'Não consegui abrir a câmera. Toque em <b>Usar uma foto da nota</b>.';
    }
  }

  // =====================================================================
  //  4. Botão no "Novo lançamento"
  // =====================================================================
  function colocarBotao(box) {
    const tipo = box.querySelector('#fTipo');
    if (!tipo || box.querySelector('#notaLer')) return;                 // só no lançamento novo
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'notaLer'; b.className = 'nota-botao';
    b.innerHTML = '<i class="bi bi-qr-code-scan"></i> Ler nota fiscal';
    b.onclick = () => { UI.fecharFolha(); setTimeout(abrirLeitor, 350); };
    tipo.parentNode.insertBefore(b, tipo.nextSibling);
    const mostrar = () => { const d = tipo.querySelector('[data-v="despesa"]'); b.hidden = !(d && d.classList.contains('on')); };
    new MutationObserver(mostrar).observe(tipo, { subtree: true, attributes: true, attributeFilter: ['class'] });
    mostrar();
  }
  const alvo = document.getElementById('sheetConteudo');
  if (alvo) new MutationObserver(() => { try { colocarBotao(alvo); } catch (e) { console.error('[Prumo]', e); } })
    .observe(alvo, { childList: true, subtree: true });

  P.nota = { abrir: abrirLeitor, lerConteudo, lancar };

  const css = document.createElement('style');
  css.textContent = `
  .nota-botao { display:flex; align-items:center; justify-content:center; gap:7px; width:100%; margin:6px 0 2px; padding:8px 10px; border-radius:12px;
    border:1px dashed var(--line-2); background:var(--surface-2); color:var(--text); font-weight:600; font-size:13.5px; }
  .nota-botao i { font-size:16px; }
  .nota-cam { position:relative; border-radius:18px; overflow:hidden; background:#0b100e; aspect-ratio:3/4; max-height:56vh; margin:0 auto; }
  .nota-cam video { width:100%; height:100%; object-fit:cover; display:block; }
  .nota-cam.sem { aspect-ratio:auto; min-height:120px; display:grid; place-items:center; }
  .nota-cam.sem video, .nota-cam.sem .nota-mira { display:none; }
  .nota-mira { position:absolute; inset:16% 14%; border:3px solid var(--lima); border-radius:18px; box-shadow:0 0 0 999px rgba(0,0,0,.35); }
  .nota-cam p { position:absolute; left:0; right:0; bottom:0; margin:0; padding:10px 14px; color:#fff; font-size:13.5px; text-align:center; background:linear-gradient(transparent, rgba(0,0,0,.7)); }
  .nota-cam.sem p { position:static; background:none; }
  .nota-dica { font-size:12.5px; color:var(--muted); margin:10px 0 0; }
  .nota-aviso { display:flex; gap:8px; align-items:flex-start; padding:8px 11px; border-radius:12px; background:var(--lima-soft); font-size:13px; margin:6px 0 4px; }
  .nota-aviso i { font-size:16px; }
  `;
  document.head.appendChild(css);
})(window);
