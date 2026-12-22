/* ============================================================
   仪器学习中心 · 奖状配置与文字模板（本地文件，无后端、无请求）
   首页与 certificate.html 共用；本文件不依赖 localStorage。
   ============================================================ */

/* ------------------------------------------------------------
   ILC_FEEDBACK_URL 配置位置（活动反馈问卷）
   - 现场填入问卷链接，例如："https://wj.qq.com/s2/xxxx/yyyy"
   - 留空：入口点击后显示未配置提示，不发起任何请求
   - 已填写：入口点击后在新标签页打开问卷；当前免费版需参与者手动填写昵称。
   - 不新增后端；参数仅通过 URL 传递
   ------------------------------------------------------------ */
const ILC_FEEDBACK_URL = "https://v.wjx.cn/vm/e6QZZ89.aspx";

/* 站点名（奖状落款） */
const CERT_SITE_NAME = "仪器学习中心";

/* 统一显示名逻辑（与 app.js 同名函数保持一致）：
   仅 null / undefined / 空串 / 纯空格 / "null" / "undefined" / "NaN" 兜底「学习者」；
   数字 0、字符串 "0"、"001"、"123" 等一律原样返回；不使用 !name 判断。 */
function ilcDisplayName(v) {
  if (v === null || v === undefined) return "学习者";
  const s = String(v).trim();
  if (s === "" || s === "null" || s === "undefined" || s === "NaN") return "学习者";
  return s;
}

/* 4 套奖状文字模板：含 {name} 占位符 */
const ILC_CERT_TEMPLATES = [
  {
    id: "rigorous",
    name: "严谨操作型",
    sub: "严谨 · 规范 · 一丝不苟",
    text: "恭喜 {name} 完成小型离心机、移液枪与 PCR 仪三项闯关，操作规范、步骤清晰，特发此状。"
  },
  {
    id: "pioneer",
    name: "探索先锋型",
    sub: "探索 · 先锋 · 主动实践",
    text: "{name} 在仪器学习地图中一路探索，完成三台仪器挑战，展现出良好的实验素养与探索精神。"
  },
  {
    id: "steady",
    name: "稳步通关型",
    sub: "稳健 · 扎实 · 逐步精进",
    text: "{name} 稳扎稳打完成全部仪器关卡，配平、移液与上机流程均已掌握，特此证明。"
  },
  {
    id: "allround",
    name: "全能实验型",
    sub: "全能 · 实战 · 融会贯通",
    text: "{name} 集齐三枚仪器勋章，完成从基础操作到上机实战的完整学习路径。"
  }
];

/* 模板渲染：把 {name} 替换成昵称 */
function ilcCertRenderText(tplIndex, name) {
  const t = ILC_CERT_TEMPLATES[((tplIndex % ILC_CERT_TEMPLATES.length) + ILC_CERT_TEMPLATES.length) % ILC_CERT_TEMPLATES.length];
  const who = ilcDisplayName(name);
  return String(t.text).replace(/\{name\}/g, who);
}

/* 按昵称简单哈希轮换出默认模板索引 */
function ilcCertDefaultTpl(name) {
  const s = (name === null || name === undefined) ? "" : String(name);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % ILC_CERT_TEMPLATES.length;
}

/* 北京时间日期 YYYY-MM-DD（Asia/Shanghai，不受本机时区影响） */
function ilcCertToday() {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const get = (t) => (parts.find((p) => p.type === t) || {}).value || "";
    return get("year") + "-" + get("month") + "-" + get("day");
  } catch (e) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
}

/* 奖状编号：ILC-YYYYMMDD-XXXX */
function ilcCertMakeId(seed) {
  const ymd = ilcCertToday().replace(/-/g, "");
  const s = String(seed == null ? (Date.now() + "" + Math.random()) : seed);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const code = (h % 1679616).toString(36).toUpperCase().padStart(4, "0").slice(-4);
  return "ILC-" + ymd + "-" + code;
}

/* ===== 活动反馈问卷：参数拼装（纯函数，不依赖 localStorage / DOM） =====
   name 走 ilcDisplayName：数字 0 / 001 / 123 原样保留，仅空值/异常兜底「学习者」。
   progress 形如 { centrifuge: 100, pipette: 86, pcr: 0 }（百分比整数）。 */

/* 生成问卷参数对象（值为已编码字符串，方便预览与复用） */
function ilcFeedbackParams(name, badges, progress) {
  const p = progress || {};
  const pct = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
  };
  return {
    username: encodeURIComponent(ilcDisplayName(name)),
    badges: encodeURIComponent(String(Math.max(0, Math.min(3, Number(badges) || 0)))),
    certificate_ready: badges >= 3 ? "true" : "false",
    centrifuge_progress: String(pct(p.centrifuge)),
    pipette_progress: String(pct(p.pipette)),
    pcr_progress: String(pct(p.pcr)),
    source: "profile",
    opened_at: encodeURIComponent(new Date().toISOString())
  };
}

/* 生成 query 串（不含 ?），供未配置链接时的轻量提示展示 */
function ilcFeedbackQuery(name, badges, progress) {
  const params = ilcFeedbackParams(name, badges, progress);
  return Object.keys(params).map((k) => k + "=" + params[k]).join("&");
}

/* 生成最终跳转链接：配置了 ILC_FEEDBACK_URL 才返回地址并附加参数，否则返回 "" */
function ilcFeedbackBuildUrl(name, badges, progress) {
  const base = String(ILC_FEEDBACK_URL || "").trim();
  if (!base) return "";
  try {
    const url = new URL(base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.toString();
  } catch (_) { return ""; }
}
