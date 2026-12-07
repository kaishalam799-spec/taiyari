/* Taiyari: daily exam prep app. No server, no tracking: progress lives in this phone's localStorage. */
"use strict";
(() => {
  const KEY = "taiyari.v1";
  const THEMES = [
    ["liquid", "Liquid Glass", "linear-gradient(135deg,#7b5cff,#ff6b9a,#2ad1c9)"],
    ["glass", "Glassmorphism", "linear-gradient(135deg,#0b1020,#2563eb,#9333ea)"],
    ["neu", "Neumorphism", "linear-gradient(135deg,#e4e8ee,#c3c8d1)"],
    ["clay", "Claymorphism", "linear-gradient(135deg,#fde7f3,#e4f0ff)"],
    ["skeuo", "Skeuomorphism", "linear-gradient(135deg,#6b4a32,#efe6d2)"],
    ["brutal", "Brutalism", "linear-gradient(135deg,#fff36b 50%,#000 50%)"],
    ["minimal", "Minimalism", "linear-gradient(135deg,#fff,#eee)"],
    ["maximal", "Maximalism", "repeating-linear-gradient(45deg,#ff0080 0 8px,#7928ca 8px 16px,#ffe600 16px 24px)"],
    ["bento", "Bento Grid", "linear-gradient(135deg,#f2f2f7,#0a84ff)"],
    ["spatial", "Spatial UI", "linear-gradient(135deg,#07080d,#64d2ff)"],
  ];
  const TIPS = [
    "Read the concept, then close the app and explain it aloud in 1 minute.",
    "Hide each diagram, draw it on paper, then reveal and compare. Diagrams carry marks.",
    "Solve the numerical yourself before reading the steps.",
    "Take the quiz. Every wrong answer goes to your Weak list for later revision.",
    "Write one long answer by hand, against the clock (7 marks ≈ 12 minutes).",
  ];

  // ---------- state ----------
  const today = () => ymd(new Date());
  function ymd(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function parseDay(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 86400000); }
  const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

  function loadState() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { s = {}; }
    if (typeof s !== "object" || Array.isArray(s)) s = {};
    return {
      start: isDate(s.start) ? s.start : today(),
      exam: isDate(s.exam) ? s.exam : "2027-01-12",
      theme: THEMES.some(t => t[0] === s.theme) ? s.theme : "liquid",
      fs: [14, 15, 16, 17, 18, 20].includes(s.fs) ? s.fs : 16,
      done: obj(s.done), quiz: obj(s.quiz), drill: obj(s.drill), act: obj(s.act),
      weak: Array.isArray(s.weak) ? s.weak.filter(w => w && typeof w.id === "string" && Number.isInteger(w.q)).slice(0, 500) : [],
    };
  }
  function obj(o) { return o && typeof o === "object" && !Array.isArray(o) ? o : {}; }
  let S = loadState();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Could not save progress (storage full?)"); } }
  function touch() { S.act[today()] = 1; save(); }
  function applyLook() {
    document.documentElement.dataset.theme = S.theme;
    document.documentElement.style.setProperty("--fs", S.fs + "px");
  }
  applyLook();

  // ---------- data ----------
  let INDEX = null, PLAN = null;
  const SUBJ = {};          // code -> array of lessons
  const BYID = {};          // id -> index entry
  async function getJSON(url) {
    const r = await fetch(url, { credentials: "same-origin" });
    if (!r.ok) throw new Error(url + ": " + r.status);
    return r.json();
  }
  async function subject(code) {
    if (!SUBJ[code]) SUBJ[code] = await getJSON("data/" + code + ".json");
    return SUBJ[code];
  }
  async function lesson(id) { const e = BYID[id]; const arr = await subject(e.s); return arr.find(l => l.id === id); }
  async function allSubjects() { await Promise.all(Object.keys(INDEX.subjects).map(subject)); }

  // ---------- DOM helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const view = $("#view");
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "html") e.innerHTML = v;            // only for build-time escaped content
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  const trusted = (s) => { const t = document.createElement("template"); t.innerHTML = s; return t.content; };
  function toast(msg) {
    const t = h("div", { class: "toast", role: "status" }, msg);
    document.body.append(t); setTimeout(() => t.remove(), 2200);
  }
  function setTitle(t, back) {
    $("#title").textContent = t;
    $("#back").hidden = !back;
    document.title = t + " · Taiyari";
  }
  const subjPill = (code) => h("span", { class: "pill s subj-" + code }, code === "ALL" ? "ALL" : INDEX.subjects[code].short);
  const plainTitle = (t) => trusted(t).textContent;

  // ---------- progress ----------
  const lessonDays = () => PLAN.days.filter(d => d.lessons);
  const totalDays = () => PLAN.days.length;
  function currentDay() { return Math.min(Math.max(daysBetween(S.start, today()) + 1, 1), totalDays()); }
  function dayDone(d) { return d.lessons ? d.lessons.every(id => S.done[id]) : !!S.done["rev-" + d.d]; }
  function subjectProgress(code) {
    const ls = INDEX.lessons.filter(l => l.s === code);
    return { n: ls.length, done: ls.filter(l => S.done[l.id]).length };
  }
  function streak() {
    let n = 0; const d = new Date();
    if (!S.act[ymd(d)]) d.setDate(d.getDate() - 1);
    while (S.act[ymd(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function planDayOf(id) { const d = PLAN.days.find(x => x.lessons && x.lessons.includes(id)); return d ? d.d : null; }
  function nextInPlan(id) {
    const order = lessonDays().flatMap(d => d.lessons);
    const i = order.indexOf(id);
    return order.slice(i + 1).find(x => !S.done[x]) || null;
  }

  // ---------- views ----------
  async function vToday() {
    setTitle("Taiyari · EE 5th Sem");
    const cd = currentDay();
    const day = PLAN.days[cd - 1];
    const left = daysBetween(today(), S.exam);
    const all = INDEX.lessons.length, done = INDEX.lessons.filter(l => S.done[l.id]).length;
    const pending = lessonDays().filter(d => d.d < cd).flatMap(d => d.lessons).filter(id => !S.done[id]);
    const g = h("div", { class: "bento" });

    const todayCard = h("section", { class: "card wide full" },
      h("div", { class: "kicker" }, "Day " + cd + " of " + totalDays() + (day.rev ? " · revision" : "")),
      h("h2", null, day.rev ? day.title : "Today's lessons"));
    if (day.lessons) {
      for (const id of day.lessons) todayCard.append(lessonLink(id));
    } else {
      todayCard.append(h("ul", null, day.tasks.map(t => h("li", null, t))));
      todayCard.append(revButtons(day));
    }
    if (installEvt && !isStandalone()) g.append(installCard());
    g.append(todayCard);

    g.append(h("section", { class: "card" }, h("div", { class: "kicker" }, "Exam in"),
      h("div", { class: "big" }, left >= 0 ? left : 0), h("div", { class: "muted" }, left === 1 ? "day" : "days · " + S.exam)));
    const pct = Math.round(100 * done / all);
    const ring = h("div", { class: "ring" }, h("span", null, pct + "%")); ring.style.setProperty("--p", pct);
    g.append(h("section", { class: "card" }, h("div", { class: "kicker" }, "Syllabus done"), h("div", { class: "row" }, ring, h("div", { class: "muted" }, done + "/" + all + " lessons"))));
    g.append(h("section", { class: "card" }, h("div", { class: "kicker" }, "Streak"), h("div", { class: "big" }, streak() + "🔥"), h("div", { class: "muted" }, "days in a row")));
    g.append(h("a", { class: "card tile", href: "#/revise" }, h("div", { class: "kicker" }, "Weak list"), h("div", { class: "big" }, S.weak.length), h("div", { class: "muted" }, "questions to re-try →")));

    if (pending.length) {
      const c = h("section", { class: "card wide full" }, h("div", { class: "kicker" }, "Catch up"), h("h2", null, pending.length + " lesson" + (pending.length > 1 ? "s" : "") + " pending from earlier days"));
      pending.slice(0, 4).forEach(id => c.append(lessonLink(id)));
      g.append(c);
    }

    const subs = h("section", { class: "card wide full" }, h("div", { class: "kicker" }, "Subjects"));
    for (const code of Object.keys(INDEX.subjects)) {
      const p = subjectProgress(code); const bar = h("b"); bar.style.width = (100 * p.done / p.n) + "%";
      subs.append(h("a", { class: "lessonlink subj-" + code, href: "#/subject/" + code, style: null },
        h("span", { class: "dot" }), h("span", { class: "t" }, INDEX.subjects[code].name, h("div", { class: "bar" }, bar)), h("span", { class: "muted" }, p.done + "/" + p.n)));
    }
    g.append(subs);

    const cal = h("div", { class: "daygrid" });
    for (const d of PLAN.days) {
      cal.append(h("a", { href: "#/day/" + d.d, class: [dayDone(d) ? "done" : "", d.d === cd ? "today" : "", d.rev ? "rev" : ""].join(" "), "aria-label": "Day " + d.d }, d.rev ? "R" + (d.d - lessonDays().length) : d.d));
    }
    g.append(h("section", { class: "card wide full" }, h("div", { class: "row between" }, h("div", { class: "kicker" }, "35-day plan"), h("span", { class: "muted" }, "R = revision day")), cal));

    g.append(h("section", { class: "card wide full" }, h("div", { class: "kicker" }, "How to study each lesson"), h("ol", null, TIPS.map(t => h("li", null, t)))));
    view.replaceChildren(g);
  }

  function lessonLink(id) {
    const e = BYID[id];
    return h("a", { class: "lessonlink subj-" + e.s + (S.done[id] ? " done" : ""), href: "#/lesson/" + id },
      h("span", { class: "dot" }), h("span", { class: "t" }, plainTitle(e.t)), S.done[id] ? h("span", { class: "check" }, "✓") : subjPill(e.s));
  }

  function revButtons(day) {
    const code = day.rev;
    const n = code === "ALL" ? 30 : 20;
    const b = h("div", { class: "btns" },
      h("a", { class: "btn primary", href: "#/quiz/" + code + "/" + n }, "Quiz " + n),
      h("a", { class: "btn", href: "#/diagrams/" + (code === "ALL" ? "" : code) + "?drill" }, "Diagram drill"),
      h("a", { class: "btn", href: "#/formulas/" + (code === "ALL" ? "EE501" : code) }, "Formula sheet"),
      h("a", { class: "btn", href: "#/questions/" + (code === "ALL" ? "EE501" : code) }, "Long questions"));
    if (code === "EE504A") b.append(h("a", { class: "btn", href: "#/formulas/EE506" }, "MATLAB sheet"));
    const done = !!S.done["rev-" + day.d];
    b.append(h("button", { class: "btn " + (done ? "good" : ""), onclick: () => { S.done["rev-" + day.d] = done ? undefined : Date.now(); if (done) delete S.done["rev-" + day.d]; touch(); route(); } }, done ? "✓ Revision done" : "Mark revision done"));
    return b;
  }

  function vDay(n) {
    const d = PLAN.days[n - 1];
    if (!d) return vNotFound();
    setTitle("Day " + n, true);
    const c = h("section", { class: "card" }, h("div", { class: "kicker" }, ymd(addDays(parseDay(S.start), n - 1))), h("h2", null, d.rev ? d.title : "Lessons"));
    if (d.lessons) d.lessons.forEach(id => c.append(lessonLink(id)));
    else { c.append(h("ul", null, d.tasks.map(t => h("li", null, t)))); c.append(revButtons(d)); }
    view.replaceChildren(h("div", { class: "stack" }, c));
  }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

  function vSubjects() {
    setTitle("Subjects");
    const g = h("div", { class: "bento" });
    for (const [code, s] of Object.entries(INDEX.subjects)) {
      const p = subjectProgress(code); const ring = h("div", { class: "ring" }, h("span", null, Math.round(100 * p.done / p.n) + "%"));
      ring.style.setProperty("--p", Math.round(100 * p.done / p.n));
      g.append(h("a", { class: "card tile wide subj-" + code, href: "#/subject/" + code },
        h("div", { class: "row between" }, h("div", null, h("div", { class: "kicker" }, code), h("h2", null, s.name), h("div", { class: "muted" }, p.done + " of " + p.n + " lessons")), ring)));
    }
    view.replaceChildren(g);
  }

  function vSubject(code) {
    const s = INDEX.subjects[code]; if (!s) return vNotFound();
    setTitle(s.name, true);
    const wrap = h("div", { class: "stack subj-" + code });
    wrap.append(h("div", { class: "btns" },
      h("a", { class: "btn", href: "#/formulas/" + code }, "Formula sheet"),
      h("a", { class: "btn", href: "#/diagrams/" + code }, "Diagrams"),
      h("a", { class: "btn", href: "#/questions/" + code }, "Long questions"),
      h("a", { class: "btn primary", href: "#/quiz/" + code + "/15" }, "Quiz 15")));
    const units = [...new Set(INDEX.lessons.filter(l => l.s === code).map(l => l.u))];
    for (const u of units) {
      const c = h("section", { class: "card" }, h("h2", null, code === "EE506" ? "Part " + u : "Unit " + u));
      INDEX.lessons.filter(l => l.s === code && l.u === u).forEach(l => c.append(lessonLink(l.id)));
      wrap.append(c);
    }
    view.replaceChildren(wrap);
  }

  async function vLesson(id) {
    if (!BYID[id]) return vNotFound();
    const L = await lesson(id);
    setTitle(plainTitle(L.t), true);
    const wrap = h("article", { class: "stack subj-" + L.s });
    const day = planDayOf(id);
    wrap.append(h("section", { class: "card" },
      h("div", { class: "row" }, subjPill(L.s), h("span", { class: "muted" }, (L.s === "EE506" ? "Part " : "Unit ") + L.u + (day ? " · Day " + day : ""))),
      h("h2", { html: L.t }), h("p", { class: "hook", html: L.hook })));
    L.b.forEach((b, bi) => wrap.append(block(b, L, bi)));
    const done = !!S.done[id];
    const next = nextInPlan(id);
    wrap.append(h("section", { class: "card" }, h("div", { class: "btns" },
      h("button", { class: "btn " + (done ? "good" : "primary"), onclick: () => {
        if (S.done[id]) delete S.done[id]; else S.done[id] = Date.now();
        touch(); toast(S.done[id] ? "Lesson marked done ✓" : "Marked not done"); route();
      } }, done ? "✓ Done (tap to undo)" : "Mark lesson done"),
      next ? h("a", { class: "btn", href: "#/lesson/" + next }, "Next lesson →") : null,
      h("a", { class: "btn", href: "#/today" }, "Today"))));
    view.replaceChildren(wrap);
    view.focus();
  }

  function block(b, L, bi) {
    switch (b.k) {
      case "text": return h("section", { class: "card sec" }, h("h2", null, b.h), trusted(b.html));
      case "formulas": return h("section", { class: "card sec" }, h("h2", null, "Formulas"),
        h("div", { class: "fx" }, b.items.map(([f, m]) => h("div", null, h("div", { class: "f", html: f }), m ? h("div", { class: "m", html: m }) : null))));
      case "diagram": return diagramCard(b, L.id + ":" + bi, false);
      case "answer": return h("section", { class: "card sec ans" }, h("div", { class: "kicker" }, "Exam answer"), h("h2", { html: b.q }), trusted(b.html));
      case "num": return h("section", { class: "card sec" }, h("h2", null, "Solved numericals"),
        b.items.map(n => { const qa = h("div", { class: "qa" }, h("div", { class: "q", html: "Q. " + n.q }),
          h("button", { class: "btn small", onclick: () => qa.classList.toggle("open") }, "Show / hide solution"),
          h("ol", { class: "steps a" }, n.s.map(s => h("li", { html: s })))); return qa; }));
      case "quiz": return quizCard(b.items.map((q, i) => ({ id: L.id, i, q })), "Quick quiz");
      case "qs": return h("section", { class: "card sec" }, h("h2", null, "Likely exam questions"),
        b.items.map(q => { const qa = h("div", { class: "qa" }, h("div", { class: "q" }, q.m ? h("span", { class: "pill marks" }, q.m + " marks") : null, trusted(q.q)),
          h("button", { class: "btn small", onclick: () => qa.classList.toggle("open") }, "Answer outline"), h("div", { class: "a", html: q.a })); return qa; }));
    }
    return h("div");
  }

  function diagramCard(b, key, drill) {
    const dg = h("div", { class: "dg" + (drill ? " hide" : ""), role: "img", "aria-label": plainTitle(b.h) });
    dg.append(trusted(b.svg));
    const grade = h("div", { class: "btns" });
    const mark = (v) => { S.drill[key] = v; touch(); grade.replaceChildren(h("span", { class: "muted" }, v === "ok" ? "Nice, marked as known ✓" : "Added to practise again ↻")); };
    const reveal = h("button", { class: "btn small", onclick: () => {
      dg.classList.toggle("hide");
      if (!dg.classList.contains("hide") && drill) grade.replaceChildren(
        h("button", { class: "btn small good", onclick: () => mark("ok") }, "I drew it right"),
        h("button", { class: "btn small", onclick: () => mark("again") }, "Practise again"));
    } }, drill ? "Reveal" : "Hide & practise");
    return h("section", { class: "card sec" }, h("h2", { html: "✎ " + b.h }), dg, b.tip ? h("div", { class: "tip", html: "<b>How to draw:</b> " + b.tip }) : null,
      h("div", { class: "btns" }, reveal), grade);
  }

  function quizCard(items, title) {
    const c = h("section", { class: "card quiz" }, h("h2", null, title));
    let score = 0, answered = 0;
    const sc = h("div", { class: "muted" }, "");
    items.forEach(({ id, i, q }, n) => {
      const it = h("div", { class: "item" }, h("div", { class: "qn", html: (n + 1) + ". " + q.q }));
      const why = h("div", { class: "why", html: q.x || "" }); why.hidden = true;
      const opts = q.o.map((o, oi) => h("button", { class: "opt", html: o, onclick: () => {
        if (it.dataset.done) return; it.dataset.done = "1"; answered++;
        const ok = oi === q.a; if (ok) score++;
        opts[q.a].classList.add("right"); if (!ok) opts[oi].classList.add("wrong");
        why.hidden = !q.x;
        record(id, i, ok);
        sc.textContent = "Score: " + score + " / " + answered + (answered === items.length ? (score === items.length ? " 🎉 perfect" : " · wrong ones saved to Weak list") : "");
      } }));
      it.append(...opts, why); c.append(it);
    });
    c.append(sc);
    return c;
  }
  function record(id, i, ok) {
    S.quiz[id + ":" + i] = ok ? 1 : 0;
    const w = S.weak.findIndex(x => x.id === id && x.q === i);
    if (!ok && w < 0) S.weak.push({ id, q: i });
    if (ok && w >= 0) S.weak.splice(w, 1);
    touch();
  }

  async function vQuiz(scope, n) {
    n = Math.min(Math.max(parseInt(n, 10) || 10, 5), 40);
    await allSubjects();
    let pool = [];
    const add = (L) => L.b.filter(b => b.k === "quiz").forEach(b => b.items.forEach((q, i) => pool.push({ id: L.id, i, q })));
    if (scope === "weak") {
      for (const w of S.weak) { const L = (SUBJ[BYID[w.id]?.s] || []).find(l => l.id === w.id); const q = L && L.b.filter(b => b.k === "quiz").flatMap(b => b.items)[w.q]; if (q) pool.push({ id: w.id, i: w.q, q }); }
    } else {
      const codes = scope === "ALL" ? Object.keys(SUBJ) : [scope];
      const lessons = codes.flatMap(c => SUBJ[c] || []);
      const doneOnes = lessons.filter(l => S.done[l.id]);
      (doneOnes.length >= 3 ? doneOnes : lessons).forEach(add);
    }
    setTitle(scope === "weak" ? "Weak list quiz" : "Quiz · " + (scope === "ALL" ? "all subjects" : INDEX.subjects[scope]?.short || scope), true);
    if (!pool.length) { view.replaceChildren(h("section", { class: "card" }, h("h2", null, "Nothing here yet"), h("p", null, "Your Weak list is empty. Questions you get wrong will appear here."))); return; }
    for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
    pool = pool.slice(0, n);
    view.replaceChildren(h("div", { class: "stack" }, quizCard(pool, pool.length + " questions"),
      h("div", { class: "btns" }, h("button", { class: "btn primary", onclick: () => route() }, "New set"))));
  }

  async function vDiagrams(code, drill) {
    setTitle(drill ? "Diagram drill" : "Diagrams", false);
    await allSubjects();
    const codes = code ? [code] : Object.keys(INDEX.subjects);
    const chips = h("div", { class: "btns" },
      h("a", { class: "btn small" + (!code ? " primary" : ""), href: "#/diagrams/" + (drill ? "?drill" : "") }, "All"),
      Object.keys(INDEX.subjects).map(c => h("a", { class: "btn small" + (c === code ? " primary" : ""), href: "#/diagrams/" + c + (drill ? "?drill" : "") }, INDEX.subjects[c].short)),
      h("a", { class: "btn small", href: "#/diagrams/" + (code || "") + (drill ? "" : "?drill") }, drill ? "Show all" : "Drill mode"),
      drill ? h("a", { class: "btn small", href: "#/diagrams/" + (code || "") + "?again" }, "Only 'practise again'") : null);
    const wrap = h("div", { class: "stack" }, h("section", { class: "card" }, h("p", { class: "muted" }, drill ? "Each diagram is hidden. Draw it on paper, tap Reveal, then mark how you did." : "All diagrams you may need to draw in the exam, subject by subject."), chips));
    const onlyAgain = location.hash.includes("?again");
    for (const c of codes) {
      for (const L of SUBJ[c]) {
        L.b.forEach((b, bi) => {
          if (b.k !== "diagram") return;
          const key = L.id + ":" + bi;
          if (onlyAgain && S.drill[key] !== "again") return;
          const card = diagramCard(b, key, drill || onlyAgain);
          card.prepend(h("a", { class: "muted", href: "#/lesson/" + L.id }, (INDEX.subjects[c].short) + " · " + plainTitle(L.t)));
          wrap.append(card);
        });
      }
    }
    view.replaceChildren(wrap);
  }

  function vRevise() {
    setTitle("Revise");
    const g = h("div", { class: "bento" });
    g.append(h("a", { class: "card tile wide", href: "#/quiz/ALL/15" }, h("div", { class: "kicker" }, "Mixed quiz"), h("h2", null, "15 questions from lessons you've finished"), h("div", { class: "muted" }, "New random set each time")));
    g.append(h("a", { class: "card tile wide", href: "#/quiz/weak/20" }, h("div", { class: "kicker" }, "Weak list"), h("h2", null, S.weak.length + " questions you got wrong"), h("div", { class: "muted" }, "Answer right once to clear them")));
    g.append(h("a", { class: "card tile wide", href: "#/diagrams/?drill" }, h("div", { class: "kicker" }, "Diagram drill"), h("h2", null, "Draw from memory"), h("div", { class: "muted" }, Object.values(S.drill).filter(v => v === "again").length + " marked 'practise again'")));
    const fs = h("section", { class: "card wide" }, h("div", { class: "kicker" }, "Formula sheets"), h("div", { class: "btns" }, Object.keys(INDEX.subjects).map(c => h("a", { class: "btn small", href: "#/formulas/" + c }, INDEX.subjects[c].short))));
    const qs = h("section", { class: "card wide" }, h("div", { class: "kicker" }, "Long-question bank"), h("div", { class: "btns" }, Object.keys(INDEX.subjects).map(c => h("a", { class: "btn small", href: "#/questions/" + c }, INDEX.subjects[c].short))));
    const sq = h("section", { class: "card wide full" }, h("div", { class: "kicker" }, "Subject quiz"), h("div", { class: "btns" }, Object.keys(INDEX.subjects).map(c => h("a", { class: "btn small", href: "#/quiz/" + c + "/15" }, INDEX.subjects[c].short + " · 15"))));
    g.append(fs, qs, sq);
    view.replaceChildren(g);
  }

  async function vFormulas(code) {
    const s = INDEX.subjects[code]; if (!s) return vNotFound();
    setTitle("Formulas · " + s.short, true);
    const arr = await subject(code);
    const wrap = h("div", { class: "stack subj-" + code }, h("div", { class: "btns" }, h("button", { class: "btn small", onclick: () => window.print() }, "Print / save PDF")));
    for (const L of arr) {
      const f = L.b.filter(b => b.k === "formulas").flatMap(b => b.items);
      if (!f.length) continue;
      wrap.append(h("section", { class: "card sec" }, h("h3", null, h("a", { href: "#/lesson/" + L.id, html: L.t })),
        h("div", { class: "fx" }, f.map(([a, m]) => h("div", null, h("div", { class: "f", html: a }), m ? h("div", { class: "m", html: m }) : null)))));
    }
    view.replaceChildren(wrap);
  }

  async function vQuestions(code) {
    const s = INDEX.subjects[code]; if (!s) return vNotFound();
    setTitle("Questions · " + s.short, true);
    const arr = await subject(code);
    const wrap = h("div", { class: "stack subj-" + code }, h("section", { class: "card" }, h("p", { class: "muted" }, "Try writing each answer before opening the outline. 7 marks ≈ 12 minutes of writing.")));
    for (const L of arr) {
      const qs = L.b.filter(b => b.k === "qs").flatMap(b => b.items);
      wrap.append(h("section", { class: "card sec" }, h("h3", null, h("a", { href: "#/lesson/" + L.id, html: L.t })),
        qs.map(q => { const qa = h("div", { class: "qa" }, h("div", { class: "q" }, q.m ? h("span", { class: "pill marks" }, q.m + " marks") : null, trusted(q.q)),
          h("button", { class: "btn small", onclick: () => qa.classList.toggle("open") }, "Answer outline"), h("div", { class: "a", html: q.a })); return qa; })));
    }
    view.replaceChildren(wrap);
  }

  function vSettings() {
    setTitle("Style & settings");
    const themes = h("div", { class: "themes" }, THEMES.map(([id, name, sw]) => {
      const b = h("button", { "aria-pressed": String(S.theme === id), onclick: () => { S.theme = id; save(); applyLook(); vSettings(); } }, h("span", { class: "sw" }), name);
      b.firstChild.style.background = sw; return b;
    }));
    const fs = h("select", { onchange: (e) => { S.fs = Number(e.target.value); save(); applyLook(); } },
      [14, 15, 16, 17, 18, 20].map(v => h("option", { value: v, selected: S.fs === v }, v + " px")));
    const start = h("input", { type: "date", value: S.start, onchange: (e) => { if (isDate(e.target.value)) { S.start = e.target.value; save(); toast("Plan start updated"); } } });
    const exam = h("input", { type: "date", value: S.exam, onchange: (e) => { if (isDate(e.target.value)) { S.exam = e.target.value; save(); toast("Exam date updated"); } } });
    const file = h("input", { type: "file", accept: "application/json", hidden: true, onchange: importProgress });
    view.replaceChildren(h("div", { class: "stack" },
      installCard() || h("section", { class: "card" }, h("h2", null, "Share with friends"),
        h("p", { class: "muted" }, "Send your friends the install link. They don't need a GitHub account or any sign-in."),
        h("div", { class: "btns" }, h("button", { class: "btn primary", onclick: shareApp }, "Share Taiyari"))),
      h("section", { class: "card" }, h("h2", null, "Design style"), h("p", { class: "muted" }, "Pick the look you enjoy studying with. Your choice is saved on this phone."), themes),
      h("section", { class: "card" }, h("h2", null, "Reading"), h("label", { class: "field" }, "Text size", fs)),
      h("section", { class: "card" }, h("h2", null, "Plan"),
        h("label", { class: "field" }, "Day 1 of the plan", start),
        h("label", { class: "field" }, "First exam date", exam),
        h("p", { class: "muted" }, "35 days: 30 lesson days + 5 revision days. If you miss a day, the pending lessons show up on the Today screen.")),
      h("section", { class: "card" }, h("h2", null, "Progress backup"),
        h("p", { class: "muted" }, "Progress is stored only on this phone. Export a backup file before clearing browser data or changing phones."),
        h("div", { class: "btns" }, h("button", { class: "btn", onclick: exportProgress }, "Export backup"), h("button", { class: "btn", onclick: () => file.click() }, "Import backup"), file,
          h("button", { class: "btn", onclick: () => { if (confirm("Erase all progress on this phone?")) { localStorage.removeItem(KEY); S = loadState(); save(); applyLook(); route(); toast("Progress reset"); } } }, "Reset progress"))),
      h("section", { class: "card" }, h("h2", null, "About"),
        h("p", { class: "muted" }, "Taiyari: RGPV EE 5th semester (EE501, EE502, EE503-A, EE504-A, EE506). " + INDEX.lessons.length + " lessons, " +
          INDEX.lessons.reduce((a, l) => a + l.diagrams.length, 0) + " diagrams, " + INDEX.lessons.reduce((a, l) => a + l.nq, 0) + " quiz questions. Works offline once opened. No account, no ads, no tracking; nothing leaves your phone."))));
  }
  function exportProgress() {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: "application/json" });
    const a = h("a", { href: URL.createObjectURL(blob), download: "taiyari-progress-" + today() + ".json" });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function importProgress(e) {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 1_000_000) return toast("File too large");
    const r = new FileReader();
    r.onload = () => {
      try { const data = JSON.parse(r.result); localStorage.setItem(KEY, JSON.stringify(data)); S = loadState(); save(); applyLook(); toast("Progress imported"); route(); }
      catch (err) { toast("That file is not a Taiyari backup"); }
    };
    r.readAsText(f);
  }

  async function vSearch(q) {
    setTitle("Search", true);
    q = q.trim().toLowerCase();
    if (q.length < 2) { view.replaceChildren(h("p", { class: "muted" }, "Type at least 2 letters.")); return; }
    await allSubjects();
    const res = [];
    for (const L of Object.values(SUBJ).flat()) {
      const title = plainTitle(L.t);
      if (title.toLowerCase().includes(q)) res.push([L, "Lesson", title]);
      for (const b of L.b) {
        if (b.k === "diagram" && plainTitle(b.h).toLowerCase().includes(q)) res.push([L, "Diagram", plainTitle(b.h)]);
        if (b.k === "formulas") for (const [f, m] of b.items) { const t = plainTitle(f) + " " + plainTitle(m); if (t.toLowerCase().includes(q)) res.push([L, "Formula", t]); }
        if (b.k === "text" && plainTitle(b.html).toLowerCase().includes(q) && !res.some(r => r[0] === L && r[1] === "Mentioned in")) res.push([L, "Mentioned in", title]);
      }
    }
    view.replaceChildren(h("section", { class: "card search-r" }, h("h2", null, res.length + " results for “" + q + "”"),
      res.slice(0, 80).map(([L, kind, t]) => h("a", { href: "#/lesson/" + L.id, class: "subj-" + L.s }, subjPill(L.s), " ", h("b", null, kind + ": "), t))));
  }

  function vNotFound() { setTitle("Not found", true); view.replaceChildren(h("section", { class: "card" }, h("p", null, "That page doesn't exist."), h("a", { class: "btn", href: "#/today" }, "Go to Today"))); }

  // ---------- router ----------
  async function route() {
    const hash = location.hash || "#/today";
    const [path] = hash.slice(2).split("?");
    const parts = path.split("/").map(decodeURIComponent);
    const tab = { today: "today", day: "today", subjects: "subjects", subject: "subjects", lesson: "subjects", diagrams: "diagrams", revise: "revise", quiz: "revise", formulas: "revise", questions: "revise", settings: "settings" }[parts[0]] || "";
    document.querySelectorAll(".tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === tab));
    try {
      switch (parts[0]) {
        case "": case "today": await vToday(); break;
        case "day": vDay(parseInt(parts[1], 10)); break;
        case "subjects": vSubjects(); break;
        case "subject": vSubject(parts[1]); break;
        case "lesson": await vLesson(parts[1]); break;
        case "diagrams": await vDiagrams(parts[1] || "", hash.includes("?drill")); break;
        case "revise": vRevise(); break;
        case "quiz": await vQuiz(parts[1], parts[2]); break;
        case "formulas": await vFormulas(parts[1]); break;
        case "questions": await vQuestions(parts[1]); break;
        case "settings": vSettings(); break;
        case "search": await vSearch(parts.slice(1).join("/")); break;
        default: vNotFound();
      }
    } catch (e) {
      view.replaceChildren(h("section", { class: "card" }, h("h2", null, "Couldn't load this page"), h("p", { class: "muted" }, "You may be offline and this part hasn't been opened before. Connect once and try again."), h("button", { class: "btn", onclick: route }, "Retry")));
    }
    if (!location.hash.startsWith("#/lesson")) window.scrollTo(0, 0); else window.scrollTo(0, 0);
  }

  // ---------- install & share ----------
  let installEvt = null;
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; if (/^#\/(today|settings)?$/.test(location.hash || "#/today") || !location.hash) route(); });
  window.addEventListener("appinstalled", () => { installEvt = null; toast("Installed ✓ Find Taiyari on your home screen"); });
  async function doInstall() {
    if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; if (r.outcome !== "accepted") route(); }
    else location.href = "install.html";
  }
  const INSTALL_URL = new URL("install.html", location.href).href;
  async function shareApp() {
    const data = { title: "Taiyari · EE 5th Sem", text: "Free RGPV EE 5th sem study app. No sign-in needed, open and tap Install:", url: INSTALL_URL };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(INSTALL_URL); toast("Link copied: send it to your friends"); }
    catch (e) { prompt("Copy this link and send it to your friends:", INSTALL_URL); }
  }
  function installCard() {
    if (isStandalone()) return null;
    return h("section", { class: "card wide full" }, h("div", { class: "kicker" }, "Get the app"),
      h("p", { class: "muted" }, "Install Taiyari on your home screen. It's free, needs no account and works offline."),
      h("div", { class: "btns" }, h("button", { class: "btn primary", onclick: doInstall }, "⬇ Install app"), h("button", { class: "btn", onclick: shareApp }, "Share with friends")));
  }

  // ---------- boot ----------
  $("#back").addEventListener("click", () => history.length > 1 ? history.back() : (location.hash = "#/today"));
  $("#searchBtn").addEventListener("click", () => { const sb = $("#searchbar"); sb.hidden = !sb.hidden; if (!sb.hidden) $("#q").focus(); });
  let st;
  $("#q").addEventListener("input", (e) => { clearTimeout(st); st = setTimeout(() => { location.hash = "#/search/" + encodeURIComponent(e.target.value); }, 300); });
  window.addEventListener("hashchange", route);

  (async () => {
    try {
      [INDEX, PLAN] = await Promise.all([getJSON("data/index.json"), getJSON("data/plan.json")]);
      INDEX.lessons.forEach(l => { BYID[l.id] = l; });
      if (!localStorage.getItem(KEY)) save();   // remember Day 1 = first open
      route();
    } catch (e) {
      view.replaceChildren(h("section", { class: "card" }, h("h2", null, "Couldn't start"), h("p", null, "Check your internet connection for the first launch, then reopen the app.")));
    }
  })();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
