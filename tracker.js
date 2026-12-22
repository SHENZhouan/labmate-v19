/* ============================================================
   tracker.js · 模拟器学习埋点（零侵入）
   作用：被三个模拟器页面引入后，自动
     1) 在左上角注入「← 返回学习中心」按钮
     2) 记录每台仪器的开始 / 结束时间、累计学习时长，以及逐次学习会话（sessions）
     3) 记录各关卡（步骤）的完成情况与完成时间
     4) 移液器实战：记录是否完成、最高分（闯关与实战分开统计）
   数据直接写回网站同一套本地存储（ilc_data_v1），与 app.js 共用。
   ============================================================ */
(function () {
  var STORE_KEY = "ilc_data_v1";
  var USER_KEY = "ilc_current_user";

  /* ---- 1. 识别当前是哪台仪器（按 URL 判断） ---- */
  var path = (location.pathname || "").toLowerCase();
  var instId = null;
  if (path.indexOf("pipette") >= 0) instId = "pipette";
  else if (path.indexOf("t100") >= 0 || path.indexOf("pcr") >= 0) instId = "pcr";
  else if (path.indexOf("centrifuge") >= 0) instId = "centrifuge";
  if (!instId) return;

  /* ---- 1.5 访问会话校验：不是从登录页进入的（新标签页 / 直接输入地址 / 已退出），先回到登录页 ---- */
  function sessionActive() {
    try {
      return sessionStorage.getItem("ilc_session_active") === "1" && !!localStorage.getItem(USER_KEY);
    } catch (e) { return false; }
  }
  if (!sessionActive()) {
    try { sessionStorage.removeItem("ilc_session_active"); } catch (e) {}
    var loginHref = "login.html";
    try {
      var tsrc = (document.currentScript && document.currentScript.src) || "";
      if (!tsrc) {
        var tss = document.querySelectorAll('script[src*="tracker.js"]');
        if (tss.length) tsrc = tss[tss.length - 1].src;
      }
      if (tsrc) loginHref = new URL("login.html", tsrc).href;   /* tracker.js 位于站点根目录 */
    } catch (e) {}
    location.replace(loginHref);
    return;
  }

  /* ---- 2. 关卡标题（与模拟器内部一致） ---- */
  var LEVEL_TITLES = {
    pipette: ["装枪头", "调体积", "吸液", "排液", "退枪头", "收尾"],
    pcr: ["放入离心管", "合上盖子", "操作屏幕", "开盖", "取出离心管"],
    centrifuge: ["开盖", "放入第一支管", "放入对位第二支管", "合盖", "启动", "停机取管"]
  };
  var MAX_LEVEL = LEVEL_TITLES[instId].length;

  /* ---- 3. 左上角「返回学习中心」按钮（无论是否登录都显示） ----
     说明：全站返回入口已统一由 back-nav.js 注入 #ilc-back，页面里已有统一返回按钮时不再重复注入。 */
  (function injectBackButton() {
    function add() {
      if (document.getElementById("ilc-back-center")) return;
      if (document.getElementById("ilc-back")) return;
      var src = "";
      if (document.currentScript && document.currentScript.src) src = document.currentScript.src;
      else {
        var ss = document.querySelectorAll('script[src*="tracker.js"]');
        if (ss.length) src = ss[ss.length - 1].src;
      }
      var href = "呈现.html";
      try { if (src) href = new URL("呈现.html", src).href; } catch (e) {}

      var a = document.createElement("a");
      a.id = "ilc-back-center";
      a.href = href;
      a.textContent = "← 返回学习中心";
      a.title = "返回仪器学习中心";
      a.setAttribute("style", [
        "position:fixed", "top:12px", "left:12px", "z-index:2147483000",
        "display:inline-flex", "align-items:center", "gap:6px",
        "padding:7px 14px", "border-radius:999px",
        "background:rgba(255,255,255,.93)", "border:1px solid #cfe3d8",
        "color:#15805a", "font:600 13px/1.1 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif",
        "text-decoration:none", "box-shadow:0 4px 14px rgba(20,60,45,.16)",
        "backdrop-filter:blur(6px)", "cursor:pointer", "transition:all .18s"
      ].join(";"));
      a.addEventListener("mouseenter", function () {
        a.style.background = "#15805a"; a.style.color = "#fff"; a.style.borderColor = "#15805a";
        a.style.boxShadow = "0 6px 18px rgba(20,80,60,.28)";
      });
      a.addEventListener("mouseleave", function () {
        a.style.background = "rgba(255,255,255,.93)"; a.style.color = "#15805a";
        a.style.borderColor = "#cfe3d8"; a.style.boxShadow = "0 4px 14px rgba(20,60,45,.16)";
      });
      (document.body || document.documentElement).appendChild(a);
    }
    if (document.body) add();
    else document.addEventListener("DOMContentLoaded", add);
  })();

  /* ---- 4. 存储读写（与 app.js 同一 key / 结构） ---- */
  function nowISO() { return new Date().toISOString(); }
  function readUser() { try { return localStorage.getItem(USER_KEY) || ""; } catch (e) { return ""; } }
  function loadData() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || { students: {} }; }
    catch (e) { return { students: {} }; }
  }
  function saveData(d) { try { localStorage.setItem(STORE_KEY, JSON.stringify(d)); } catch (e) {} }

  var userName = readUser();
  if (!userName) return;   // 未登录则不记录，静默退出

  /* ---- 5. 会话开始：记录首次开始、最近活跃，并新增一条逐次会话 ---- */
  var SESSION_LIMIT = 100;   // 最多保留最近 100 条，避免长期使用撑大 localStorage

  /* 收尾上一条未结束的会话（把 end 补成给定时间），避免悬挂 */
  function closeOpenSession(inst, t) {
    if (!Array.isArray(inst.sessions)) return;
    for (var i = inst.sessions.length - 1; i >= 0; i--) {
      var se = inst.sessions[i];
      if (se && se.start && !se.end) { se.end = t; break; }
    }
  }

  function beginSession() {
    var d = loadData();
    if (!d.students[userName]) d.students[userName] = { createdAt: nowISO(), instruments: {} };
    var s = d.students[userName];
    if (!s.instruments[instId]) s.instruments[instId] = {};
    var inst = s.instruments[instId];
    var t = nowISO();
    if (!inst.startAt) inst.startAt = t;
    inst.lastSeenAt = t;
    if (!inst.levels || typeof inst.levels !== "object") inst.levels = {};
    if (!Array.isArray(inst.sessions)) inst.sessions = [];
    closeOpenSession(inst, t);                 // 切回前台 / 重复进入时，先收尾旧会话
    inst.sessions.push({ start: t, end: null });
    if (inst.sessions.length > SESSION_LIMIT) inst.sessions = inst.sessions.slice(-SESSION_LIMIT);
    /* 当前所在部分（学习 / 实战·测试）记录首次开始时间 */
    var p0 = ensurePart(inst, getMode());
    if (!p0.startAt) p0.startAt = t;
    saveData(d);
  }
  beginSession();

  /* ---- 5.5 参与数据：分「学习 / 实战·测试」记录开始时间、按钮点击与操作时间线 ----
     - 学习部分 learn：移液器闯关、PCR / 离心机 教程模式
     - 实战 / 测试部分 practice：移液器实战、PCR 任务与突发、离心机任务
     数据结构（按仪器、按用户隔离）：
       inst.parts[mode] = { startAt, clicks, buttons:{key:次数}, actions:[{t:毫秒时间戳,k:按钮键}], actCount }
       startAt：该用户第一次进入这一部分的开始时间（只记开始时间，不累计分部分时长）
       inst.clickLabels[key] = 首次见到的按钮显示名
     并以「相邻两次操作点击」的时间差，作为两步间反应时间的原始样本。 */
  function getMode() {
    try {
      if (instId === "pipette") {
        if (document.body.classList.contains("pp-mode")) return "practice";
        if (path.indexOf("practice") >= 0) return "practice";
        return "learn";
      }
      var m = (document.body.getAttribute("data-mode") || "").toLowerCase();
      if (m === "task" || m === "sos") return "practice";
      return "learn";
    } catch (e) { return "learn"; }
  }

  var CTRL_SEL = "button, a, [role='button'], input[type='button'], input[type='submit'], [onclick], .pr-step, .gear-action, .fpv-sos-zone";
  var ACTION_LIMIT = 400;   // 每部分只保留最近 400 次操作的原始时间样本

  function controlLabel(el) {
    var txt = cleanText(el.innerText || el.textContent || "");
    var aria = el.getAttribute("aria-label") || "";
    var title = el.getAttribute("title") || "";
    var label = el.getAttribute("data-label") || "";
    if (!label) {
      /* 图标按钮（文字只有 1~2 个符号）优先用无障碍标签 / 标题，文字按钮用按钮文字 */
      if (txt && txt.length > 2) label = txt;
      else label = aria || title || txt || el.id || el.tagName.toLowerCase();
    }
    if (label.length > 20) label = label.slice(0, 20) + "…";
    return label;
  }
  function controlKey(el) {
    if (el.id) return el.id;
    var base = el.getAttribute("aria-label") || el.getAttribute("title") || cleanText(el.textContent || "") || "?";
    return el.tagName.toLowerCase() + ":" + base.slice(0, 16);
  }
  function ensurePart(inst, mode) {
    if (!inst.parts || typeof inst.parts !== "object") inst.parts = {};
    var part = inst.parts[mode];
    if (!part) part = inst.parts[mode] = { startAt: null, clicks: 0, buttons: {}, actions: [], actCount: 0 };
    if (!part.buttons) part.buttons = {};
    if (!Array.isArray(part.actions)) part.actions = [];
    return part;
  }

  /* 全局点击监听（捕获阶段，先于模拟器自身逻辑，避免页面跳转导致漏记） */
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest(CTRL_SEL) : null;
    if (!el) return;
    if (el.id === "ilc-back-center" || (el.closest && el.closest("#ilc-back-center"))) return;
    try {
      var mode = getMode();
      var key = controlKey(el);
      var label = controlLabel(el);
      var d = loadData();
      var s = d.students[userName];
      if (!s) return;
      var inst = s.instruments[instId] || (s.instruments[instId] = {});
      var part = ensurePart(inst, mode);
      if (!part.startAt) part.startAt = nowISO();
      part.clicks = (part.clicks || 0) + 1;
      part.buttons[key] = (part.buttons[key] || 0) + 1;
      part.actions.push({ t: Date.now(), k: key });
      if (part.actions.length > ACTION_LIMIT) part.actions = part.actions.slice(-ACTION_LIMIT);
      part.actCount = (part.actCount || 0) + 1;
      if (!inst.clickLabels || typeof inst.clickLabels !== "object") inst.clickLabels = {};
      if (!inst.clickLabels[key]) inst.clickLabels[key] = label || key;
      saveData(d);
    } catch (err) {}
  }, true);

  /* ---- 6. 探测"当前已完成关卡数" ---- */
  function getCompletedCount() {
    try {
      if (instId === "pipette") {
        var raw = localStorage.getItem("pipette-trainer-6levels-v1::" + userName);
        var p = raw ? JSON.parse(raw) : null;
        var cleared = (p && Array.isArray(p.cleared)) ? p.cleared : [];
        return Math.min(MAX_LEVEL, cleared.length);
      }
      if (instId === "pcr") {
        if (document.querySelector("#complete.show")) return MAX_LEVEL;
        var ts = document.querySelector("#topStep");
        if (ts) {
          var m = ts.textContent.match(/(\d+)\s*\/\s*(\d+)/);
          if (m) return clamp(parseInt(m[1], 10) - 1);
        }
        return 0;
      }
      if (instId === "centrifuge") {
        var doneCard = document.querySelector("#doneCard");
        if (doneCard && doneCard.classList.contains("on")) return MAX_LEVEL;
        var sn = document.querySelector("#stepno");
        if (sn) {
          var mm = sn.textContent.match(/(\d+)\s*\/\s*(\d+)/);
          if (mm) return clamp(parseInt(mm[1], 10) - 1);
        }
        return 0;
      }
    } catch (e) {}
    return 0;
  }
  function clamp(n) {
    if (isNaN(n)) return 0;
    return Math.max(0, Math.min(MAX_LEVEL, n));
  }

  /* ---- 7. 移液器：闯关 + 实战 双维度完成判定 ----
     闯关完成 = 6 关全部 cleared；实战完成 = 实战复盘达到满分 6/6。
     done 只有在两者都完成时才为 true。 */
  function countLevels(inst) {
    return inst && inst.levels ? Object.keys(inst.levels).length : 0;
  }
  function recomputePipetteDone(inst) {
    var lvDone = countLevels(inst) >= 6;
    var prDone = !!(inst.practice && inst.practice.done);
    var nowDone = lvDone && prDone;
    if (nowDone && !inst.done) { inst.done = true; inst.doneAt = nowISO(); return true; }
    if (!nowDone && inst.done) { inst.done = false; inst.doneAt = null; return true; }
    return false;
  }

  /* ---- 8. 关卡完成：只增不减，幂等写入完成时间 ---- */
  var lastCount = -1;
  function persistLevels(count) {
    var d = loadData();
    var s = d.students[userName];
    if (!s) return;
    var inst = s.instruments[instId] || (s.instruments[instId] = {});
    if (!inst.levels || typeof inst.levels !== "object") inst.levels = {};
    var changed = false;
    for (var i = 1; i <= count; i++) {
      var key = String(i);
      if (!inst.levels[key]) {
        inst.levels[key] = { title: LEVEL_TITLES[instId][i - 1], doneAt: nowISO() };
        changed = true;
      }
    }
    if (instId === "pipette") {
      if (recomputePipetteDone(inst)) changed = true;
    } else if (count >= MAX_LEVEL && !inst.done) {
      inst.done = true; inst.doneAt = nowISO(); changed = true;
    }
    if (changed) saveData(d);
  }
  // Store the best submitted task result separately from learning progress.
  window.ilcPracticeResult = function (perfect) {
    var data = loadData();
    var student = data.students[userName];
    if (!student) return;
    var inst = student.instruments[instId] || (student.instruments[instId] = {});
    if (perfect === null) {
      if (inst.practiceRank == null && !inst.practice?.best && !inst.practice?.done) {
        inst.practiceRank = 0;
        saveData(data);
      }
      return;
    }
    var rank = perfect ? 3 : 2;
    if ((inst.practiceRank || 0) >= rank) return;
    inst.practiceRank = rank;
    saveData(data);
  };
  window.ilcLearningComplete = function () { persistLevels(MAX_LEVEL); };
  function tickLevels() {
    if (instId !== "pipette" && getMode() !== "learn") return;
    var c = getCompletedCount();
    if (c > lastCount) { persistLevels(c); lastCount = c; }
  }

  /* ---- 9. 移液器实战：探测复盘浮层分数 ---- */
  function tickPractice() {
    if (instId !== "pipette") return;
    var ov = document.querySelector("#practiceOverlay");
    var check = document.querySelector("#practiceCheck");
    if (!ov || !check) return;
    if (ov.classList.contains("hidden")) return;
    var m = (check.textContent || "").match(/(\d+)\s*\/\s*(\d+)/);
    if (!m) return;
    var score = parseInt(m[1], 10), total = parseInt(m[2], 10);
    if (isNaN(score) || !total) return;

    var d = loadData();
    var s = d.students[userName];
    if (!s) return;
    var inst = s.instruments[instId] || (s.instruments[instId] = {});
    var pr = inst.practice || (inst.practice = { best: 0, total: total, done: false, doneAt: null });
    var changed = pr.total !== total;
    if (score > (pr.best || 0)) { pr.best = score; changed = true; }
    pr.total = total;
    if (score >= total && !pr.done) { pr.done = true; pr.doneAt = nowISO(); changed = true; }
    if (recomputePipetteDone(inst)) changed = true;
    if (changed) saveData(d);
  }

  /* ---- 9.5 问题记录：从模拟器里自动提取"操作问题" ----
     统一写入 inst.issues = [{ at, source, step, title, detail, fix }]
     只在本次页面会话内去重，避免 800ms 轮询重复写入。 */
  var seenIssueSigs = {};

  function cleanText(t) {
    return String(t == null ? "" : t).replace(/\s+/g, " ").trim();
  }
  function issueSig(it) {
    return (it.source || "") + "|" + (it.step || "") + "|" + (it.title || "") + "|" + (it.detail || "");
  }
  function pushIssues(list) {
    if (!list || !list.length) return;
    var fresh = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || !it.title) continue;
      var sig = issueSig(it);
      if (seenIssueSigs[sig]) continue;
      seenIssueSigs[sig] = 1;
      it.at = nowISO();
      fresh.push(it);
    }
    if (!fresh.length) return;
    var d = loadData();
    var s = d.students[userName];
    if (!s) return;
    var inst = s.instruments[instId] || (s.instruments[instId] = {});
    inst.issues = (inst.issues || []).concat(fresh);
    if (inst.issues.length > 40) inst.issues = inst.issues.slice(inst.issues.length - 40);
    saveData(d);
  }

  /* 移液器实战：复盘表「步骤 / 实际情况 / 错误原因 / 正确做法」 */
  function capturePipettePractice() {
    var ov = document.querySelector("#practiceOverlay");
    if (!ov || ov.classList.contains("hidden")) return;
    var fb = document.querySelector("#practiceFeedback");
    if (!fb) return;
    var table = fb.querySelector(".rp-table");
    if (!table) return;
    var rows = table.querySelectorAll("tbody tr");
    var curStep = "";
    var list = [];
    for (var i = 0; i < rows.length; i++) {
      var tds = rows[i].children;
      if (tds.length < 4) continue;
      var stepTxt = cleanText(tds[0].textContent);
      if (stepTxt) {
        var m = stepTxt.match(/^第\s*(\d+)\s*步\s*(.*)$/);
        curStep = m ? ("第 " + m[1] + " 步" + (m[2] ? " " + m[2] : "")) : stepTxt;
      }
      var actual = cleanText(tds[1].textContent);
      var reason = cleanText(tds[2].textContent);
      var fix = cleanText(tds[3].textContent);
      if (!actual && !reason) continue;
      list.push({
        source: "移液器实战",
        step: curStep || "实战",
        title: actual || reason,
        detail: reason,
        fix: fix
      });
    }
    pushIssues(list);
  }

  /* 移液器闯关：页面内的操作报错（吸液太浅 / 插太深 / 没对准桶口 等） */
  var lastInline = "";
  function capturePipetteInlineError() {
    var el = document.querySelector("#inlineError");
    if (!el || el.classList.contains("hidden")) return;
    var t = cleanText(el.textContent);
    if (!t || t === lastInline) return;
    lastInline = t;
    /* 纯引导语不算问题 */
    if (/^先完成第/.test(t) || /^已经没有枪头了/.test(t)) return;
    var numEl = document.querySelector("#levelNum");
    var titleEl = document.querySelector("#levelTitle");
    var num = cleanText(numEl ? numEl.textContent : "");
    var title = cleanText(titleEl ? titleEl.textContent : "");
    var isPractice = document.body.classList.contains("pp-mode") || num === "P";
    var step = num ? ("第 " + num + " 关" + (title ? " · " + title : "")) : title;
    pushIssues([{
      source: isPractice ? "移液器实战" : "移液器闯关",
      step: isPractice ? "实战操作" : step,
      title: t,
      detail: "",
      fix: ""
    }]);
  }

  /* PCR：任务/应急报告里 warn / bad 的核对项 */
  function capturePcrReport() {
    var box = document.querySelector("#report");
    if (!box || !box.classList.contains("show")) return;
    var lis = document.querySelectorAll("#repList li");
    var list = [];
    for (var i = 0; i < lis.length; i++) {
      var cls = lis[i].className || "";
      if (cls.indexOf("warn") < 0 && cls.indexOf("bad") < 0) continue;
      var b = lis[i].querySelector("b");
      var small = lis[i].querySelector("small");
      var em = small ? small.querySelector("em") : null;
      var detail = cleanText(small ? small.textContent : "");
      var fix = cleanText(em ? em.textContent : "");
      if (fix && detail.slice(-fix.length) === fix) {
        detail = cleanText(detail.slice(0, detail.length - fix.length));
      }
      list.push({
        source: "PCR 模拟器",
        step: "",
        title: cleanText(b ? b.textContent : "") || detail,
        detail: detail,
        fix: fix
      });
    }
    pushIssues(list);
  }

  /* 离心机：最终「实验报告」里 ✗ 未达成项（红色=没做到，这才是核心记录） */
  function captureCentrifugeReport() {
    var lis = document.querySelectorAll("#report #repList li.miss");
    var list = [];
    for (var i = 0; i < lis.length; i++) {
      var t = cleanText(lis[i].textContent).replace(/^[✗×xX]\s*/, "");
      if (!t) continue;
      /* 报告项形如「配平：装了 3 支，单数无法两两对位」→ 拆成环节 + 未达成说明 */
      var m = t.match(/^([^：:]{2,12})[：:]\s*(.+)$/);
      var step = m ? m[1] : "";
      var body = m ? m[2] : t;
      list.push({ source: "离心机实验报告", step: step, title: "未达成：" + body, detail: "", fix: "" });
    }
    pushIssues(list);
  }

  function captureIssues() {
    if (instId === "pipette") {
      capturePipettePractice();
      capturePipetteInlineError();
    } else if (instId === "pcr") {
      capturePcrReport();
    } else if (instId === "centrifuge") {
      captureCentrifugeReport();
    }
  }

  /* ---- 10. 学习时长累计：每 5 秒 +5s，仅页面可见时（仪器整体用时）；同时补记当前部分首次开始时间 ---- */
  setInterval(function () {
    if (document.visibilityState !== "visible") return;
    var d = loadData();
    var s = d.students[userName];
    if (s && s.instruments[instId]) {
      s.instruments[instId].seconds = (s.instruments[instId].seconds || 0) + 5;
      var part = ensurePart(s.instruments[instId], getMode());
      if (!part.startAt) part.startAt = nowISO();
      saveData(d);
    }
  }, 5000);

  /* 切换模式标签（教程 / 任务 / 实战等）后，最迟 800ms 内补记新部分的开始时间 */
  function tickPartStart() {
    try {
      var d = loadData();
      var s = d.students[userName];
      if (!s || !s.instruments[instId]) return;
      var inst = s.instruments[instId];
      var mode = getMode();
      if (inst.parts && inst.parts[mode] && inst.parts[mode].startAt) return;
      ensurePart(inst, mode).startAt = nowISO();
      saveData(d);
    } catch (e) {}
  }

  /* ---- 11. 轮询 ---- */
  setInterval(function () { tickLevels(); tickPractice(); captureIssues(); tickPartStart(); }, 800);
  function firstTick() { tickLevels(); tickPractice(); captureIssues(); tickPartStart(); }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", firstTick);
  } else {
    firstTick();
  }

  /* ---- 12. 会话结束：记录结束时间，并补最后一条会话的结束时间 ---- */
  function finalize() {
    var d = loadData();
    var s = d.students[userName];
    if (!s || !s.instruments[instId]) return;
    var inst = s.instruments[instId];
    var t = nowISO();
    inst.endAt = t;
    inst.lastSeenAt = t;
    closeOpenSession(inst, t);
    saveData(d);
  }
  window.addEventListener("beforeunload", finalize);
  window.addEventListener("pagehide", finalize);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") finalize();
    else beginSession();   // 从后台切回：按新的一段会话继续记录
  });
})();
