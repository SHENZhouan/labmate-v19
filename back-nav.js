/* ============================================================
   仪器学习中心 · 全站统一返回按钮与层级返回（主站页面 + 三个模拟器共用）
   - 统一入口：ilcResolveBack() / ilcGoBack() / ilcInitBack()
   - 不写死“返回首页”：优先 from 参数（home/profile），其次同源可信 referrer，
     最后按页面层级兜底；自动跳过登录页、外部页、当前页自身，避免返回循环
   - 样式（.ilc-back / .ilc-back-slot）由本脚本注入，所有页面同一套外观
   ============================================================ */
(function () {
  "use strict";

  var LABEL_HOME = "← 返回首页";
  var LABEL_PROFILE = "← 返回我的学习主页";
  var LABEL_UNKNOWN = "← 返回";

  /* 站点内各页面：文件路径（相对站点根目录）与返回层级父页 */
  var PAGES = {
    home:        { file: "呈现.html", label: LABEL_HOME },
    profile:     { file: "profile.html", label: LABEL_PROFILE },
    report:      { file: "report.html", label: LABEL_UNKNOWN },
    certificate: { file: "certificate.html", label: LABEL_UNKNOWN },
    admin:       { file: "admin.html", label: LABEL_UNKNOWN },
    centrifuge:  { file: "simulators/LabMate-Simulators/centrifuge_sim_20261114/index.html", label: LABEL_UNKNOWN },
    pipette:     { file: "simulators/移液器闯关暂定/pipette-trainer-levels-v2.html", label: LABEL_UNKNOWN },
    pcr:         { file: "simulators/LabMate-Simulators/guide_test/t100_fpv_walkthrough.html", label: LABEL_UNKNOWN }
  };

  /* 各页面到站点根目录的相对前缀（用于拼出“→ 某一页”的链接） */
  var ROOT_PREFIX = {
    home: "", profile: "", report: "", certificate: "", admin: "",
    centrifuge: "../../../", pipette: "../../", pcr: "../../../"
  };

  /* 可信的“上一级页面”白名单：只有层级树上的父页才可作为返回目标，
     避免 个人主页 → 模拟器 → 返回个人主页 后，个人主页又把模拟器当上一页而陷入来回循环 */
  var ALLOWED_REFERRERS = {
    profile: ["home"],
    report: ["home", "profile", "admin"],
    certificate: ["home", "profile", "admin"],
    admin: ["home", "report"],
    centrifuge: ["home", "profile"],
    pipette: ["home", "profile"],
    pcr: ["home", "profile"]
  };

  /* 无来源、直接打开或刷新时的层级兜底父页 */
  var FALLBACK_PARENT = {
    profile: "home",
    report: "home",
    certificate: "home",
    admin: "home",
    centrifuge: "home",
    pipette: "profile",
    pcr: "profile"
  };

  function pageKeyFromPath(pathname) {
    var p = String(pathname || "");
    try { p = decodeURIComponent(p); } catch (e) {}
    if (p.indexOf("centrifuge_sim_20261114") >= 0) return "centrifuge";
    if (p.indexOf("pipette-trainer-levels-v2") >= 0) return "pipette";
    if (p.indexOf("t100_fpv_walkthrough") >= 0) return "pcr";
    var base = p.split("/").pop() || "";
    if (base === "呈现.html") return "home";
    if (base === "profile.html") return "profile";
    if (base === "report.html") return "report";
    if (base === "certificate.html") return "certificate";
    if (base === "admin.html") return "admin";
    /* login.html / index.html（登录入口）/ 其他文件一律不可信 */
    return null;
  }

  function currentPageKey() {
    try {
      var attr = document.body && document.body.getAttribute("data-page");
      if (attr && PAGES[attr]) return attr;
      var key = pageKeyFromPath(location.pathname);
      if (key) return key;
    } catch (e) {}
    return "";
  }

  function rootPrefix(key) {
    if (Object.prototype.hasOwnProperty.call(ROOT_PREFIX, key)) return ROOT_PREFIX[key];
    return "";
  }

  /* 站点根目录 URL（用来确认 referrer 确实来自本站） */
  function siteRootHref() {
    try {
      var prefix = rootPrefix(currentPageKey()) || "./";
      return new URL(prefix, location.href).href;
    } catch (e) {
      return "";
    }
  }

  /* 从任意 URL 识别“本站已知页面”；外部、登录页、未知页返回 null */
  function keyFromUrl(urlStr) {
    if (!urlStr) return null;
    var u;
    try { u = new URL(String(urlStr), location.href); } catch (e) { return null; }
    if (u.protocol !== location.protocol) return null;
    if (location.protocol !== "file:" && u.origin !== location.origin) return null;
    var root = siteRootHref();
    if (root && u.href.indexOf(root) !== 0) return null;
    return pageKeyFromPath(u.pathname);
  }

  function targetUrl(targetKey, rootKey) {
    var page = PAGES[targetKey];
    if (!page) return "";
    return rootPrefix(rootKey) + page.file;
  }

  /* rootKey：当前真实页面（决定相对站点根目录的路径深度），与模拟判断用的 key 分开 */
  function result(targetKey, rootKey, via) {
    var page = PAGES[targetKey];
    return {
      targetKey: targetKey || "",
      url: targetKey ? targetUrl(targetKey, rootKey) : "",
      label: page ? page.label : LABEL_UNKNOWN,
      via: via
    };
  }

  /* 解析返回目标（纯函数，可传参覆盖，便于验收）
     opts: { pageKey, search, referrer } */
  function ilcResolveBack(opts) {
    opts = opts || {};
    var realKey = currentPageKey();
    var key = opts.pageKey != null ? opts.pageKey : realKey;
    var rootKey = realKey || key;
    var search = opts.search != null ? opts.search : (location.search || "");
    var referrer = opts.referrer != null ? opts.referrer : (document.referrer || "");

    /* 1. 显式来源参数：from=home / from=profile */
    var from = "";
    try { from = new URLSearchParams(search).get("from") || ""; } catch (e) { from = ""; }
    if (from === "home") return result("home", rootKey, "param");
    if (from === "profile") return result("profile", rootKey, "param");

    /* 2. 同源可信上一页：必须是本站已知页面、不是当前页自身、且是当前页的合法上一级
          （登录页 / 外部页 / 子页面 / 未知页一律不采信，交给层级兜底，避免循环） */
    var refKey = keyFromUrl(referrer);
    var allowed = ALLOWED_REFERRERS[key];
    if (refKey && refKey !== key && (!allowed || allowed.indexOf(refKey) >= 0)) {
      return result(refKey, rootKey, "referrer");
    }

    /* 3. 层级兜底 */
    var parent = FALLBACK_PARENT[key];
    if (parent) return result(parent, rootKey, "fallback");

    return { targetKey: "", url: "", label: LABEL_UNKNOWN, via: "none" };
  }

  /* 统一返回动作：按钮点击与实际跳转都走这里 */
  function ilcGoBack(target) {
    var url = "";
    if (typeof target === "string" && target) {
      url = target;
    } else {
      var r = ilcResolveBack();
      url = r && r.url;
    }
    if (!url) return false;
    try { window.location.assign(url); } catch (e) { window.location.href = url; }
    return true;
  }

  /* ===== 注入统一样式（所有页面同一套按钮外观与槽位） ===== */
  function injectStyle() {
    if (document.getElementById("ilc-back-style")) return;
    var css = [
      ".ilc-back{display:inline-flex;align-items:center;justify-content:center;gap:5px;box-sizing:border-box;",
      "height:34px;min-height:34px;padding:0 12px;border:1px solid #bfe0d3;border-radius:9px;",
      "background:#ffffff;color:#1f6b58;font-family:\"Microsoft YaHei\",\"PingFang SC\",\"Segoe UI\",system-ui,sans-serif;",
      "font-size:13px;font-weight:700;line-height:1;letter-spacing:.2px;white-space:nowrap;text-decoration:none;",
      "cursor:pointer;box-shadow:0 2px 6px rgba(32,52,59,.06);-webkit-tap-highlight-color:transparent}",
      /* 首帧不启用过渡：避免脚本注入样式时按钮从浏览器默认链接样式“渐显”成绿色；
         样式落定后的下一帧再加 .ilc-back-ready，hover 过渡照常生效 */
      ".ilc-back.ilc-back-ready{transition:background .16s,border-color .16s,color .16s,box-shadow .16s}",
      ".ilc-back:hover{background:#e7f6ef;border-color:#2f8f78;color:#16624f;box-shadow:0 4px 10px rgba(47,143,120,.16)}",
      ".ilc-back:active{transform:translateY(1px)}",
      ".ilc-back:focus-visible{outline:3px solid #2f8f78;outline-offset:2px}",
      /* 顶部左侧固定槽位：有无返回按钮宽度一致，Logo 不因页面切换而错位 */
      ".ilc-back-slot{display:flex;align-items:center;flex:0 0 138px;width:138px;min-width:138px}",
      ".ilc-back-slot .ilc-back{width:100%;padding-left:6px;padding-right:6px}",
      ".ilc-back-fixed{position:fixed;top:12px;left:12px;z-index:95}",
      "@media (max-width:760px){",
      ".ilc-back-slot{flex-basis:124px;width:124px;min-width:124px}",
      ".ilc-back-slot .ilc-back{font-size:11.5px;padding-left:4px;padding-right:4px;gap:3px}",
      "}"
    ].join("");
    var st = document.createElement("style");
    st.id = "ilc-back-style";
    st.appendChild(document.createTextNode(css));
    (document.head || document.documentElement).appendChild(st);
  }

  /* 移液枪页面整页有 zoom（默认 1.1）：对返回按钮做反向缩放，保持与其他页面同高同字号 */
  function syncZoomForBack(el) {
    function apply() {
      var z = 1;
      try { z = parseFloat(getComputedStyle(document.documentElement).zoom || "1"); } catch (e) { z = 1; }
      if (!z || isNaN(z)) z = 1;
      if (Math.abs(z - 1) < 0.001) { el.style.zoom = ""; return; }
      el.style.zoom = String(Math.round((1 / z) * 10000) / 10000);
    }
    apply();
    try {
      new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    } catch (e) {}
    window.addEventListener("resize", apply);
  }

  function ilcInitBack() {
    injectStyle();
    var el = document.getElementById("ilc-back");
    if (!el) return null;
    var r = ilcResolveBack();
    el.setAttribute("href", r.url || "呈现.html");
    el.setAttribute("data-back-target", r.targetKey || "");
    el.setAttribute("data-back-via", r.via || "");
    el.textContent = r.label;
    el.onclick = function (ev) {
      if (ev.defaultPrevented) return;
      if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      ilcGoBack(r.url);
    };
    if (currentPageKey() === "pipette") syncZoomForBack(el);
    /* 样式已落定后再开启过渡，避免首帧从默认链接色渐显 */
    (function enableTransition() {
      function add() { if (!el.classList.contains("ilc-back-ready")) el.classList.add("ilc-back-ready"); }
      try {
        requestAnimationFrame(function () { requestAnimationFrame(add); });
        setTimeout(add, 120);
      } catch (e) { add(); }
    })();
    return r;
  }

  window.ilcResolveBack = ilcResolveBack;
  window.ilcGoBack = ilcGoBack;
  window.ilcInitBack = ilcInitBack;
  window.ilcCurrentPageKey = currentPageKey;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ilcInitBack);
  } else {
    ilcInitBack();
  }
})();
