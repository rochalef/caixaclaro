(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var TYPES = { sale: 'Venda', cost: 'Gasto do negócio', draw: 'Retirada pessoal' };
  var user = null, mode = 'login', busy = false, listening = false, rec = null;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var msgs = $('msgs'), inp = $('inp'), act = $('act');

  function api(path, opts) {
    opts = opts || {};
    return fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin'
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (data) {
        if (!r.ok) { var e = new Error((data && data.error) || 'Algo deu errado. Tente de novo.'); e.status = r.status; throw e; }
        return data;
      });
    }, function () { throw new Error('Sem conexão com o servidor. Verifique a internet.'); });
  }
  function hhmm(iso) {
    var d = iso ? new Date(iso) : new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* ---------- conversa ---------- */
  function drawMsg(m) {
    var d = document.createElement('div');
    d.className = 'm ' + (m.role === 'me' ? 'me' : 'bot');
    if (m.is_audio) {
      var a = document.createElement('div'); a.className = 'audio';
      var p = document.createElement('span'); p.className = 'play'; p.textContent = '▶'; a.appendChild(p);
      var w = document.createElement('div'); w.className = 'wave';
      [8, 14, 20, 12, 18, 10, 16, 22, 12, 8, 14, 18, 10].forEach(function (h) { var i = document.createElement('i'); i.style.height = h + 'px'; w.appendChild(i); });
      a.appendChild(w); d.appendChild(a);
      var tr = document.createElement('div'); tr.className = 'tr'; tr.textContent = 'Transcrição: “' + m.body + '”'; d.appendChild(tr);
    } else d.appendChild(document.createTextNode(m.body));
    var tm = document.createElement('span'); tm.className = 't'; tm.textContent = hhmm(m.created_at);
    if (m.role === 'me') { var tk = document.createElement('span'); tk.className = 'tk'; tk.textContent = '✓✓'; tm.appendChild(tk); }
    d.appendChild(tm); msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d;
  }
  function drawTyping() {
    var d = document.createElement('div'); d.className = 'm bot typing'; d.textContent = 'digitando…';
    msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d;
  }
  function paintChat(list) {
    msgs.textContent = '';
    var dy = document.createElement('div'); dy.className = 'day'; dy.textContent = 'Conversa'; msgs.appendChild(dy);
    list.forEach(drawMsg);
  }

  /* ---------- painel ---------- */
  function setBar(id, v, max) { $(id).style.width = (max > 0 ? Math.min(100, v / max * 100) : 0) + '%'; }
  function renderPanel(s) {
    var t = s.totals, av = $('avail');
    av.textContent = brl.format(t.avail); av.className = 'big' + (t.avail < 0 ? ' neg' : '');
    $('vIn').textContent = brl.format(t.sale); $('vOut').textContent = brl.format(t.cost); $('vWd').textContent = brl.format(t.draw); $('vProfit').textContent = brl.format(t.profit);
    var max = Math.max(t.sale, t.cost + t.draw, 1);
    setBar('bIn', t.sale, max); setBar('bOut', t.cost, max); setBar('bWd', t.draw, max);
    $('hint').textContent = !t.count ? 'Registre uma venda para começar.' :
      (t.avail >= 0 ? 'Esse é o valor que o negócio lucrou e que ainda não foi retirado.' : 'Você retirou mais do que o negócio lucrou.');
    var ul = $('list'); ul.textContent = '';
    if (!s.entries.length) { var li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Nenhum registro nesta semana.'; ul.appendChild(li); }
    s.entries.forEach(function (e) {
      var li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
      a.textContent = TYPES[e.type] + (e.note ? ' · ' + e.note : ''); b.textContent = (e.type === 'sale' ? '+ ' : '− ') + brl.format(e.amount);
      li.appendChild(a); li.appendChild(b); ul.appendChild(li);
    });
  }

  /* ---------- envio ---------- */
  function send(text, audio) {
    text = text.trim(); if (!text || busy) return; busy = true;
    drawMsg({ role: 'me', body: text, is_audio: !!audio, created_at: null });
    var ty = drawTyping();
    Promise.all([api('/chat', { method: 'POST', body: { text: text, audio: !!audio } }), new Promise(function (r) { setTimeout(r, 450); })])
      .then(function (r) { ty.remove(); drawMsg(r[0].reply); renderPanel(r[0]); })
      .catch(function (e) {
        ty.remove();
        if (e.status === 401) { showAuth('login'); return; }
        drawMsg({ role: 'bot', body: e.message, created_at: null });
      })
      .then(function () { busy = false; });
  }
  function icon() { act.textContent = inp.value.trim() ? '➤' : '🎤'; act.className = 'btn' + (listening ? ' rec' : ''); }
  function listen() {
    if (!SR) { drawMsg({ role: 'bot', body: 'Este navegador não aceita voz. Você pode digitar a mensagem.', created_at: null }); return; }
    if (listening) { if (rec) rec.stop(); return; }
    rec = new SR(); rec.lang = 'pt-BR'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onstart = function () { listening = true; inp.placeholder = 'Ouvindo… fale agora'; $('status').textContent = 'ouvindo…'; icon(); };
    rec.onend = function () { listening = false; inp.placeholder = 'Digite: vendi 50 Pix'; $('status').textContent = user ? user.name : ''; icon(); };
    rec.onerror = function () { drawMsg({ role: 'bot', body: 'Não consegui usar o microfone. Verifique a permissão do navegador ou digite a mensagem.', created_at: null }); };
    rec.onresult = function (ev) { send(ev.results[0][0].transcript, true); };
    try { rec.start(); } catch (e) { /* já estava ouvindo */ }
  }

  /* ---------- acesso ---------- */
  function setErr(t) { $('err').textContent = t || ''; }
  function setMode(m) {
    mode = m; setErr('');
    $('tLogin').className = 'tab' + (m === 'login' ? ' on' : ''); $('tReg').className = 'tab' + (m === 'register' ? ' on' : '');
    $('lName').hidden = (m === 'login'); $('go').textContent = m === 'login' ? 'Entrar' : 'Criar conta';
    $('fPass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  }
  function showAuth(m) { user = null; $('appView').hidden = true; $('authView').hidden = false; $('fPass').value = ''; setMode(m || 'login'); }
  function enterApp(u) {
    user = u; $('authView').hidden = true; $('appView').hidden = false; $('fPass').value = '';
    $('status').textContent = u.name;
    api('/state').then(function (s) { paintChat(s.messages); renderPanel(s); icon(); })
      .catch(function (e) { if (e.status === 401) showAuth('login'); });
  }
  var sending = false;
  function submit() {
    if (sending) return;
    var body = { email: $('fMail').value.trim(), password: $('fPass').value };
    if (mode === 'register') body.name = $('fName').value.trim();
    sending = true; setErr('');
    api(mode === 'register' ? '/register' : '/login', { method: 'POST', body: body })
      .then(function (r) { enterApp(r.user); })
      .catch(function (e) { setErr(e.message); })
      .then(function () { sending = false; });
  }

  /* ---------- eventos ---------- */
  ['vendi 50 Pix', 'gastei 30 gasolina', 'gastei 20 com a casa', 'resumo'].forEach(function (c) {
    var b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = c;
    b.addEventListener('click', function () { send(c, false); }); $('chips').appendChild(b);
  });
  act.addEventListener('click', function () { if (inp.value.trim()) { send(inp.value, false); inp.value = ''; icon(); inp.focus(); } else listen(); });
  inp.addEventListener('input', icon);
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && inp.value.trim()) { send(inp.value, false); inp.value = ''; icon(); } });
  $('tLogin').addEventListener('click', function () { setMode('login'); });
  $('tReg').addEventListener('click', function () { setMode('register'); });
  $('go').addEventListener('click', submit);
  ['fName', 'fMail', 'fPass'].forEach(function (id) { $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); }); });
  $('out').addEventListener('click', function () { api('/logout', { method: 'POST' }).catch(function () {}).then(function () { showAuth('login'); }); });
  var rc = null;
  $('reset').addEventListener('click', function () {
    var b = this;
    if (rc) {
      clearTimeout(rc); rc = null; b.textContent = 'Limpar tudo';
      api('/data', { method: 'DELETE' }).then(function (s) { paintChat(s.messages); renderPanel(s); }).catch(function (e) { drawMsg({ role: 'bot', body: e.message, created_at: null }); });
      return;
    }
    b.textContent = 'Clique de novo para apagar';
    rc = setTimeout(function () { rc = null; b.textContent = 'Limpar tudo'; }, 3000);
  });

  api('/me').then(function (r) { enterApp(r.user); }).catch(function () { showAuth('register'); });
})();
