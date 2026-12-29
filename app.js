/* MR / Ibrahim Ragab - online exams engine (standalone, no dependencies) */
(function () {
  'use strict';

  var PHONE_DISPLAY = '0111 267 1655';
  var WA_URL = 'https://wa.me/201112671655';
  var FB_URL = 'https://www.facebook.com/share/1JZgdbvfTu/';
  var YT_URL = 'https://youtube.com/@ibrahimragab3915';
  var TT_URL = 'https://www.tiktok.com/@ibrahimragab533';

  // ---------- math text renderer: frac{a}{b}, ^{...}, _{...} ----------
  function renderMathInto(el, text) {
    var rest = text;
    while (rest.length) {
      var m = rest.match(/frac\{|_\{|\^\{|[√∛]\{/);
      if (!m) { el.appendChild(document.createTextNode(rest)); break; }
      var i = m.index;
      if (i > 0) el.appendChild(document.createTextNode(rest.slice(0, i)));
      var isFrac = m[0] === 'frac{';
      var isSup = m[0] === '^{';
      var isRad = m[0] === '√{' || m[0] === '∛{';
      var j = i + m[0].length, depth = 1;
      while (j < rest.length && depth) { if (rest[j] === '{') depth++; if (rest[j] === '}') depth--; j++; }
      var inner = rest.slice(i + m[0].length, j - 1);
      if (isFrac) {
        var j2 = j + 1; // skip '}{'
        var k = j2, d2 = 1;
        while (k < rest.length && d2) { if (rest[k] === '{') d2++; if (rest[k] === '}') d2--; k++; }
        var inner2 = rest.slice(j2, k - 1);
        var frac = document.createElement('span'); frac.className = 'mx-frac';
        var num = document.createElement('span'); num.className = 'mx-num'; renderMathInto(num, inner);
        var den = document.createElement('span'); den.className = 'mx-den'; renderMathInto(den, inner2);
        frac.appendChild(num); frac.appendChild(den);
        el.appendChild(frac);
        rest = rest.slice(k);
      } else if (isRad) {
        var rad = document.createElement('span'); rad.className = 'mx-rad';
        rad.appendChild(document.createTextNode(m[0].charAt(0)));
        var rin = document.createElement('span'); rin.className = 'mx-rad-in'; renderMathInto(rin, inner);
        rad.appendChild(rin); el.appendChild(rad);
        rest = rest.slice(j);
      } else {
        var tag = document.createElement(isSup ? 'sup' : 'sub');
        renderMathInto(tag, inner);
        el.appendChild(tag);
        rest = rest.slice(j);
      }
    }
  }
  function mathSpan(text) {
    var s = document.createElement('span');
    s.className = 'mx';
    renderMathInto(s, text);
    return s;
  }

  // ---------- numeric equivalence for student-produced answers ----------
  function numVal(s) {
    var t = s.trim().replace(/−/g, '-').replace(/,/g, '').replace(/\s/g, '');
    if (!t) return null;
    var fr = t.match(/^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
    if (fr) { var d = parseFloat(fr[2]); return d === 0 ? null : parseFloat(fr[1]) / d; }
    if (/^-?(\d+)?\.\d+$/.test(t) || /^-?\d+$/.test(t) || /^-\.\d+$/.test(t)) return parseFloat(t);
    return null;
  }
  function correctText(q, given) {
    var forms = [q.answer].concat(q.accepted || []);
    var g = numVal(given);
    if (g !== null) {
      return forms.some(function (f) { var v = numVal(f); return v !== null && Math.abs(v - g) < 1e-9; });
    }
    return forms.some(function (f) { return f.trim().toLowerCase() === given.trim().toLowerCase(); });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function letters(q) { return ['A', 'B', 'C', 'D', 'E'].slice(0, (q.choices || []).length); }

  function tableEl(table) {
    var t = el('table', 'mx-table');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    table.header.forEach(function (h) { hr.appendChild(el('th', null, h)); });
    thead.appendChild(hr); t.appendChild(thead);
    var tbody = document.createElement('tbody');
    table.rows.forEach(function (r) {
      var tr = document.createElement('tr');
      r.forEach(function (c) { tr.appendChild(el('td', null, c)); });
      tbody.appendChild(tr);
    });
    t.appendChild(tbody);
    return t;
  }

  // ---------- student identity + Netlify Forms ----------
  // The student's name and number live in memory only: a reload, a closed tab or Sign out
  // starts a blank paper, and nothing is kept on the phone (privacy rule of Dec 16).
  var currentStudent = null;
  function student() { return currentStudent; }
  function saveStudent(name, phone) { currentStudent = { name: name, phone: phone }; }
  function clearStudent() { currentStudent = null; }
  // QA gate: the synthetic test identity used to check the site never reaches the owner's
  // form digest or student roster.
  function isQaFixture(fields) {
    var n = (fields.student || '').toLowerCase().replace(/\s+/g, ' ').trim();
    var p = (fields.phone || '').replace(/[^0-9]/g, '');
    return n.indexOf('zz test') === 0 || p === '01000000099';
  }
  function postForm(formName, fields) {
    if (isQaFixture(fields)) return;
    var body = { 'form-name': formName };
    Object.keys(fields).forEach(function (k) { body[k] = fields[k]; });
    try {
      fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(body).toString()
      }).catch(function () {});
    } catch (e) {}
  }

  function choiceContent(c) {
    if (c.indexOf('fig:') === 0) {
      var im = el('img', 'mx-fig-choice');
      im.src = 'photos/' + c.slice(4);
      im.alt = 'Answer option';
      return im;
    }
    return mathSpan(c);
  }

  // ---------- notices and the private student record (same endpoints and key as the File link) ----------
  // The notice carries no personal data. The record is encrypted in the browser to MR Ibrahim's public key,
  // so only he can read it from his private student list.
  var NTFY_URL = 'https://ntfy.sh/mr-ibrahim-exams-dwpsj6y67oofy454';
  var LOG_URL = 'https://ntfy.sh/mr-ibrahim-log-fmww2s9jomz279bueskb3x';
  var LOG_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAjhMlS8E/WHQQno/ZB3eocapZCmUIMfrtln39+eWU7vep6bfAM/6eezAQ3V3ofOldQTbu3R/nJKsod85qWTz4To0zv43Ep/dUdEPoNfGNIkI/iH6hDEoq07MBuyuqMrjtcCNXUNC2HBf06kkwUH2BYmM2BvDvamUARvij5iyigxLcOh0LpdglwEb8g5RZM08kRkkz4cho/oPZR2lB7rYHTPDYbaH/0QPMgCSCT6rmdk0LhP0JFlCLDsbYWHqgHLTwAzBDEqcektNEKDJ97CmR4kvBQi17/p+F+tJ36xj+8JMB/3bceAzqYDyZFZO/K6z22vO1r85xsOPimlhxUU+E8wIDAQAB';
  function qaBlocked(s) { return isQaFixture({ student: (s && s.name) || '', phone: (s && s.phone) || '' }); }
  function notify(text) {
    if (qaBlocked(currentStudent)) return;
    try { void fetch(NTFY_URL, { method: 'POST', body: text }).catch(function () {}); } catch (e) {}
  }
  function b64(buf) {
    var u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), t = '';
    for (var i = 0; i < u.length; i++) t += String.fromCharCode(u[i]);
    return btoa(t);
  }
  function record(s, event, exam, score) {
    if (qaBlocked(s)) return;
    try {
      var subtle = window.crypto.subtle;
      subtle.importKey('spki', Uint8Array.from(atob(LOG_KEY), function (c) { return c.charCodeAt(0); }), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
        .then(function (pub) {
          return subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']).then(function (aes) {
            var iv = window.crypto.getRandomValues(new Uint8Array(12));
            var body = new TextEncoder().encode(JSON.stringify({ n: s.name, p: s.phone, e: event, x: exam, s: score, t: new Date().toISOString() }));
            return subtle.encrypt({ name: 'AES-GCM', iv: iv }, aes, body).then(function (ct) {
              return subtle.exportKey('raw', aes).then(function (raw) {
                return subtle.encrypt({ name: 'RSA-OAEP' }, pub, raw).then(function (wrapped) {
                  return fetch(LOG_URL, { method: 'POST', body: JSON.stringify({ k: b64(wrapped), i: b64(iv), c: b64(ct) }) });
                });
              });
            });
          });
        }).catch(function () {});
    } catch (e) {}
  }

  function gatePage(exam) {
    var root = el('div');
    root.appendChild(headerBlock());
    var sec = el('section', 'mx-section');
    sec.appendChild(el('h2', null, exam.title));
    sec.appendChild(el('p', 'mx-hint', 'Write your name and phone number, then start. Your score is sent to MR Ibrahim when you finish.'));
    var nameIn = el('input', 'mx-input');
    nameIn.type = 'text'; nameIn.placeholder = 'Your name'; nameIn.autocomplete = 'name';
    nameIn.setAttribute('aria-label', 'Your name');
    var phoneIn = el('input', 'mx-input');
    phoneIn.type = 'tel'; phoneIn.placeholder = 'Your phone number'; phoneIn.autocomplete = 'tel';
    phoneIn.setAttribute('aria-label', 'Your phone number');
    var err = el('p', 'mx-gate-err');
    var start = el('button', 'btn', 'Start the exam');
    start.type = 'button';
    start.addEventListener('click', function () {
      var name = nameIn.value.trim();
      var phone = phoneIn.value.trim();
      if (name.length < 2) { err.textContent = 'Please write your name.'; return; }
      if (!/^[+0-9][0-9 \-]{6,16}$/.test(phone)) { err.textContent = 'Please write a valid phone number.'; return; }
      saveStudent(name, phone);
      postForm('exam-start', { student: name, phone: phone, exam: exam.title });
      notify('A student signed in');
      record({ name: name, phone: phone }, 'signed in', '', '');
      render(); window.scrollTo(0, 0);
    });
    var note = el('p', 'mx-gate-note', 'Before you start: we collect your name, phone number, and your score when you finish. Only MR Ibrahim Ragab can see them (a copy is emailed to him). He uses them to follow your progress and to reach you about your results. Nothing is shared with anyone else.');
    sec.appendChild(nameIn); sec.appendChild(phoneIn); sec.appendChild(note); sec.appendChild(err);
    var acts = el('div', 'mx-actions');
    acts.appendChild(start);
    var all = el('a', 'btn btn-secondary', 'All exams');
    all.href = '#/';
    acts.appendChild(all);
    sec.appendChild(acts);
    root.appendChild(sec);
    return root;
  }

  // ---------- state ----------
  var answers = {};      // per exam id: { questionN: value }
  var graded = {};       // per exam id: bool
  var confirming = false;
  var openedNotified = {};   // one 'opened' notice per exam per session

  function stateFor(id) { if (!answers[id]) answers[id] = {}; return answers[id]; }

  // ---------- pages ----------
  function signOut() {
    clearStudent();
    answers = {}; graded = {}; confirming = false; openedNotified = {};
    location.hash = '#/';
    render(); window.scrollTo(0, 0);
  }

  function headerBlock() {
    var h = el('header', 'mx-header');
    var title = el('div', 'mx-header-title', 'MR / Ibrahim Ragab');
    var intro = el('p', 'mx-header-intro', 'Solve real SAT and EST exams online. Your score and the correct answers appear the moment you finish.');
    h.appendChild(title); h.appendChild(intro);
    if (student()) {
      var note = el('p', 'mx-signout-note', 'Finished? Sign out so the next student starts clean. ');
      var so = el('a', 'mx-who-link', 'Sign out');
      so.href = '#';
      so.addEventListener('click', function (ev) { ev.preventDefault(); signOut(); });
      note.appendChild(so);
      h.appendChild(note);
    }
    return h;
  }

  function homePage() {
    var root = el('div');
    root.appendChild(headerBlock());

    var hero = el('div', 'mx-hero');
    var img = el('img', 'mx-photo'); img.src = 'photos/ibrahim.jpg'; img.alt = 'MR Ibrahim Ragab';
    var info = el('div');
    info.appendChild(el('div', 'mx-brand', 'MR / Ibrahim Ragab'));
    info.appendChild(el('div', 'mx-tag', 'Math teacher - SAT, ACT, EST I & EST II'));
    info.appendChild(el('div', 'mx-phone', PHONE_DISPLAY));
    var acts = el('div', 'mx-actions');
    var wa = el('a', 'btn', 'Book a class on WhatsApp');
    wa.href = WA_URL; wa.target = '_blank'; wa.rel = 'noreferrer';
    var fb = el('a', 'btn btn-secondary', 'Follow on Facebook');
    fb.href = FB_URL; fb.target = '_blank'; fb.rel = 'noreferrer';
    var yt = el('a', 'btn btn-secondary', 'Watch on YouTube');
    yt.href = YT_URL; yt.target = '_blank'; yt.rel = 'noreferrer';
    var tt = el('a', 'btn btn-secondary', 'Follow on TikTok');
    tt.href = TT_URL; tt.target = '_blank'; tt.rel = 'noreferrer';
    acts.appendChild(wa); acts.appendChild(fb); acts.appendChild(yt); acts.appendChild(tt);
    info.appendChild(acts);
    hero.appendChild(img); hero.appendChild(info);
    root.appendChild(hero);

    var sec = el('section', 'mx-section');
    sec.appendChild(el('h2', null, 'Online exams'));
    sec.appendChild(el('p', 'mx-hint', 'Pick an exam, solve it, and get your score with the correct answers right away.'));
    var SECTIONS = [
      { label: 'SAT', ids: ['sat-nov2026', 'sat-oct2026', 'sat-octb2026-m2', 'sat-sep2026', 'sat-pexam1', 'sat-pexam2', 'sat-pexam3', 'sat-pexam4', 'sat-pexam5', 'sat-practice1'] },
      { label: 'EST I', ids: ['est1-may2026', 'est1-jan2026', 'est1-december', 'est1-dec2023', 'est1-jan2023', 'est1-jun2022mk', 'est1-mar2022', 'est1-feb2022', 'est1-dec2021', 'est1-mar2021', 'est1-oct2020', 'est1-sample1'] },
      { label: 'EST II', ids: ['est2-sample2026', 'est2-math1-jan2026', 'est2-oct2021', 'est2-may2021', 'est2-jan2021', 'est2-dec2020', 'est2-sample1', 'est2-sample2'] },
      { label: 'ACT II', ids: ['act2-official2', 'act2-official1', 'act2-full1', 'act2-full2', 'act2-practice1', 'act2-model1', 'act2-model2', 'act2-model3', 'act2-model4', 'act2-model5', 'act2-model6', 'act2-model7', 'act2-model8'] },
    ];
    SECTIONS.forEach(function (s) {
      var box = el('div', 'mx-sec');
      box.appendChild(el('h3', 'mx-sec-title', s.label));
      s.ids.forEach(function (id, i) {
        var e = EXAMS.filter(function (x) { return x.id === id; })[0];
        var l = OFFICIAL_LINKS.filter(function (x) { return x.id === id; })[0];
        if (!e && !l) return;
        var item = e || l;
        var a = el('a', 'mx-exam');
        if (e) { a.href = '#/exam/' + e.id; }
        else { a.href = l.url; a.target = '_blank'; a.rel = 'noreferrer'; }
        a.appendChild(el('span', 'mx-exam-n', String(i + 1)));
        var body = el('span', 'mx-exam-body');
        var b = document.createElement('b'); b.textContent = item.title;
        body.appendChild(b);
        body.appendChild(el('span', null, item.subtitle));
        a.appendChild(body);
        a.appendChild(el('span', 'mx-exam-go', e ? 'Start' : 'Open'));
        box.appendChild(a);
      });
      sec.appendChild(box);
    });
    root.appendChild(sec);

    var foot = el('footer', 'mx-footer');
    foot.textContent = 'Book your class with MR Ibrahim Ragab: ' + PHONE_DISPLAY + ' (call or WhatsApp). New exams are added regularly.';
    root.appendChild(foot);
    return root;
  }

  // ---------- reference sheet (same formulas and figures as the File link) ----------
  var REF_S = 'fill="none" stroke="#1b2a41" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
  var REF_T = 'font-size="11" fill="#1b2a41" font-style="italic" font-family="serif"';
  var REF_FIGS = {
    circle: '<circle cx="50" cy="35" r="26" ' + REF_S + '/><line x1="50" y1="35" x2="76" y2="35" ' + REF_S + '/><circle cx="50" cy="35" r="1.8" fill="#1b2a41"/><text x="60" y="30" ' + REF_T + '>r</text>',
    rectangle: '<rect x="14" y="14" width="72" height="40" ' + REF_S + '/><text x="46" y="10" ' + REF_T + '>\u2113</text><text x="90" y="38" ' + REF_T + '>w</text>',
    triangle: '<polygon points="10,58 90,58 38,10" ' + REF_S + '/><line x1="38" y1="10" x2="38" y2="58" ' + REF_S + ' stroke-dasharray="3 3"/><rect x="38" y="52" width="6" height="6" ' + REF_S + ' stroke-width="1"/><text x="41" y="38" ' + REF_T + '>h</text><text x="48" y="68" ' + REF_T + '>b</text>',
    right: '<polygon points="14,58 86,58 14,10" ' + REF_S + '/><rect x="14" y="52" width="6" height="6" ' + REF_S + ' stroke-width="1"/><text x="6" y="38" ' + REF_T + '>b</text><text x="52" y="68" ' + REF_T + '>a</text><text x="54" y="30" ' + REF_T + '>c</text>',
    t306090: '<polygon points="8,56 86,56 86,12" ' + REF_S + '/><rect x="80" y="50" width="6" height="6" ' + REF_S + ' stroke-width="1"/><text x="22" y="52" ' + REF_T + '>30\u00b0</text><text x="66" y="36" ' + REF_T + '>60\u00b0</text><text x="34" y="30" ' + REF_T + '>2x</text><text x="89" y="38" ' + REF_T + '>x</text><text x="38" y="67" ' + REF_T + '>x\u221a3</text>',
    t454590: '<polygon points="14,58 78,58 14,12" ' + REF_S + '/><rect x="14" y="52" width="6" height="6" ' + REF_S + ' stroke-width="1"/><text x="25" y="33" ' + REF_T + '>45\u00b0</text><text x="46" y="54" ' + REF_T + '>45\u00b0</text><text x="5" y="38" ' + REF_T + '>s</text><text x="42" y="68" ' + REF_T + '>s</text><text x="58" y="24" ' + REF_T + '>s\u221a2</text>',
    prism: '<polygon points="12,26 62,26 62,58 12,58" ' + REF_S + '/><polygon points="12,26 30,10 80,10 62,26" ' + REF_S + '/><polygon points="62,26 80,10 80,42 62,58" ' + REF_S + '/><text x="34" y="68" ' + REF_T + '>\u2113</text><text x="84" y="32" ' + REF_T + '>h</text><text x="74" y="56" ' + REF_T + '>w</text>',
    cylinder: '<ellipse cx="46" cy="16" rx="28" ry="8" ' + REF_S + '/><path d="M18 16 V52 A28 8 0 0 0 74 52 V16" ' + REF_S + '/><line x1="46" y1="16" x2="74" y2="16" ' + REF_S + '/><text x="58" y="13" ' + REF_T + '>r</text><text x="80" y="38" ' + REF_T + '>h</text>',
    sphere: '<circle cx="50" cy="35" r="27" ' + REF_S + '/><ellipse cx="50" cy="35" rx="27" ry="8" ' + REF_S + ' stroke-dasharray="3 3"/><line x1="50" y1="35" x2="77" y2="35" ' + REF_S + '/><text x="62" y="49" ' + REF_T + '>r</text>',
    cone: '<path d="M24 54 L50 8 L76 54" ' + REF_S + '/><ellipse cx="50" cy="54" rx="26" ry="8" ' + REF_S + '/><line x1="50" y1="8" x2="50" y2="54" ' + REF_S + ' stroke-dasharray="3 3"/><line x1="50" y1="54" x2="76" y2="54" ' + REF_S + '/><text x="53" y="34" ' + REF_T + '>h</text><text x="60" y="51" ' + REF_T + '>r</text>',
    pyramid: '<polygon points="12,56 62,56 86,42 36,42" ' + REF_S + '/><line x1="49" y1="8" x2="12" y2="56" ' + REF_S + '/><line x1="49" y1="8" x2="62" y2="56" ' + REF_S + '/><line x1="49" y1="8" x2="86" y2="42" ' + REF_S + '/><line x1="49" y1="8" x2="36" y2="42" ' + REF_S + ' stroke-dasharray="3 3"/><text x="34" y="67" ' + REF_T + '>\u2113</text><text x="80" y="56" ' + REF_T + '>w</text><text x="52" y="30" ' + REF_T + '>h</text>'
  };
  var REF_ITEMS = [
    ['Circle', 'circle', ['A = \u03c0r^{2}', 'C = 2\u03c0r']],
    ['Rectangle', 'rectangle', ['A = \u2113w']],
    ['Triangle', 'triangle', ['A = frac{1}{2}bh']],
    ['Right Triangle', 'right', ['c^{2} = a^{2} + b^{2}']],
    ['30-60-90 Triangle', 't306090', ['sides: x, x\u221a3, 2x']],
    ['45-45-90 Triangle', 't454590', ['sides: s, s, s\u221a2']],
    ['Rectangular Prism', 'prism', ['V = \u2113wh']],
    ['Cylinder', 'cylinder', ['V = \u03c0r^{2}h']],
    ['Sphere', 'sphere', ['V = frac{4}{3}\u03c0r^{3}']],
    ['Cone', 'cone', ['V = frac{1}{3}\u03c0r^{2}h']],
    ['Pyramid', 'pyramid', ['V = frac{1}{3}\u2113wh']]
  ];
  function refSheet() {
    var box = document.createElement('details');
    box.className = 'mx-ref';
    box.setAttribute('open', 'open');
    var sum = document.createElement('summary');
    sum.textContent = 'Reference sheet (formulas)';
    box.appendChild(sum);
    var grid = el('div', 'mx-ref-grid');
    REF_ITEMS.forEach(function (it) {
      var item = el('div', 'mx-ref-item');
      item.appendChild(el('div', 'mx-ref-name', it[0]));
      var figBox = el('div', 'mx-ref-fig');
      figBox.innerHTML = '<svg viewBox="0 0 100 70">' + REF_FIGS[it[1]] + '</svg>';
      item.appendChild(figBox);
      it[2].forEach(function (f) {
        var line = el('div', 'mx-ref-f');
        line.appendChild(mathSpan(f));
        item.appendChild(line);
      });
      grid.appendChild(item);
    });
    box.appendChild(grid);
    var note = el('p', 'mx-ref-note');
    note.innerHTML = 'The number of degrees of arc in a circle is 360.<br>The number of radians of arc in a circle is 2\u03c0.<br>The sum of the measures in degrees of the angles of a triangle is 180.';
    box.appendChild(note);
    return box;
  }

  function examPage(exam) {
    var who = student();
    if (!who) return gatePage(exam);
    var root = el('div');
    root.appendChild(headerBlock());
    var st = stateFor(exam.id);
    var qs = exam.questions;
    if (!openedNotified[exam.id]) {
      openedNotified[exam.id] = true;
      notify('A student opened: ' + exam.title + ' (' + exam.subtitle + ')');
      record(who, 'opened', exam.title + ' (' + exam.subtitle + ')', '');
    }

    if (graded[exam.id]) {
      var score = qs.filter(function (q) {
        var a = (st[q.n] || '').trim();
        if (!a) return false;
        return q.input ? correctText(q, a) : a === q.answer;
      }).length;
      var pct = Math.round((100 * score) / qs.length);

      var sec = el('section', 'mx-section');
      sec.appendChild(el('h2', null, exam.title + ' - your score'));
      var sc = el('div', 'mx-score');
      var num = el('div', 'mx-score-num', String(score));
      num.appendChild(el('span', 'mx-score-total', ' / ' + qs.length));
      sc.appendChild(num);
      sc.appendChild(el('div', 'mx-score-pct', pct + '%'));
      if (/^(sat|est)/.test(exam.id)) {
        var scaled = Math.round((800 * score) / qs.length / 10) * 10;
        sc.appendChild(el('div', 'mx-score-scaled', scaled + ' / 800'));
        sec.appendChild(el('p', 'mx-hint', 'Estimated score out of 800, from a raw score of ' + score + ' of ' + qs.length + '. It is an estimate, not an official score.'));
      }
      sec.appendChild(sc);
      sec.appendChild(el('p', 'mx-hint', 'Review each question below. Send your score to MR Ibrahim on WhatsApp to book your class.'));
      var acts = el('div', 'mx-actions');
      var wa = el('a', 'btn', 'Send my score on WhatsApp');
      wa.href = WA_URL; wa.target = '_blank'; wa.rel = 'noreferrer';
      var fb = el('a', 'btn btn-secondary', 'Follow on Facebook');
      fb.href = FB_URL; fb.target = '_blank'; fb.rel = 'noreferrer';
      var yt = el('a', 'btn btn-secondary', 'Watch on YouTube');
      yt.href = YT_URL; yt.target = '_blank'; yt.rel = 'noreferrer';
    var tt = el('a', 'btn btn-secondary', 'Follow on TikTok');
    tt.href = TT_URL; tt.target = '_blank'; tt.rel = 'noreferrer';
      var back = el('button', 'btn btn-secondary', 'Back to my answers');
      back.type = 'button';
      back.addEventListener('click', function () { graded[exam.id] = false; confirming = false; render(); });
      var all = el('a', 'btn btn-secondary', 'All exams');
      all.href = '#/';
      var yt = el('a', 'btn btn-secondary', 'Watch on YouTube');
    yt.href = YT_URL; yt.target = '_blank'; yt.rel = 'noreferrer';
    var tt = el('a', 'btn btn-secondary', 'Follow on TikTok');
    tt.href = TT_URL; tt.target = '_blank'; tt.rel = 'noreferrer';
    acts.appendChild(wa); acts.appendChild(fb); acts.appendChild(yt); acts.appendChild(tt); acts.appendChild(back); acts.appendChild(all);
      sec.appendChild(acts);
      root.appendChild(sec);

      var rev = el('section', 'mx-section');
      rev.appendChild(el('h2', null, 'Question review'));
      qs.forEach(function (q) {
        var a = (st[q.n] || '').trim();
        var ok = a !== '' && (q.input ? correctText(q, a) : a === q.answer);
        var box = el('div', 'mx-q mx-review ' + (ok ? 'mx-ok' : 'mx-bad'));
        var head = el('div', 'mx-qhead');
        head.appendChild(el('span', 'mx-qnum', 'Question ' + q.n));
        head.appendChild(el('span', 'mx-verdict ' + (ok ? 'ok' : 'bad'), a === '' ? 'Skipped' : ok ? 'Correct' : 'Wrong'));
        box.appendChild(head);
        var qt = el('div', 'mx-qtext'); qt.appendChild(mathSpan(q.text)); box.appendChild(qt);
        if (q.fig) { var im = el('img', 'mx-fig'); im.src = 'photos/' + q.fig; im.alt = 'Question figure'; box.appendChild(im); }
        if (q.table) box.appendChild(tableEl(q.table));
        if (q.choices) {
          var ul = el('ul', 'mx-choices');
          q.choices.forEach(function (c, i) {
            var L = letters(q)[i];
            var cls = L === q.answer ? 'mx-c-right' : L === a ? 'mx-c-wrong' : '';
            var li = el('li', cls);
            var b = document.createElement('b'); b.textContent = L + '. ';
            li.appendChild(b);
            li.appendChild(choiceContent(c));
            if (L === q.answer) li.appendChild(document.createTextNode(' ✓'));
            else if (L === a) li.appendChild(document.createTextNode(' ✗ (your answer)'));
            ul.appendChild(li);
          });
          box.appendChild(ul);
        }
        if (q.input) {
          var p = el('p', 'mx-ansline');
          p.appendChild(document.createTextNode('Correct answer: '));
          p.appendChild(el('b', null, q.answer));
          if (a !== '') p.appendChild(document.createTextNode(' — your answer: ' + a));
          box.appendChild(p);
        }
        if (q.explanation) {
          var ex = el('div', 'mx-expl'); ex.appendChild(el('b', null, 'Step-by-step solution'));
          q.explanation.split('\n').forEach(function (line) { var pp = el('p', null); pp.appendChild(mathSpan(line)); ex.appendChild(pp); });
          box.appendChild(ex);
        }
        rev.appendChild(box);
      });
      root.appendChild(rev);
      return root;
    }

    var sec2 = el('section', 'mx-section');
    sec2.appendChild(el('h2', null, exam.title));
    if (/^(sat-|est1-|est2-|act2-full)/.test(exam.id)) sec2.appendChild(refSheet());
    sec2.appendChild(el('p', 'mx-hint', exam.subtitle + '. About ' + exam.minutes + ' minutes. Answer every question, then submit once: you get your score and the full review immediately.'));
    sec2.appendChild(el('p', 'mx-hint', 'Keep this page open while you work. Your answers stay on this page only and are not saved on the device.'));
    if (exam.id.indexOf('act2-') !== 0) {
      var calcP = el('p', 'mx-calc');
      var calcA = el('a', 'btn btn-secondary', 'Calculator');
      calcA.href = 'https://www.desmos.com/calculator'; calcA.target = '_blank'; calcA.rel = 'noopener noreferrer';
      calcP.appendChild(calcA); sec2.appendChild(calcP);
    }
    var whoLine = el('p', 'mx-who');
    whoLine.appendChild(document.createTextNode('Solving as ' + who.name + '. '));
    var out = el('a', 'mx-who-link', 'Sign out');
    out.href = '#';
    out.addEventListener('click', function (ev) { ev.preventDefault(); signOut(); });
    whoLine.appendChild(out);
    sec2.appendChild(whoLine);

    qs.forEach(function (q) {
      var box = el('div', 'mx-q');
      var head = el('div', 'mx-qhead');
      head.appendChild(el('span', 'mx-qnum', 'Question ' + q.n));
      box.appendChild(head);
      var qt = el('div', 'mx-qtext'); qt.appendChild(mathSpan(q.text)); box.appendChild(qt);
      if (q.fig) { var im = el('img', 'mx-fig'); im.src = 'photos/' + q.fig; im.alt = 'Question figure'; box.appendChild(im); }
      if (q.table) box.appendChild(tableEl(q.table));
      if (q.choices) {
        var grid = el('div', 'mx-choice-grid');
        grid.setAttribute('role', 'radiogroup');
        grid.setAttribute('aria-label', 'Question ' + q.n);
        q.choices.forEach(function (c, i) {
          var L = letters(q)[i];
          var btn = el('button', 'mx-choice' + (st[q.n] === L ? ' is-sel' : ''));
          btn.type = 'button';
          var b = document.createElement('b'); b.textContent = L;
          btn.appendChild(b);
          btn.appendChild(document.createTextNode(' '));
          btn.appendChild(choiceContent(c));
          btn.addEventListener('click', function () { st[q.n] = L; render(); });
          grid.appendChild(btn);
        });
        box.appendChild(grid);
      }
      if (q.input) {
        var inp = el('input', 'mx-input');
        inp.type = 'text'; inp.placeholder = 'Type your answer';
        inp.value = st[q.n] || '';
        inp.setAttribute('aria-label', 'Question ' + q.n + ' answer');
        inp.addEventListener('input', function () { st[q.n] = inp.value; });
        inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') ev.preventDefault(); });
        box.appendChild(inp);
      }
      sec2.appendChild(box);
    });

    var answered = qs.filter(function (q) { return (st[q.n] || '').trim() !== ''; }).length;
    var acts2 = el('div', 'mx-actions');
    var submit = el('button', 'btn', confirming ? 'Sure? Tap again to submit (' + answered + '/' + qs.length + ' answered)' : 'Submit and get my score');
    submit.type = 'button';
    submit.addEventListener('click', function () {
      if (!confirming) { confirming = true; render(); }
      else {
        graded[exam.id] = true; confirming = false;
        var finalScore = qs.filter(function (q) {
          var a = (st[q.n] || '').trim();
          if (!a) return false;
          return q.input ? correctText(q, a) : a === q.answer;
        }).length;
        postForm('exam-finish', {
          student: who.name, phone: who.phone, exam: exam.title,
          score: finalScore + ' / ' + qs.length,
          pct: Math.round((100 * finalScore) / qs.length) + '%'
        });
        notify('A student finished: ' + exam.title + ' (' + exam.subtitle + ')');
        record(who, 'finished', exam.title + ' (' + exam.subtitle + ')', finalScore + '/' + qs.length);
        render(); window.scrollTo(0, 0);
      }
    });
    var all2 = el('a', 'btn btn-secondary', 'All exams');
    all2.href = '#/';
    acts2.appendChild(submit); acts2.appendChild(all2);
    sec2.appendChild(acts2);
    root.appendChild(sec2);
    return root;
  }

  function render() {
    var app = document.getElementById('app');
    app.textContent = '';
    var hash = location.hash || '#/';
    var m = hash.match(/^#\/exam\/([\w-]+)/);
    var exam = m && EXAMS.find(function (e) { return e.id === m[1]; });
    var page = exam ? examPage(exam) : homePage();
    app.appendChild(page);
    document.title = exam ? exam.title + ' - MR / Ibrahim Ragab' : 'MR / Ibrahim Ragab - Math Exams';
  }

  window.addEventListener('hashchange', function () { confirming = false; render(); window.scrollTo(0, 0); });
  render();
})();
