/*
 * gas-sheets.js · Prumo (versão loja)
 * © 2026 Adilton Andre · Todos os direitos reservados.
 *
 * Faz o MESMO código do servidor do Prumo (arquivos .gs) rodar no navegador.
 * Os serviços do Apps Script são recriados aqui sobre uma cópia em memória
 * da planilha do usuário. A cópia é carregada e salva pela API do Google
 * Planilhas (arquivo app-loja.js).
 */
(function (G) {
  'use strict';

  // ---------------- Estado: abas (matrizes) + propriedades ----------------
  const Dados = G.PrumoDados = {
    abas: {},          // nome -> [[...linha], ...]
    ordem: [],
    props: {},         // chave -> texto (vai para a aba _Config)
    sujas: {},         // abas alteradas desde o último envio
    propsSujas: false,
    url: '',
    email: '',
    marcar(nome) { this.sujas[nome] = true; },
    temMudancas() { return this.propsSujas || Object.keys(this.sujas).length > 0; },
    limparMarcas() { this.sujas = {}; this.propsSujas = false; }
  };

  function encadeavel(base) {
    return new Proxy(base, { get: (t, k) => (k in t ? t[k] : function () { return encadeavel(base); }) });
  }

  function Faixa(aba, r, c, nr, nc) {
    const self = {
      getValues() {
        const d = aba._d(), out = [];
        for (let i = 0; i < nr; i++) {
          const row = [];
          for (let j = 0; j < nc; j++) {
            let v = (d[r - 1 + i] || [])[c - 1 + j];
            if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1);
            row.push(v === undefined || v === null ? '' : v);
          }
          out.push(row);
        }
        return out;
      },
      setValues(vals) {
        const d = aba._d();
        for (let i = 0; i < nr; i++) {
          d[r - 1 + i] = d[r - 1 + i] || [];
          for (let j = 0; j < nc; j++) {
            let v = vals[i][j];
            if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1);   // na API "RAW" o texto já fica como texto
            d[r - 1 + i][c - 1 + j] = v;
          }
        }
        Dados.marcar(aba.getName());
        return encadeavel(self);
      }
    };
    return encadeavel(self);
  }

  function Aba(nome) {
    const a = {
      _d: () => Dados.abas[nome],
      getName: () => nome,
      getLastRow() {
        const d = a._d(); let n = 0;
        d.forEach((row, i) => { if (row && row.some(v => v !== '' && v !== undefined && v !== null)) n = i + 1; });
        return n;
      },
      getLastColumn: () => a._d().reduce((m, row) => Math.max(m, (row || []).length), 0),
      getMaxRows: () => 1000,
      getDataRange: () => Faixa(a, 1, 1, Math.max(1, a.getLastRow()), Math.max(1, a.getLastColumn())),
      getRange: (r, c, nr, nc) => Faixa(a, r, c, nr || 1, nc || 1),
      deleteRow(r) { a._d().splice(r - 1, 1); Dados.marcar(nome); },
      deleteRows(r, n) { a._d().splice(r - 1, n); Dados.marcar(nome); },
      appendRow(row) { a._d()[a.getLastRow()] = row.slice(); Dados.marcar(nome); }
    };
    return encadeavel(a);
  }

  const Planilha = encadeavel({
    getSheetByName: n => (Dados.abas[n] ? Aba(n) : null),
    insertSheet(n) { Dados.abas[n] = []; Dados.ordem.push(n); Dados.marcar(n); return Aba(n); },
    getUrl: () => Dados.url,
    getSheets: () => Dados.ordem.map(Aba)
  });
  G.SpreadsheetApp = { getActiveSpreadsheet: () => Planilha, getActive: () => Planilha };

  G.PropertiesService = {
    getScriptProperties: () => ({
      getProperty: k => (k in Dados.props ? Dados.props[k] : null),
      setProperty(k, v) { Dados.props[k] = String(v); Dados.propsSujas = true; return this; },
      setProperties(o) { Object.keys(o).forEach(k => { Dados.props[k] = String(o[k]); }); Dados.propsSujas = true; return this; },
      deleteProperty(k) { delete Dados.props[k]; Dados.propsSujas = true; return this; }
    })
  };

  // Cache só na memória deste aparelho (sessão, tentativas de PIN)
  const cache = {};
  // As tentativas de PIN ficam no aparelho: recarregar a página não zera o bloqueio.
  const FICA = { prumo_tent: 'prumoLojaTentativas' };
  G.CacheService = {
    getScriptCache: () => ({
      get: k => {
        let e = cache[k];
        if (FICA[k]) try { e = JSON.parse(localStorage.getItem(FICA[k]) || 'null') || e; } catch (x) { }
        return e && e.ate > Date.now() ? e.v : null;
      },
      put: (k, v, s) => {
        cache[k] = { v: String(v), ate: Date.now() + (s || 600) * 1000 };
        if (FICA[k]) try { localStorage.setItem(FICA[k], JSON.stringify(cache[k])); } catch (x) { }
      },
      remove: k => { delete cache[k]; if (FICA[k]) try { localStorage.removeItem(FICA[k]); } catch (x) { } }
    })
  };
  G.LockService = { getScriptLock: () => ({ waitLock() { }, releaseLock() { }, tryLock: () => true }) };

  // ---------------- SHA-256 síncrono (o código do PIN espera resposta imediata) ----------------
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(bytes) {
    const l = bytes.length, nb = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(nb);
    m.set(bytes); m[l] = 0x80;
    const bits = l * 8; for (let i = 0; i < 8; i++) m[nb - 1 - i] = Math.floor(bits / Math.pow(2, 8 * i)) & 255;
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    const rot = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < nb; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = (m[o + 4 * i] << 24) | (m[o + 4 * i + 1] << 16) | (m[o + 4 * i + 2] << 8) | m[o + 4 * i + 3];
      for (let i = 16; i < 64; i++) {
        const s0 = rot(W[i - 15], 7) ^ rot(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = rot(W[i - 2], 17) ^ rot(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = []; H.forEach(x => out.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255));
    return out;
  }
  G.PrumoSha256 = sha256;

  G.Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    getUuid: () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    })),
    computeDigest: (alg, str) => sha256(new TextEncoder().encode(String(str))),
    base64Encode: bytes => btoa(String.fromCharCode.apply(null, bytes.map(b => b & 255))),
    formatDate(date, tz, fmt) {
      const p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
        .formatToParts(date).forEach(x => { p[x.type] = x.value; });
      if (p.hour === '24') p.hour = '00';
      return fmt.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
    }
  };

  G.Session = { getEffectiveUser: () => ({ getEmail: () => Dados.email }), getScriptTimeZone: () => 'America/Manaus' };
  // Sem servidor não há e-mail automático nem gatilho diário: os avisos são gerados ao abrir o app.
  G.MailApp = { sendEmail() { } };
  G.ScriptApp = { getProjectTriggers: () => [], deleteTrigger() { }, newTrigger: () => encadeavel({ create() { } }) };
  G.HtmlService = encadeavel({});
})(window);
