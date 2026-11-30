/* Prancheta FC — pedir demissão e escolher outro clube
 * Mais › Pedir demissão abre a lista de clubes por liga (como a Tabela, resumida). Tocando num clube aparece
 * um resumo (força, posição, dinheiro, meta da diretoria e os principais jogadores) e o botão de assumir.
 * Fechar sem escolher mantém o técnico no clube atual. Também aparece para quem foi demitido.
 */
(function (P) {
  const A = P.app, esc = P.esc;
  const club = (g, cid) => P.club(g, cid);

  function view() {
    const g = A.g, st = A.st.jb || (A.st.jb = {});
    const me = club(g, g.user);
    if (st.d == null) st.d = me.div;
    const d = st.d;
    const ovrs = P.clubOvrs(g.db);
    const tb = P.table(g, d);
    const head = `<div class="bar-top"><h2>${g.fired ? 'Escolha o novo clube' : 'Pedir demissão'}</h2><button class="btn sm" data-a="jbClose">${g.fired ? 'Voltar' : 'Fechar'}</button></div>`;
    if (st.cid) {
      const c = club(g, st.cid), pos = tb.findIndex((r) => r.cid === c.id) + 1, row = tb[pos - 1] || {};
      const sq = P.squad(g, c.id).sort((a, b) => P.ovr(b) - P.ovr(a));
      const pay = sq.reduce((s, p) => s + (p.wage || 0), 0);
      const lines = sq.slice(0, 6).map((p) => `<div class="jb-p"><span class="pos-tag ${P.LINE[p.pos]}">${p.pos}</span><b>${esc(p.name)}</b><small class="muted">${p.age} anos</small><span class="ovr">${P.ovr(p)}</span></div>`).join('');
      const ages = sq.length ? Math.round(sq.reduce((s, p) => s + p.age, 0) / sq.length * 10) / 10 : 0;
      return `${head}
        <div class="jb-card">
          <div class="row" style="gap:12px">${P.badge(c, 46)}<div style="flex:1;min-width:0"><h3 style="margin:0">${esc(c.name)}</h3><div class="muted" style="font-size:.85rem">${esc(P.divName(c.div))} · ${esc(P.countryName(c.country))} · ${esc(c.stadium || '')}</div></div><span class="ovr big">${ovrs[c.id]}</span></div>
          <div class="kv jb-kv">
            <div><span class="label">Posição</span><b>${pos ? pos + 'º' : '–'}${row.j ? ` · ${row.pts} pts` : ''}</b></div>
            <div><span class="label">Saldo</span><b>${P.money(c.bal)}</b></div>
            <div><span class="label">Folha mensal</span><b>${P.money(pay)}</b></div>
            <div><span class="label">Elenco</span><b>${sq.length} · ${String(ages).replace('.', ',')} anos</b></div>
          </div>
          <p style="margin:8px 0"><span class="label">A diretoria quer</span><br><b>${esc(P.expectation(g, c.id))}</b></p>
          <div class="label" style="margin-bottom:4px">Principais jogadores</div>
          <div class="jb-ps">${lines || '<p class="muted">Sem jogadores.</p>'}</div>
          <div class="row" style="margin-top:12px"><button class="btn" data-a="jbBack">‹ Outros clubes</button><span class="spacer"></span><button class="btn primary" data-a="jbTake" data-id="${c.id}">Assumir o ${esc(c.short || c.name)}</button></div>
          ${g.fired ? '' : `<p class="muted" style="font-size:.8rem;margin:8px 0 0">Você deixa o ${esc(me.name)} na hora e começa no novo clube com a confiança da diretoria recomeçando em 60.</p>`}
        </div>`;
    }
    const rows = tb.map((r, i) => {
      const c = club(g, r.cid), mine = c.id === g.user;
      return `<tr class="${mine ? 'me' : 'click'}" ${mine ? '' : `data-a="jbPick" data-id="${c.id}"`}><td class="n">${i + 1}</td><td><span class="club">${P.badge(c, 20)}<span class="nm-long">${esc(c.name)}</span><span class="show-sm">${esc(c.short)}</span></span></td><td class="n">${r.pts}</td><td class="n"><b>${ovrs[c.id]}</b></td></tr>`;
    }).join('');
    return `${head}
      <p class="muted" style="margin:0 0 8px;font-size:.88rem">${g.fired ? 'Qualquer clube aceita conversar.' : `Escolha o clube que quer assumir. Se fechar sem escolher, você continua no ${esc(me.name)}.`}</p>
      <div class="filters" style="margin-bottom:8px">${A.divSel(d, 'jbDiv', 'Divisão', true)}</div>
      <div class="tbl-wrap"><table class="tbl jb-tbl"><thead><tr><th class="n">#</th><th>Clube</th><th class="n">P</th><th class="n">Força</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  const show = () => { A.openSheet(view()); const sh = document.querySelector('#sheet .sheet'); if (sh) sh.classList.add('sheet-wide'); };
  P.jobPicker = show;

  Object.assign(A.ACT, {
    jbOpen() { A.st.jb = {}; show(); },
    jbPick(d) { A.st.jb.cid = d.id; show(); },
    jbBack() { A.st.jb.cid = null; show(); },
    jbClose() { A.closeSheet(); if (A.g && A.g.fired && P.firedModal) P.firedModal(A.g); },
    jbTake(d) {
      const g = A.g, c = club(g, d.id); if (!c) return;
      if (!g.fired) P.news(g, `${g.manager} pediu demissão do ${club(g, g.user).name}.`, '');
      P.switchClub(g, d.id);
      A.st.jb = null; A.closeSheet(); A.save(); A.view = 'inicio'; A.st.div = null; A.render(); window.scrollTo(0, 0);
      A.toast(`Bem-vindo ao ${c.name}!`);
    }
  });
  A.CHG.jbDiv = (el) => { A.st.jb.d = Number(el.value); A.st.jb.cid = null; show(); };

  // demitido: além das propostas, dá para escolher qualquer clube
  const origFired = P.firedModal;
  if (origFired) P.firedModal = function (g) {
    origFired.apply(this, arguments);
    const sh = document.querySelector('#sheet .sheet');
    if (sh && g.fired && !sh.querySelector('[data-a="jbOpen"]')) sh.insertAdjacentHTML('beforeend', '<div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn" data-a="jbOpen">Ver todos os clubes</button></div>');
  };
})(window.PFC);
