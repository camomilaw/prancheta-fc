/* Prancheta FC — 9 espaços de carreira no mesmo aparelho
 * As carreiras ficam no IndexedDB do navegador (cabe bem mais que o localStorage).
 * Um resumo de cada espaço (clube, técnico, temporada) fica no localStorage para a tela inicial.
 * Se o IndexedDB não existir, usa o localStorage (pode faltar espaço para 3 carreiras grandes).
 * O save antigo (de antes dos espaços) vai sozinho para o espaço 1.
 */
(function (P) {
  const A = P.app, esc = P.esc;
  const N = 9;
  P.SLOT_N = N;
  const OLD_KEY = 'prancheta-fc:save:v2';
  const META_KEY = 'prancheta-fc:slots';
  const LS_KEY = (n) => 'prancheta-fc:slot:' + n;

  // ---------- Resumo dos espaços ----------
  const readMeta = () => { try { return JSON.parse(P.store.get(META_KEY)) || { s: {} }; } catch (e) { return { s: {} }; } };
  let meta = readMeta();
  const writeMeta = () => P.store.set(META_KEY, JSON.stringify(meta));
  P.slotMeta = () => meta;
  const firstFree = () => { for (let i = 1; i <= N; i++) if (!meta.s[i]) return i; return null; };

  // ---------- IndexedDB ----------
  let dbp = null;
  function idb() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        const rq = indexedDB.open('prancheta-fc', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('slots');
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error);
      } catch (e) { rej(e); }
    });
    dbp.catch(() => {});
    return dbp;
  }
  function tx(mode, fn) {
    return idb().then((db) => new Promise((res, rej) => {
      const t = db.transaction('slots', mode), st = t.objectStore('slots');
      const rq = fn(st);
      t.oncomplete = () => res(rq && rq.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    }));
  }
  // Compactação (gzip): a carreira normal tem ~16 MB de texto e cai para ~2 MB. Menos memória e gravação mais leve.
  // Celular (app Android ou navegador de celular): é onde a memória aperta. No PC tudo segue como antes.
  P.isMobile = () => { const c = document.documentElement.classList; return c.contains('app-android') || c.contains('is-phone') || /Android|iPhone|iPad/i.test(navigator.userAgent); };
  P.canGz = !!(window.CompressionStream && window.DecompressionStream && window.Blob && window.Response);
  P.gzBlob = (text) => new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  P.gunzipBlob = (blob) => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  P.b64FromBlob = (blob) => blob.arrayBuffer().then((ab) => { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); });
  P.blobFromB64 = (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u]); };
  // arquivo de carreira compactado ({ pfc, gz }) → texto JSON da carreira
  P.unpackSave = (obj) => P.gunzipBlob(P.blobFromB64(obj.gz));
  // O compactado vai como bytes (ArrayBuffer), não como Blob: no app Android o Blob guardado no
  // IndexedDB pode ficar ilegível (o WebView guarda o arquivo à parte e às vezes o perde).
  // Se não couber, tenta o texto puro; depois o localStorage.
  const putRaw = (n, v) => tx('readwrite', (st) => st.put(v, n));
  const put = (n, text, blob) => (blob ? blob.arrayBuffer().then((ab) => putRaw(n, ab)) : putRaw(n, text))
    .catch(() => (blob ? putRaw(n, text) : Promise.reject(new Error('x'))))
    .catch(() => { if (!P.store.set(LS_KEY(n), text)) throw new Error('sem espaço no aparelho'); });
  const asText = (v) => {
    if (!v || typeof v === 'string') return v;
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return P.gunzipBlob(new Blob([v]));
    return v.stream ? P.gunzipBlob(v) : null;
  };
  // ordem: IndexedDB → localStorage → arquivo da pasta de saves (apps)
  const get = (n) => tx('readonly', (st) => st.get(n)).catch(() => null)
    .then((v) => (v ? Promise.resolve(asText(v)).catch(() => null) : null))
    .then((t) => t || P.store.get(LS_KEY(n)) || (P.nativeGet ? P.nativeGet(n) : null));
  const del = (n) => { P.store.del(LS_KEY(n)); return tx('readwrite', (st) => st.delete(n)).catch(() => {}); };

  // ---------- Salvar ----------
  // Grava só a versão mais recente: se chegar outro save durante a gravação, ele espera a vez
  let busy = false, pending = null;
  // Transformar a carreira em texto pesa (na Carreira normal são ~11 MB): junta os saves seguidos
  // de cliques rápidos num só, feito logo depois que a tela responde. Ao sair do app grava na hora.
  let later = null, small = null;
  const textNow = () => { if (later) { clearTimeout(later.t); const { n, g } = later; later = null; writeSlotMeta(n, g); g.__at = Date.now(); small = null; pending = { n, text: JSON.stringify(g) }; } };
  // resumo do espaço (capa): também fica para depois do clique, porque a manchete e os números pesam
  function writeSlotMeta(n, g) {
    const c = P.club(g, g.user); if (!c) return;
    let hl = null; try { hl = P.headline ? P.headline(g) : null; } catch (e) { hl = null; }
    meta.s[n] = { mgr: g.manager, club: c.name, badge: P.badge(c, 48), div: c.div, dn: P.divName(c.div), mode: P.isNormal(g) ? 'n' : 'u', season: g.season, week: g.week, over: !!g.over, at: Date.now(), head: hl && hl.head, dek: hl && hl.dek, x: P.frontExtra ? (() => { try { return P.frontExtra(g); } catch (e) { return null; } })() : null };
    meta.active = n;
    writeMeta();
  }
  const flushSoon = () => { if (small && !later && A.g && A.slot === small.n) A.save(); textNow(); flush(); };
  // Save leve: mudanças só de tática/escalação gravam num cantinho à parte (rápido),
  // que é aplicado por cima do save completo ao abrir. O save completo vem no próximo jogo ou ao sair.
  A.saveTac = () => {
    const g = A.g; if (!g) return;
    if (!P.isNormal(g)) { A.save(); return; } // na Ultraliga o save completo já é rápido
    if (!A.slot) { A.save(); return; }
    const n = A.slot;
    small = { n, at: Date.now(), tac: g.tac[g.user], train: g.train, trn: g.trn };
    const text = JSON.stringify(small);
    tx('readwrite', (st) => st.put(text, 'o' + n)).catch(() => {});
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSoon(); });
  addEventListener('pagehide', flushSoon);
  A.saveNow = flushSoon;
  let down = false;
  document.addEventListener('pointerdown', () => { down = true; }, true);
  document.addEventListener('pointerup', () => { down = false; }, true);
  document.addEventListener('pointercancel', () => { down = false; }, true);
  A.saveIdle = () => { flushSoon(); return new Promise((res) => { const chk = () => (!busy && !pending && !later ? res() : setTimeout(chk, 40)); chk(); }); };
  function flush() {
    if (busy || !pending) return;
    const { n, text } = pending; pending = null; busy = true;
    const big = text.length > 2e6 && P.canGz && P.isMobile();
    (big ? P.gzBlob(text).catch(() => null) : Promise.resolve(null))
      .then((blob) => put(n, text, blob).then(() => { if (P.onSlotSaved) P.onSlotSaved(n, blob ? null : text, meta.s[n], blob); }, (e) => {
        // mesmo sem o armazenamento do navegador, a pasta de saves (apps) recebe a carreira
        if (P.onSlotSaved) P.onSlotSaved(n, blob ? null : text, meta.s[n], blob);
        throw e;
      }))
      .catch((e) => A.toast(P.native ? `Não deu para salvar no armazenamento do app (${e && e.message ? e.message : 'erro'}). A cópia vai para a pasta de saves.` : 'Não deu para salvar neste navegador. Baixe um backup em Mais.'))
      .then(() => { busy = false; flush(); });
  }
  A.slot = null;
  A.save = () => {
    P._ovv++; P._cov++;
    const g = A.g; if (!g) return;
    if (!A.slot) A.slot = A.setup.slot || firstFree() || 1;
    if (!meta.s[A.slot]) writeSlotMeta(A.slot, g); // espaço novo: aparece na capa na hora
    if (later) clearTimeout(later.t);
    // não grava no meio de um toque/arrasto (a gravação pesada travaria o movimento)
    const fire = () => { if (down) { later.t = setTimeout(fire, 400); return; } flushSoon(); };
    later = { n: A.slot, g, t: setTimeout(fire, P.isNormal(g) ? 900 : 150) };
  };
  A.loadSave = () => null; // a tela inicial usa os resumos; carregar é assíncrono (A.loadSlot)
  A.clearSave = () => { if (A.slot) A.deleteSlot(A.slot); };

  A.loadSlot = function (n) {
    return A.saveIdle().then(() => get(n)).then((raw) => {
      if (!raw) throw new Error('espaço vazio');
      const g = JSON.parse(raw);
      if (!g || !g.db || !g.cal || !g.lg) throw new Error('save inválido');
      return tx('readonly', (st) => st.get('o' + n)).catch(() => null).then((o) => {
        try { o = o && JSON.parse(o); } catch (e) { o = null; }
        if (o && o.at > (g.__at || 0) && o.tac) { g.tac[g.user] = o.tac; if (o.train) g.train = o.train; if (o.trn) g.trn = o.trn; }
        return g;
      });
    }).then((g) => {
      g.db = P.normalizeDb(g.db); P.ensureEconomy(g);
      A.g = g; A.slot = n; A.view = 'inicio'; A.st.div = null;
      A.save(); A.render(); window.scrollTo(0, 0);
      (A.onLoad || []).forEach((f) => f(g));
    }).catch((e) => A.toast('Não deu para abrir a carreira: ' + e.message));
  };
  A.deleteSlot = function (n) {
    delete meta.s[n]; if (meta.active === n) meta.active = null;
    writeMeta(); if (P.onSlotDeleted) P.onSlotDeleted(n); return del(n);
  };
  // usado pelo app (PC/Android) para trazer carreiras da pasta de saves
  P.slotsRaw = { put, get, meta: () => meta, writeMeta };

  // Primeira vez com espaços: leva o save antigo para o espaço 1
  P.slotsInit = function () {
    const old = P.store.get(OLD_KEY);
    if (!old || meta.s[1]) { if (old && meta.s[1]) P.store.del(OLD_KEY); return Promise.resolve(); }
    let g; try { g = JSON.parse(old); } catch (e) { return Promise.resolve(); }
    if (!g || !g.db || !g.cal) return Promise.resolve();
    const c = g.db.clubs.find((x) => x.id === g.user);
    return tx('readwrite', (st) => st.put(old, 1)).then(() => {
      meta.s[1] = { mgr: g.manager, club: c ? c.name : '?', badge: c ? P.badge(c, 36) : '', div: c ? c.div : 0, season: g.season, week: g.week, over: !!g.over, at: Date.now() };
      meta.active = 1; writeMeta(); P.store.del(OLD_KEY);
    }).catch(() => {
      // sem IndexedDB: o save antigo vira o espaço 1 no próprio localStorage
      if (P.store.set(LS_KEY(1), old)) { P.store.del(OLD_KEY); meta.s[1] = { mgr: g.manager, club: c ? c.name : '?', badge: c ? P.badge(c, 36) : '', div: c ? c.div : 0, season: g.season, week: g.week, over: !!g.over, at: Date.now() }; writeMeta(); }
    });
  };

  // ---------- Tela inicial ----------
  const when = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`; };
  P.slotsCard = function () {
    const conf = A.setup.slotDel;
    const rows = [];
    for (let i = 1; i <= N; i++) {
      const m = meta.s[i];
      if (!m) continue;
      rows.push(`<article class="jr-story">
        <div class="jr-crest">${m.badge || ''}</div>
        <div class="jr-story-b">
          <span class="jr-kick">${m.dn || m.div + 'ª divisão'} · Temporada ${m.season}${m.over ? ' · fim' : ''}</span>
          <h3>${esc(m.head || `${m.club}, de ${m.mgr}`)}</h3>
          ${m.dek ? `<p>${esc(m.dek)}</p>` : `<p>${esc(m.club)} sob o comando de ${esc(m.mgr)}.</p>`}
          <span class="jr-when">Espaço ${i} · última edição ${when(m.at)}</span>
          ${conf === i ? `<div class="jr-tear"><span>Rasgar não tem volta. Se quiser guardar, abra e baixe um backup em Mais.</span><div class="row"><button class="btn sm" data-a="slotDel" data-n="">Cancelar</button><button class="btn sm danger" data-a="slotDelYes" data-n="${i}">Sim, rasgar</button></div></div>`
            : `<div class="jr-story-act"><button class="btn primary" data-a="slotOpen" data-n="${i}">Continuar a leitura →</button><button class="jr-link" data-a="slotDel" data-n="${i}" aria-label="Apagar carreira do espaço ${i}">rasgar a página</button></div>`}
        </div></article>`);
    }
    if (!Object.keys(meta.s).length) return '';
    const free = N - Object.keys(meta.s).length;
    if (free) rows.push(`<p class="jr-free">— ${free} ${free === 1 ? 'espaço livre' : 'espaços livres'} para uma nova história —</p>`);
    return `<section class="jr-sec"><h2 class="jr-h">Em andamento</h2>${rows.join('')}</section>`;
  };
  // Escolha do espaço para a nova carreira
  P.slotPick = function () {
    const cur = A.setup.slot || firstFree() || 1;
    const m = meta.s[cur];
    return `<div class="field"><span class="jr-step">Salvar no espaço</span><div class="slot-grid">${Array.from({ length: N }, (_, k) => k + 1).map((i) => `<button class="${cur === i ? 'on' : ''} ${meta.s[i] ? 'busy' : ''}" data-a="slotPick" data-n="${i}" aria-pressed="${cur === i}"><b>${i}</b><small>${meta.s[i] ? esc(meta.s[i].club) : 'livre'}</small></button>`).join('')}</div>
      ${m ? `<p class="jr-warn">Vai substituir a carreira ${esc(m.mgr)} · ${esc(m.club)}.</p>` : ''}</div>`;
  };

  Object.assign(A.ACT, {
    slotOpen(d) { A.loadSlot(Number(d.n)); },
    slotDel(d) { A.setup.slotDel = d.n ? Number(d.n) : null; A.render(); },
    slotDelYes(d) { const n = Number(d.n); A.setup.slotDel = null; A.deleteSlot(n).then(() => { A.setup.slot = null; A.render(); A.toast(`Espaço ${n} liberado`); }); },
    slotPick(d) { A.setup.slot = Number(d.n); A.render(); },
    // compatibilidade: "Continuar" sem número abre a última carreira jogada
    continue(d) { const n = (d && Number(d.n)) || meta.active; if (n && meta.s[n]) A.loadSlot(n); },
    // Mais › Trocar de carreira: volta à tela inicial sem apagar nada
    newGameYes() {
      A.save(); A.g = null; A.slot = null; A.st.confirm = null; A.st.io = '';
      A.setup = { db: P.generateDatabase(2027), club: null, manager: '', editing: false, importing: false, creating: false, divF: 1, q: '', form: null, slot: null };
      A.render(); window.scrollTo(0, 0);
    }
  });
})(window.PFC);
