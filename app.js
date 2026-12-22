/* ============================================================
   仪器学习中心 · 本地数据层
   说明：所有学习记录保存在"当前浏览器"的 localStorage 中，
   换电脑或换浏览器数据不会跟随。后续升级云服务后可改为云端存储。
   ============================================================ */

const ILC_STORE_KEY = "ilc_data_v1";
const ILC_USER_KEY = "ilc_current_user";

/* 仪器清单（与页面 data-instrument 对应；键的顺序 = 页面/报告里的显示顺序）
   levels：该仪器的关卡/步骤名称，用于报告里显示"完成 x / y 关"
   practice：该仪器是否有独立的"实战"环节（目前仅移液器） */
const ILC_INSTRUMENTS = {
  pipette: {
    name: "移液枪",
    levels: ["装枪头", "调体积", "吸液", "排液", "退枪头", "收尾"],
    practice: true,
  },
  centrifuge: {
    name: "小型离心机",
    levels: ["开盖", "放入第一支管", "放入对位第二支管", "合盖", "启动", "停机取管"],
  },
  pcr: {
    name: "PCR 仪",
    levels: ["放入离心管", "合上盖子", "操作屏幕", "开盖", "取出离心管"],
  },
};

/* ===== 数据读写 ===== */
function ilcLoadData() {
  try {
    return JSON.parse(localStorage.getItem(ILC_STORE_KEY)) || { students: {} };
  } catch (e) {
    return { students: {} };
  }
}

function ilcSaveData(data) {
  localStorage.setItem(ILC_STORE_KEY, JSON.stringify(data));
}

/* ===== 学习者身份 ===== */
function ilcGetCurrentUser() {
  return localStorage.getItem(ILC_USER_KEY) || "";
}

function ilcSetCurrentUser(name) {
  /* 显式判空：数字 0 / "0" 都是合法用户名，不能用 if(name) 误判丢弃 */
  const hasName = !(name === null || name === undefined || String(name).trim() === "");
  if (hasName) {
    const clean = String(name).trim();
    localStorage.setItem(ILC_USER_KEY, clean);
    ilcStartSession();
    const data = ilcLoadData();
    ilcEnsureStudent(data, clean);
    ilcSaveData(data);
  } else {
    localStorage.removeItem(ILC_USER_KEY);
  }
}

function ilcEnsureStudent(data, name) {
  if (!data.students[name]) {
    data.students[name] = {
      createdAt: new Date().toISOString(),
      instruments: {},
    };
  }
  return data.students[name];
}

/* ===== 记录写入 ===== */

/* 累计学习时长（秒） */
function ilcRecordTime(instrumentId, seconds) {
  const name = ilcGetCurrentUser();
  if (name === null || name === undefined || String(name).trim() === "") return false;
  const data = ilcLoadData();
  const student = ilcEnsureStudent(data, name);
  const inst = student.instruments[instrumentId] || (student.instruments[instrumentId] = {});
  inst.seconds = (inst.seconds || 0) + seconds;
  ilcSaveData(data);
  return true;
}

/* 学习打卡：标记某台仪器已完成 */
function ilcCheckin(instrumentId) {
  const name = ilcGetCurrentUser();
  if (name === null || name === undefined || String(name).trim() === "") return { ok: false, reason: "nologin" };
  const data = ilcLoadData();
  const student = ilcEnsureStudent(data, name);
  const inst = student.instruments[instrumentId] || (student.instruments[instrumentId] = {});
  inst.done = true;
  inst.doneAt = new Date().toISOString();
  ilcSaveData(data);
  return { ok: true, name, doneAt: inst.doneAt };
}

/* ===== 格式化 ===== */
function ilcFormatDuration(sec) {
  sec = Math.floor(sec || 0);
  if (sec < 60) return sec > 0 ? "不足 1 分钟" : "0 分钟";
  const min = Math.floor(sec / 60);
  if (min < 60) return min + " 分钟";
  const h = Math.floor(min / 60);
  return h + " 小时 " + (min % 60) + " 分钟";
}

function ilcFormatTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    " " + pad(d.getHours()) + ":" + pad(d.getMinutes())
  );
}

/* 两个时间点之间的用时（墙钟），用于"开始—结束—总用时" */
function ilcDurationBetween(startIso, endIso) {
  if (!startIso) return 0;
  const s = new Date(startIso).getTime();
  const e = endIso ? new Date(endIso).getTime() : Date.now();
  if (isNaN(s) || isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 1000);
}

/* 简短时间（问题表用）：12-08 13:39 */
function ilcFormatTimeShort(iso) {
  const full = ilcFormatTime(iso);
  if (!iso || full === "—") return "—";
  return full.slice(5);
}

/* 取某台仪器的关卡明细数组（按关号排序），形如
   [{ n:1, title:"装枪头", doneAt:"..." , done:true }] */
function ilcInstrumentLevels(inst) {
  const lv = (inst && inst.levels) || {};
  const keys = Object.keys(lv).map((k) => parseInt(k, 10)).filter((n) => !isNaN(n)).sort((a, b) => a - b);
  return keys.map((n) => {
    const item = lv[String(n)] || {};
    return { n: n, title: item.title || ("第 " + n + " 关"), doneAt: item.doneAt || "", done: !!item.doneAt };
  });
}

/* 单台仪器的完成情况，拆成"主训练 / 实战"两段，便于报告展示
   - 移液器：主训练=闯关6关，实战=实战满分6/6；两者都完成才算整台完成
   - 其他仪器：只有主训练（关卡），全部完成即整台完成 */
function ilcInstrumentProgress(id, inst) {
  inst = inst || {};
  const def = ILC_INSTRUMENTS[id] || { levels: [] };
  const totalLv = def.levels.length;
  const levelsDone = ilcInstrumentLevels(inst).length;
  const hasPractice = !!def.practice;
  const pr = inst.practice || {};
  const practiceDone = !!(hasPractice && pr.done);
  const practiceBest = pr.best || 0;
  const practiceTotal = pr.total || 6;
  const trainingDone = levelsDone >= totalLv && totalLv > 0;
  const overallDone = hasPractice ? (trainingDone && practiceDone) : trainingDone;
  return {
    id, name: def.name, totalLv, levelsDone, hasPractice,
    trainingDone, practiceDone, practiceBest, practiceTotal, overallDone,
    // Older reports saved scores without the error list. They prove participation only.
    practiceRank: inst.practiceRank ?? (pr.done || pr.best > 0 ? 2 : 0),
    doneFlag: !!inst.done,
  };
}

/* 状态短文本（用于表格/列表） */
function ilcProgressText(p) {
  if (!p.hasPractice) {
    if (p.trainingDone) return "已完成";
    if (p.levelsDone > 0 || p.doneFlag) return "训练中";
    return "未开始";
  }
  const t = p.trainingDone ? "闯关✓" : "闯关 " + p.levelsDone + "/" + p.totalLv;
  const pr = p.practiceDone ? "实战✓" : "实战未完成";
  return t + " · " + pr;
}

/* 纯文本进度（用于导出报告，不带彩色标签） */
function ilcProgressPlain(id, p) {
  if (!p.hasPractice) {
    if (p.trainingDone) return "已完成（" + p.totalLv + " / " + p.totalLv + " 环节）";
    if (p.levelsDone > 0) return "训练中（" + p.levelsDone + " / " + p.totalLv + " 环节）";
    return "未开始";
  }
  const training = "闯关 " + p.levelsDone + " / " + p.totalLv + " 关";
  /* 实战按「一个整体任务」计：完成 1 / 1，未完成 0 / 1；不再把六步得分当进度 */
  const practice = "实战 " + (p.practiceDone ? 1 : 0) + " / 1" +
    (p.practiceDone ? "（已达标）" : "（未达标）");
  return training + "；" + practice;
}

/* ===== 问题记录 ===== */
function ilcEsc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* 某台仪器记录到的操作问题（按时间排序） */
function ilcInstrumentIssues(inst) {
  const arr = (inst && inst.issues) || [];
  return arr.slice().sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
}

/* 某位同学首次 / 最近的学习时间 */
function ilcStudentSpan(student) {
  let first = "";
  let last = "";
  const insts = (student && student.instruments) || {};
  Object.keys(insts).forEach((id) => {
    const inst = insts[id] || {};
    if (inst.startAt && (!first || inst.startAt < first)) first = inst.startAt;
    /* 没有结束/最近活跃时间时，用开始时间兜底，避免周期出现"至 暂无记录" */
    const end = inst.lastSeenAt || inst.endAt || inst.startAt;
    if (end && (!last || end > last)) last = end;
  });
  return { first: first, last: last };
}

/* 问题表格（自动按内容决定是否显示"原因/正确做法"列） */
function ilcIssueTableHtml(list) {
  if (!list || !list.length) return '<p class="note">本仪器未记录到操作问题。</p>';
  const hasDetail = list.some((x) => !!x.detail);
  const hasFix = list.some((x) => !!x.fix);
  let head = "<tr><th>时间</th><th>环节</th><th>问题</th>";
  if (hasDetail) head += "<th>原因 / 说明</th>";
  if (hasFix) head += "<th>正确做法</th>";
  head += "</tr>";
  const rows = list.map((x) => {
    let tr = "<tr><td>" + ilcFormatTimeShort(x.at) + "</td><td>" + ilcEsc(x.step || "—") +
      "</td><td>" + ilcEsc(x.title || "—") + "</td>";
    if (hasDetail) tr += "<td>" + ilcEsc(x.detail || "—") + "</td>";
    if (hasFix) tr += "<td>" + ilcEsc(x.fix || "—") + "</td>";
    return tr + "</tr>";
  }).join("");
  return '<table class="rep-table">' + head + rows + "</table>";
}

/* ===== 教师模式（本地版） =====
   注意：这是本地原型用的轻量口令，不是安全级别的账号系统。
   默认口令 123456，教师登录后可在报告中心修改。 */
const ILC_TEACHER_KEY = "ilc_teacher_logged_in";
const ILC_TEACHER_PASSWORD_KEY = "ilc_teacher_password";
const ILC_DEFAULT_TEACHER_PASSWORD = "123456";

function ilcIsTeacher() {
  return localStorage.getItem(ILC_TEACHER_KEY) === "1";
}

function ilcGetTeacherPassword() {
  return localStorage.getItem(ILC_TEACHER_PASSWORD_KEY) || ILC_DEFAULT_TEACHER_PASSWORD;
}

function ilcLoginTeacher(password) {
  if (password === ilcGetTeacherPassword()) {
    localStorage.setItem(ILC_TEACHER_KEY, "1");
    ilcStartSession();
    return true;
  }
  return false;
}

function ilcLogoutTeacher() {
  localStorage.removeItem(ILC_TEACHER_KEY);
  ilcEndSession();
}

function ilcChangeTeacherPassword(newPassword) {
  if (!newPassword || newPassword.length < 4) {
    return { ok: false, message: "新口令至少需要 4 位。" };
  }
  localStorage.setItem(ILC_TEACHER_PASSWORD_KEY, newPassword);
  return { ok: true };
}

/* 是否已登录：学生（登记了名字）或管理员 */
function ilcIsLoggedIn() {
  return ilcIsTeacher() || !!ilcGetCurrentUser();
}

/* ===== 本次访问的会话标记（sessionStorage） =====
   每次从外部打开网页（新标签页 / 重新打开浏览器 / 直接输入地址）都必须先到登录页；
   只有从登录页成功登录后才会写入标记，同一标签页内继续浏览不受影响。 */
const ILC_SESSION_KEY = "ilc_session_active";
function ilcStartSession() {
  try { sessionStorage.setItem(ILC_SESSION_KEY, "1"); } catch (e) {}
}
function ilcHasSession() {
  try { return sessionStorage.getItem(ILC_SESSION_KEY) === "1"; } catch (e) { return false; }
}
function ilcEndSession() {
  try { sessionStorage.removeItem(ILC_SESSION_KEY); } catch (e) {}
}

/* 退出登录 */
function ilcLogout() {
  ilcLogoutTeacher();
  ilcEndSession();
  localStorage.removeItem(ILC_USER_KEY);
}

/* 页面守卫：除登录页 / 入口页外，未登录或不是从登录页进入的，一律回到登录页 */
(function ilcGuard() {
  const page = location.pathname.replace(/\/+$/, "").split("/").pop().replace(/\.html$/i, "");
  if (page === "login" || page === "index" || page === "") return;
  if (!ilcIsLoggedIn() || !ilcHasSession()) {
    ilcEndSession();
    location.replace("login.html");
  }
})();

/* ===== Word 导出 =====
   生成 Word 可直接打开的 .doc 文件（HTML 格式，带 UTF-8 中文支持）。 */
function ilcDownloadWord(filename, bodyHtml) {
  const safeTitle = String(filename).replace(/[<>:"/\\|?*]/g, "_");
  const html =
    '<!DOCTYPE html>' +
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
    'xmlns:w="urn:schemas-microsoft-com:office:word" ' +
    'xmlns="http://www.w3.org/TR/REC-html40">' +
    '<head><meta charset="utf-8">' +
    '<meta name="ProgId" content="Word.Document">' +
    '<meta name="Generator" content="Microsoft Word HTML">' +
    "<title>" + safeTitle + "</title>" +
    /* Word 专用页面设置：竖版 A4、打印视图。HTML 格式的 .doc 需带这段 Office XML */
    '<!--[if gte mso 9]><xml><w:WordDocument>' +
    '<w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/>' +
    '</w:WordDocument></xml><![endif]-->' +
    "<style>" +
    /* 竖版 A4：Word 用 WordSection1 页面设置，PDF/浏览器用 @page */
    "@page WordSection1{size:21cm 29.7cm;margin:2cm 2cm 2cm 2cm;mso-page-orientation:portrait;mso-header-margin:1cm;mso-footer-margin:1cm;}" +
    "div.WordSection1{page:WordSection1;}" +
    "@page{size:A4 portrait;margin:18mm 16mm;}" +
    /* 黑白 / 灰度为主，层级靠字号与细分隔线区分 */
    "body{font-family:'Microsoft YaHei','SimSun',sans-serif;font-size:10.5pt;line-height:1.7;color:#000;background:#fff;width:17cm;max-width:17cm;margin:0 auto;}" +
    "h1{text-align:center;font-size:18pt;font-weight:700;margin:0 0 6pt;color:#000;letter-spacing:1pt;}" +
    "h2{font-size:13pt;margin:16pt 0 6pt;padding-bottom:3pt;border-bottom:0.75pt solid #999;color:#000;}" +
    "h3{font-size:12pt;margin:16pt 0 6pt;padding-bottom:3pt;border-bottom:0.5pt solid #aaa;color:#000;}" +
    "h4{font-size:11pt;margin:12pt 0 4pt;color:#000;}" +
    "h5{font-size:10.5pt;margin:10pt 0 4pt;color:#000;font-weight:700;}" +
    "p{margin:5pt 0;color:#000;}" +
    "p.meta{font-size:9.5pt;color:#333;text-align:center;margin:2pt 0 12pt;}" +
    "p.note{font-size:9pt;color:#444;}" +
    "p.rp-cat{margin:9pt 0 3pt;font-size:10pt;}" +
    "span.rp-sub{font-size:9pt;color:#444;}" +
    "strong{color:#000;}" +
    "ul{margin:4pt 0 8pt 18pt;padding:0;}" +
    "li{margin:3pt 0;font-size:10pt;color:#000;}" +
    "table{border-collapse:collapse;width:100%;margin:6pt 0 10pt;}" +
    "table.rep-overview{table-layout:fixed;}" +
    "table.rep-table:not(.rp-issue-table) td:first-child{white-space:nowrap;}" +
    "th,td{border:0.5pt solid #888;padding:5pt 6pt;text-align:left;vertical-align:top;font-size:9.5pt;color:#000;}" +
    "th{background:#f0f0f0;font-weight:700;color:#000;}" +
    "tr{page-break-inside:avoid;}" +
    "h3,h4,h5{page-break-after:avoid;}" +
    /* 分仪器问题汇总表：固定三列、首列突出、跨页重复表头，保持黑白灰度 */
    "table.rp-issue-table{table-layout:fixed;}" +
    "table.rp-issue-table thead{display:table-header-group;}" +
    "table.rp-issue-table thead th{background:#e8e8e8;border-bottom:0.75pt solid #666;}" +
    "table.rp-issue-table td:first-child{font-weight:700;white-space:normal;}" +
    "table.rp-issue-table .rp-sub{font-size:8.5pt;color:#555;font-weight:400;}" +
    "</style></head><body><div class=\"WordSection1\">" + bodyHtml + "</div></body></html>";
  const blob = new Blob(["\ufeff", html], { type: "application/msword" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = safeTitle + ".doc";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ============================================================
   用户实验报告（页面预览 / Word / 打印 PDF 共用）
   原则：
     1) 只读取现有数据字段，不虚构；缺失项统一写「暂无记录 / 数据不足」。
     2) 先写学习/练习进展，再重点汇总问题；不逐关罗列通过状态。
     3) 各仪器单独 report 中被标记的问题，统一归类、去重后汇总。
     4) 版式以黑白/灰度为主，未达成项只用文字标注，不用彩色状态表。
   ============================================================ */

const ILC_NO_DATA = "暂无记录 / 数据不足";

/* 报告模块顺序与显示名（按需求固定：移液器实战 → 离心机上手 → PCR 仪） */
const ILC_REPORT_MODULES = [
  { id: "pipette", label: "移液器实战", desc: "移液器闯关训练与实战练习" },
  { id: "centrifuge", label: "离心机上手", desc: "LX-200A 操作与实验报告" },
  { id: "pcr", label: "PCR 仪", desc: "T100 上机任务与任务报告" },
];

/* 问题类别：仅依据记录里已有的 step / title / detail 文本归类，
   不新增任何事实描述；匹配不到则归入「其他操作问题」。 */
const ILC_ISSUE_CATEGORIES = [
  { name: "参数设置", kw: ["温度", "程序", "转速", "时间", "参数", "设定", "设置", "℃", "°C", "量程", "体积"] },
  { name: "记录完整性", kw: ["记录", "登记", "日志", "填写", "留痕"] },
  { name: "结果查看", kw: ["查看报告", "查看结果", "未查看", "复盘", "核对", "确认结果"] },
  { name: "实验习惯", kw: ["清洁", "归位", "台面", "危废", "余温", "整理", "习惯"] },
  { name: "操作规范", kw: ["枪头", "吸液", "排液", "深度", "对准", "倾斜", "浸入", "开盖", "合盖", "盖子", "配平", "偏心", "装管", "放管", "取管", "启动", "START", "停机", "烫伤", "热盖", "骤冷", "气溶胶", "污染", "手法", "插入", "按盖顶"] },
  { name: "步骤遗漏", kw: ["未达成", "未做到", "没做到", "没有", "漏", "未点", "未放", "未取", "未结束", "未完成", "没按", "跳过", "少放", "提前", "Done"] },
];

/* 各类别通用、可执行的改进建议（分析层输出，不冒充已记录的事实） */
const ILC_CATEGORY_ADVICE = {
  "操作规范": "对照该环节标准操作要点复核手法，完成一次完整流程的重复练习后再进入下一环节。",
  "步骤遗漏": "按操作清单逐项核对，确认上一步完成后再进入下一步，重点补齐遗漏环节。",
  "参数设置": "设置完成后先复核体积 / 温度 / 程序等数值，再启动运行，养成二次确认习惯。",
  "记录完整性": "实验结束即时填写记录，包含程序名、时间、异常与处理方式，避免事后补记。",
  "结果查看": "任务结束后主动查看报告，逐条核对未达成项并复盘原因后再离开。",
  "实验习惯": "完成实验后整理台面、归位器具，按规范处理样品与废弃物。",
  "其他操作问题": "对照该环节标准操作说明复核，并在下次练习中重点观察该项。",
};

function ilcIssueCategory(x) {
  const text = [x.step, x.title, x.detail].filter(Boolean).join(" ");
  for (let i = 0; i < ILC_ISSUE_CATEGORIES.length; i++) {
    if (ILC_ISSUE_CATEGORIES[i].kw.some((k) => text.indexOf(k) >= 0)) {
      return ILC_ISSUE_CATEGORIES[i].name;
    }
  }
  return "其他操作问题";
}

/* 问题去重：同一环节 + 同一问题现象合并，并补齐缺失的说明 / 建议字段 */
function ilcDedupIssues(list) {
  const map = {};
  const order = [];
  list.forEach((x) => {
    const key = String(x.step || "").replace(/\s+/g, "") + "|" +
      String(x.title || "").replace(/^未达成[：:]\s*/, "").replace(/\s+/g, "");
    if (!map[key]) {
      map[key] = {
        step: x.step || "", title: x.title || "", detail: x.detail || "", fix: x.fix || "",
        source: x.source || "", category: ilcIssueCategory(x), count: 0,
        /* 离心机实验报告的 ✗ 项即"未达成"；其余被标记项统一表述为"需关注" */
        flag: String(x.source || "").indexOf("实验报告") >= 0 ? "未达成" : "需关注",
      };
      order.push(key);
    }
    const g = map[key];
    g.count++;
    if (!g.detail && x.detail) g.detail = x.detail;
    if (!g.fix && x.fix) g.fix = x.fix;
    if (!g.step && x.step) g.step = x.step;
  });
  return order.map((k) => map[k]);
}

/* 取某台仪器用于报告的结构化数据（全部来自现有字段） */
function ilcReportModuleData(student, def) {
  const inst = (student.instruments && student.instruments[def.id]) || {};
  const p = ilcInstrumentProgress(def.id, inst);
  const raw = ilcInstrumentIssues(inst);
  const hasRecord = !!(
    inst.startAt || inst.seconds || (inst.levels && Object.keys(inst.levels).length) ||
    inst.practice || inst.done || raw.length
  );
  return { id: def.id, label: def.label, desc: def.desc, inst, p, rawCount: raw.length, issues: ilcDedupIssues(raw), hasRecord };
}

function ilcParticipationText(m) {
  if (!m.hasRecord) return ILC_NO_DATA;
  if (m.p.overallDone) return "已完成该模块训练与练习";
  if (m.p.doneFlag) return "已完成打卡登记";
  if (m.p.levelsDone > 0 || m.p.practiceBest > 0) return "已参与，练习进行中";
  return "已开始学习，暂无完成记录";
}

function ilcProgressBrief(m) {
  if (!m.hasRecord) return ILC_NO_DATA;
  const bits = [];
  if (m.p.overallDone) bits.push("整体已完成");
  else if (m.p.hasPractice) {
    bits.push("闯关 " + m.p.levelsDone + " / " + m.p.totalLv + " 关");
    bits.push("实战 " + (m.p.practiceDone ? 1 : 0) + " / 1" + (m.p.practiceDone ? "（已达标）" : "（未达标）"));
  } else bits.push("完成 " + m.p.levelsDone + " / " + m.p.totalLv + " 个环节");
  if (m.inst.seconds) bits.push("累计学习 " + ilcFormatDuration(m.inst.seconds));
  return bits.join("；");
}

/* 分仪器问题汇总表的行顺序（只影响展示排序，不影响归类判定） */
const ILC_REPORT_CATEGORY_ORDER = [
  "操作规范", "步骤遗漏", "参数设置", "记录完整性", "结果查看", "实验习惯", "其他操作问题",
];

/* 记录中未附原因说明时，按已有环节 / 现象所属类别做规范性归纳。
   只作定性归纳，不编造任何具体数据（数值、次数、时间、关卡结果等）。 */
const ILC_CATEGORY_REASON = {
  "操作规范": "按该环节的操作规范归纳，属于操作手法或顺序未按标准执行。",
  "步骤遗漏": "按操作流程归纳，属于该步骤被跳过或未完成即进入下一步。",
  "参数设置": "按参数复核要求归纳，属于设定后未二次确认数值。",
  "记录完整性": "按记录规范归纳，属于实验过程信息未同步留痕。",
  "结果查看": "按复盘要求归纳，属于任务结束后未逐项核对结果。",
  "实验习惯": "按实验室收尾规范归纳，属于整理与归位不到位。",
  "其他操作问题": "仅凭现有记录无法进一步判定具体成因。",
};

/* 「为什么做错」：优先取记录中已有的 detail（原因 / 影响说明）；
   缺失时标注「暂无记录 / 数据不足」，并给出按环节规范的归纳。 */
function ilcReasonText(g) {
  if (g.detail) return ilcEsc(g.detail);
  return '<span class="rp-sub">' + ILC_NO_DATA + "（记录未附原因说明，以下为按环节规范的归纳）：</span>" +
    ilcEsc(ILC_CATEGORY_REASON[g.category] || ILC_CATEGORY_REASON["其他操作问题"]);
}

/* 「正确做法是什么」：优先取记录中已有的 fix；
   缺失时标注「暂无记录 / 数据不足」，并给出按类别的通用规范建议。 */
function ilcFixText(g) {
  if (g.fix) return ilcEsc(g.fix);
  return '<span class="rp-sub">' + ILC_NO_DATA + "（记录未附建议，以下为通用规范建议）：</span>" +
    ilcEsc(ILC_CATEGORY_ADVICE[g.category] || ILC_CATEGORY_ADVICE["其他操作问题"]);
}

/* 分仪器问题汇总表（重点呈现）：整台仪器一张表，表头固定三列；
   行按需求给定的类别顺序组织，同类问题已去重，不逐关罗列通过状态。
   参考移液器实战复盘表「实际情况 / 错误原因 / 正确做法」的信息组织方式。 */
function ilcModuleIssueTableHtml(issues) {
  const sorted = issues.slice().sort((a, b) => {
    const ia = ILC_REPORT_CATEGORY_ORDER.indexOf(a.category);
    const ib = ILC_REPORT_CATEGORY_ORDER.indexOf(b.category);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  let html = '<table class="rep-table rp-issue-table">' +
    '<thead><tr><th width="32%">做错了什么</th><th width="33%">为什么做错</th>' +
    '<th width="35%">正确做法是什么</th></tr></thead><tbody>';
  sorted.forEach((g) => {
    const titleText = String(g.title || "").replace(/^未达成[：:]\s*/, "");
    let what = (g.flag === "未达成" ? "【未达成】" : "【需关注】") +
      ilcEsc(titleText || ILC_NO_DATA);
    const subs = ["类别：" + g.category];
    if (g.step) subs.push("环节：" + g.step);
    if (g.count > 1) subs.push("同类出现 " + g.count + " 次");
    what += '<br><span class="rp-sub">' + ilcEsc(subs.join("　|　")) + "</span>";
    html += "<tr><td>" + what + "</td><td>" + ilcReasonText(g) + "</td><td>" +
      ilcFixText(g) + "</td></tr>";
  });
  return html + "</tbody></table>";
}

/* ===== 逐次学习会话：悬停提示 + 单仪器小报告 ===== */

/* 会话列表：优先用逐次记录 sessions；旧数据（无 sessions）用 startAt/endAt 兜底一条。
   按开始时间倒序，最近的在最上面；end 为空表示该段仍在进行。 */
function ilcSessionList(inst) {
  inst = inst || {};
  let list = [];
  if (Array.isArray(inst.sessions) && inst.sessions.length) {
    list = inst.sessions
      .filter((s) => s && s.start)
      .map((s) => ({ start: s.start, end: s.end || "" }));
  } else if (inst.startAt) {
    list = [{ start: inst.startAt, end: inst.endAt || inst.lastSeenAt || "" }];
  }
  list.sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
  return list;
}

/* 总用时：按各次会话时长累加（与悬停明细一致）；无会话时退回墙钟跨度 */
function ilcSessionTotalSeconds(inst) {
  const list = ilcSessionList(inst);
  if (!list.length) return 0;
  const nowIso = new Date().toISOString();
  let total = 0;
  list.forEach((s) => { total += ilcDurationBetween(s.start, s.end || nowIso); });
  return total;
}

/* 悬停提示内容：只显示每一次的开始时间（不显示结束时间），最近的在最上面 */
function ilcSessionTooltipHtml(inst) {
  const list = ilcSessionList(inst);
  if (!list.length) return '<div class="tip-empty">暂无学习会话记录</div>';
  let html = '<div class="tip-head">每次开始时间 · 最近在上（共 ' + list.length + ' 次）</div>';
  list.forEach((s) => {
    const ongoing = !s.end;
    html += '<div class="tip-row"><span class="tip-time">' + ilcEsc(ilcFormatTime(s.start)) +
      "</span>" + (ongoing ? '<span class="tip-dur">进行中</span>' : "") + "</div>";
  });
  return html;
}

/* 单仪器小结（仅基于该仪器已有记录，不虚构） */
function ilcSingleSummary(inst, p, issues, hasRecord) {
  if (!hasRecord) return "该模块" + ILC_NO_DATA + "，建议先进入该仪器完成一次完整练习。";
  const parts = [];
  if (p.overallDone) parts.push("本模块的学习任务已完成。");
  else if (p.hasPractice && p.trainingDone && !p.practiceDone) parts.push("闯关已完成，实战尚未达标，建议再完整练一次实战。");
  else if (p.levelsDone > 0) parts.push("目前完成 " + p.levelsDone + " / " + p.totalLv + (p.hasPractice ? " 关" : " 个环节") + "，建议继续补齐剩余部分。");
  else parts.push("已进入该模块但尚未完成关卡，建议从第一关开始系统练习。");
  if (!issues.length) parts.push("暂未记录到被标记的问题，操作规范性良好。");
  else {
    const unmet = issues.filter((x) => x.flag === "未达成").length;
    parts.push("共记录 " + issues.length + " 项问题" + (unmet ? "（其中未达成 " + unmet + " 项）" : "") + "，建议对照上表逐条复盘。");
  }
  return parts.join("");
}

/* 单仪器小报告（弹窗用）：只取该台仪器的记录 */
function ilcSingleInstrumentReportHtml(name, id) {
  const data = ilcLoadData();
  const student = data.students && data.students[name];
  const label = (ILC_INSTRUMENTS[id] && ILC_INSTRUMENTS[id].name) || id;
  if (!student) return '<p class="note">该用户暂无学习记录，' + ILC_NO_DATA + "。</p>";

  const inst = (student.instruments && student.instruments[id]) || {};
  const p = ilcInstrumentProgress(id, inst);
  const raw = ilcInstrumentIssues(inst);
  const issues = ilcDedupIssues(raw);
  const hasRecord = !!(inst.startAt || inst.seconds || (inst.levels && Object.keys(inst.levels).length) ||
    inst.practice || inst.done || raw.length);
  const sessions = ilcSessionList(inst);

  let html = '<p class="note">姓名：' + ilcEsc(name) + "　|　模块：" + ilcEsc(label) +
    "　|　生成时间：" + ilcFormatTime(new Date().toISOString()) + "</p>";

  /* 一、学习进展与每次学习记录（合并在同一小节） */
  html += "<h4>一、学习进展与每次学习记录</h4>";
  if (!hasRecord) {
    html += '<p class="note">该模块' + ILC_NO_DATA + "，暂无学习与练习记录。</p>";
  } else {
    const bits = [];
    if (p.overallDone) bits.push("已完成");
    else if (p.levelsDone > 0 || p.practiceBest > 0) bits.push("进行中");
    else bits.push("已开始");
    if (p.hasPractice) {
      bits.push("闯关 " + p.levelsDone + " / " + p.totalLv + " 关");
      bits.push("实战 " + (p.practiceDone ? 1 : 0) + " / 1" + (p.practiceDone ? "（已达标）" : "（未达标）"));
    } else {
      bits.push("完成 " + p.levelsDone + " / " + p.totalLv + " 环节");
    }
    if (sessions.length) bits.push("共学习 " + sessions.length + " 次");
    bits.push("总用时 " + ilcFormatDuration(ilcSessionTotalSeconds(inst)));
    html += "<p>" + ilcEsc(bits.join("；")) + "。</p>";
  }
  if (!sessions.length) {
    html += '<p class="note">每次学习记录：' + ILC_NO_DATA + "。</p>";
  } else {
    html += '<p class="rp-sub">每次学习记录（最近在上）：</p>';
    html += '<table class="rep-table"><thead><tr><th width="16%">次序</th><th>开始时间</th><th>结束时间</th><th width="18%">时长</th></tr></thead><tbody>';
    sessions.forEach((s, i) => {
      const ongoing = !s.end;
      const dur = ilcDurationBetween(s.start, s.end || new Date().toISOString());
      html += "<tr><td>第 " + (sessions.length - i) + " 次</td><td>" + ilcEsc(ilcFormatTime(s.start)) +
        "</td><td>" + (ongoing ? "进行中" : ilcEsc(ilcFormatTime(s.end))) + "</td><td>" +
        (ongoing ? "进行中" : ilcFormatDuration(dur)) + "</td></tr>";
    });
    html += "</tbody></table>";
  }

  /* 二、问题汇总 */
  html += "<h4>二、问题汇总</h4>";
  if (!issues.length) {
    html += '<p class="note">本模块未记录到被标记的问题，' + ILC_NO_DATA + "。</p>";
  } else {
    html += '<p class="note">共 ' + raw.length + " 条被标记项，归类去重后 " + issues.length + " 项。</p>";
    html += ilcModuleIssueTableHtml(issues);
  }

  /* 三、小结 */
  html += "<h4>三、小结</h4><p>" + ilcSingleSummary(inst, p, issues, hasRecord) + "</p>";

  return html;
}

/* 个人报告：正文分节（页面与 Word 共用） */
function ilcPersonalReportSections(name) {
  const data = ilcLoadData();
  const student = data.students[name];
  const now = ilcFormatTime(new Date().toISOString());
  const meta = "姓名：" + name + "　|　报告生成时间：" + now;

  if (!student) {
    return {
      meta: meta,
      body: "<h3>一、用户信息</h3><p class=\"note\">该用户暂无学习记录，" + ILC_NO_DATA + "。</p>",
    };
  }

  const mods = ILC_REPORT_MODULES.map((def) => ilcReportModuleData(student, def));
  const span = ilcStudentSpan(student);
  const involved = mods.filter((m) => m.hasRecord);
  const doneCount = mods.filter((m) => m.p.overallDone).length;
  const totalSeconds = mods.reduce((s, m) => s + (m.inst.seconds || 0), 0);
  const rawIssueCount = mods.reduce((s, m) => s + m.rawCount, 0);
  const issueCount = mods.reduce((s, m) => s + m.issues.length, 0);
  const unmetCount = mods.reduce((s, m) => s + m.issues.filter((x) => x.flag === "未达成").length, 0);
  const period = span.first
    ? ilcFormatTime(span.first) + " 至 " + (span.last ? ilcFormatTime(span.last) : ILC_NO_DATA)
    : ILC_NO_DATA;

  let body = "";

  /* ===== 一、用户信息 ===== */
  body += "<h3>一、用户信息</h3>" +
    '<table class="rep-table"><tbody>' +
    "<tr><th>姓名 / 账号</th><td>" + ilcEsc(name) + "</td></tr>" +
    "<tr><th>报告生成时间</th><td>" + now + "</td></tr>" +
    "<tr><th>学习 / 练习周期</th><td>" + period + "</td></tr>" +
    "<tr><th>涉及模块</th><td>" + (involved.length
      ? involved.map((m) => ilcEsc(m.label)).join("、")
      : ILC_NO_DATA) + "</td></tr>" +
    "</tbody></table>";

  /* ===== 二、学习与练习概览 ===== */
  const doneNames = mods.filter((m) => m.p.overallDone).map((m) => m.label);
  const pendingNames = mods.filter((m) => !m.p.overallDone).map((m) => m.label);
  let overview = "本报告覆盖 3 个仪器模块，其中有学习记录 " + involved.length + " 个，整体完成 " +
    doneCount + " / 3 个；累计学习时长 " + ilcFormatDuration(totalSeconds) + "。";
  if (doneNames.length) overview += "已完成：" + doneNames.join("、") + "。";
  if (pendingNames.length) overview += "尚未完成：" + pendingNames.join("、") + "。";
  overview += rawIssueCount
    ? "各模块单独报告中共记录 " + rawIssueCount + " 条被标记项，归类去重后为 " + issueCount + " 项需关注问题（其中明确未达成 " + unmetCount + " 项）。"
    : "各模块暂未记录到被标记的问题项。";

  let overviewRows = "";
  mods.forEach((m) => {
    overviewRows += "<tr><td>" + ilcEsc(m.label) + "</td><td>" + ilcParticipationText(m) +
      "</td><td>" + ilcProgressBrief(m) + "</td><td>" +
      (m.issues.length ? m.issues.length + " 项" : ILC_NO_DATA) + "</td></tr>";
  });
  body += "<h3>二、学习与练习概览</h3><p>" + overview + "</p>" +
    '<table class="rep-table rep-overview"><tr><th width="18%">仪器模块</th><th width="24%">参与 / 完成概况</th><th width="38%">学习进展</th><th width="20%">主要问题 / 需关注项数量</th></tr>' +
    overviewRows + "</table>" +
    '<p class="note">说明：上表为整体进展概览，不逐关列示各环节通过状态。</p>';

  /* ===== 三、总体分析 ===== */
  const catAgg = {};
  mods.forEach((m) => m.issues.forEach((g) => {
    if (!catAgg[g.category]) catAgg[g.category] = { modules: [], titles: [], fixes: [] };
    const c = catAgg[g.category];
    if (c.modules.indexOf(m.label) < 0) c.modules.push(m.label);
    if (c.titles.indexOf(g.title) < 0) c.titles.push(g.title);
    if (g.fix && c.fixes.indexOf(g.fix) < 0) c.fixes.push(g.fix);
  }));
  const catNames = Object.keys(catAgg);
  const commonCats = catNames.filter((c) => catAgg[c].modules.length >= 2);
  const singleCats = catNames.filter((c) => catAgg[c].modules.length === 1);
  const topCat = catNames.slice().sort((a, b) => catAgg[b].titles.length - catAgg[a].titles.length)[0];
  const worstMod = mods.slice().sort((a, b) => b.issues.length - a.issues.length)[0];

  const otherCats = catNames.filter((c) => c !== topCat);
  const generalParts = [];
  generalParts.push("（1）任务完成度：3 个模块中已完成 " + doneCount + " 个" +
    (involved.length < 3 ? "，另有 " + (3 - involved.length) + " 个模块" + ILC_NO_DATA : "") +
    "；累计学习 " + ilcFormatDuration(totalSeconds) + "。");
  generalParts.push("（2）操作规范性：" + (rawIssueCount
    ? "共记录 " + rawIssueCount + " 条被标记项，去重后 " + issueCount + " 项，分布于 " +
      mods.filter((m) => m.issues.length).length + " 个模块，说明操作规范性仍有提升空间。"
    : "暂未记录到被标记的问题项，" + ILC_NO_DATA + "，不足以判断操作规范性。"));
  generalParts.push("（3）常见问题类型：" + (topCat
    ? "以「" + topCat + "」类问题相对集中" + (otherCats.length ? "，另有 " + otherCats.join("、") : "") + "。"
    : ILC_NO_DATA + "。"));
  generalParts.push("（4）薄弱环节：" + (worstMod && worstMod.issues.length
    ? worstMod.label + "记录到的问题最多（去重后 " + worstMod.issues.length + " 项）"
    : ILC_NO_DATA) +
    (pendingNames.length ? "；" + pendingNames.join("、") + "尚未完成，进展亦需补足。" : "。"));
  generalParts.push("（5）跨仪器共性问题：" + (commonCats.length
    ? commonCats.map((c) => "「" + c + "」（涉及 " + catAgg[c].modules.join("、") + "）").join("；") + "。"
    : "未发现同时出现在两个及以上模块的问题类别，" + ILC_NO_DATA + "。"));
  generalParts.push("（6）单仪器重点问题：" + (singleCats.length
    ? singleCats.map((c) => "「" + c + "」仅见于 " + catAgg[c].modules.join("、")).join("；") + "，需在该模块内针对性纠正。"
    : ILC_NO_DATA + "。"));

  body += "<h3>三、总体分析</h3>" + generalParts.map((t) => "<p>" + t + "</p>").join("");

  /* ===== 四、分仪器问题汇总（重点：每台仪器一张固定三列表） ===== */
  body += "<h3>四、分仪器问题汇总</h3>" +
    '<p class="note">以下按「移液器实战 → 离心机上手 → PCR 仪」顺序汇总。问题取自各模块单独报告中已被标记的项，按类别归并、同类去重；未达成项以文字标注，不逐关列示通过状态。每台仪器先给出总体情况，再以统一的三列表汇总关键问题。</p>';

  mods.forEach((m, idx) => {
    body += "<h4>" + (idx + 1) + "）" + ilcEsc(m.label) + "</h4>";

    /* ① 总体情况（简短一段：学习 / 练习进展与整体表现） */
    let summary = m.hasRecord
      ? ilcParticipationText(m) + "；" + ilcProgressBrief(m) + "。"
      : ILC_NO_DATA + "，暂无该模块的学习与练习记录。";
    summary += m.rawCount
      ? "单独报告中共记录 " + m.rawCount + " 条被标记项，归类去重后 " + m.issues.length +
        " 项（其中未达成 " + m.issues.filter((x) => x.flag === "未达成").length + " 项）。"
      : "未记录到被标记的问题项，" + ILC_NO_DATA + "。";
    body += "<p><strong>① 总体情况：</strong>" + summary + "</p>";

    /* ② 问题汇总表（重点呈现，固定三列） */
    body += "<h5>② 问题汇总表</h5>";
    if (!m.issues.length) {
      body += '<p class="note">' + ILC_NO_DATA + "（该模块暂无可汇总的问题记录）。</p>";
      return;
    }
    body += ilcModuleIssueTableHtml(m.issues);
    body += '<p class="note">表中问题按操作规范、步骤遗漏、参数设置、记录完整性、结果查看、实验习惯等类别归并排序，同类已去重；原因分析基于已有记录，缺失处标注并给出规范性归纳，不虚构具体数据。</p>';
  });

  /* ===== 五、综合问题与改进建议 ===== */
  body += "<h3>五、综合问题与改进建议</h3>";

  if (catNames.length) {
    let aggRows = "";
    catNames.forEach((c) => {
      const titles = catAgg[c].titles;
      const brief = titles.slice(0, 3).join("；") + (titles.length > 3 ? " 等" : "");
      const advice = catAgg[c].fixes.length
        ? catAgg[c].fixes.slice(0, 2).join("；")
        : (ILC_CATEGORY_ADVICE[c] || ILC_CATEGORY_ADVICE["其他操作问题"]);
      aggRows += "<tr><td>" + ilcEsc(c) + "</td><td>" + ilcEsc(catAgg[c].modules.join("、")) +
        "</td><td>" + ilcEsc(brief) + "</td><td>" + ilcEsc(advice) + "</td></tr>";
    });
    body += '<h4>1）问题汇总表（跨模块去重归类）</h4>' +
      '<table class="rep-table"><tr><th>问题类别</th><th>涉及仪器</th><th>具体表现</th><th>改进建议</th></tr>' +
      aggRows + "</table>";
  } else {
    body += '<h4>1）问题汇总表（跨模块去重归类）</h4><p class="note">' + ILC_NO_DATA + "。</p>";
  }

  let adviceText = "共性问题：";
  adviceText += commonCats.length
    ? commonCats.map((c) => "「" + c + "」").join("、") +
      "，出现在两个及以上模块，建议在通用操作规范层面统一纠正。"
    : "未发现跨仪器共性问题（" + ILC_NO_DATA + "）。";
  adviceText += "单仪器重点问题：";
  adviceText += singleCats.length
    ? singleCats.map((c) => "「" + c + "」（" + catAgg[c].modules.join("、") + "）").join("、") +
      "，仅见于单一模块，建议在该模块内针对性补练。"
    : ILC_NO_DATA + "。";
  body += '<h4>2）共性问题与单仪器重点问题</h4><p>' + adviceText + "</p>";

  const suggestions = [];
  if (catNames.length) {
    catNames.forEach((c) => {
      const tip = catAgg[c].fixes.length
        ? catAgg[c].fixes.slice(0, 2).join("；")
        : (ILC_CATEGORY_ADVICE[c] || ILC_CATEGORY_ADVICE["其他操作问题"]);
      suggestions.push("【" + c + "】" + tip);
    });
  }
  if (pendingNames.length) {
    suggestions.push("【进展补足】" + pendingNames.join("、") + " 尚未完成，建议按模块顺序补齐训练与练习。");
  }
  if (!suggestions.length) {
    suggestions.push("当前" + ILC_NO_DATA + "，建议先完成各模块练习并查看各自报告后再生成本报告。");
  }
  body += "<h4>3）可执行改进建议</h4><ul>" +
    suggestions.map((s) => "<li>" + ilcEsc(s) + "</li>").join("") + "</ul>" +
    '<p class="note">说明：问题分析仅基于已记录的数据字段，未记录的项目不做推断；改进建议为通用训练建议，不替代各模块单独报告中的原始记录。</p>';

  return { meta: meta, body: body };
}

/* 个人报告：Word 正文 */
function ilcBuildPersonalReportHtml(name) {
  const sec = ilcPersonalReportSections(name);
  return "<h1>用户实验报告</h1>" + '<p class="meta">' + ilcEsc(sec.meta) + "</p>" + sec.body;
}

/* ===== 总体报告：正文分节（页面与 Word 共用） ===== */
function ilcOverallReportSections() {
  const data = ilcLoadData();
  const names = Object.keys(data.students).sort();
  const ids = Object.keys(ILC_INSTRUMENTS);
  const meta = "报告生成时间：" + ilcFormatTime(new Date().toISOString());

  if (!names.length) {
    return { meta: meta, body: '<h3>一、总体情况</h3><p class="note">还没有任何学习记录。</p>' };
  }

  let totalDone = 0;
  let totalSeconds = 0;
  let totalIssues = 0;
  names.forEach((name) => {
    const st = data.students[name];
    ids.forEach((id) => {
      const inst = st.instruments[id] || {};
      if (ilcInstrumentProgress(id, inst).overallDone) totalDone++;
      totalSeconds += inst.seconds || 0;
      totalIssues += ilcInstrumentIssues(inst).length;
    });
  });
  const rate = Math.round((totalDone / (names.length * ids.length)) * 100);
  const avg = Math.round(totalSeconds / names.length);

  const rows = names.map((name) => {
    const st = data.students[name];
    let doneCount = 0;
    let secs = 0;
    const cells = ids.map((id) => {
      const inst = st.instruments[id] || {};
      const p = ilcInstrumentProgress(id, inst);
      if (p.overallDone) doneCount++;
      secs += inst.seconds || 0;
      return "<td>" + ilcProgressPlain(id, p) + "</td>";
    }).join("");
    return "<tr><td>" + ilcEsc(name) + "</td>" + cells + "<td>" + doneCount + " / " + ids.length +
      "</td><td>" + ilcFormatDuration(secs) + "</td></tr>";
  }).join("");

  let body = "<h3>一、总体情况</h3><p>登记 " + names.length + " 人；已完成 " + totalDone + " 人次；总体完成率 " +
    rate + "%；人均学习 " + ilcFormatDuration(avg) + "；共记录 " + totalIssues + " 条操作问题。</p>";

  body += '<h3>二、学习进展明细</h3><table class="rep-table"><tr><th>同学</th>' +
    ids.map((id) => "<th>" + ILC_INSTRUMENTS[id].name + "</th>").join("") +
    "<th>完成数</th><th>总时长</th></tr>" + rows + "</table>";

  body += "<h3>三、常见问题汇总</h3>" + ilcOverallIssuesHtml(data);
  body += "<h3>四、结论与建议</h3><p>" + ilcOverallSuggestion(names, totalDone, rate, totalIssues) + "</p>";
  return { meta: meta, body: body };
}

/* 全部学生的问题按仪器聚合，取高频项 */
function ilcOverallIssuesHtml(data) {
  const ids = Object.keys(ILC_INSTRUMENTS);
  const names = Object.keys(data.students);
  return ids.map((id) => {
    const groups = {};
    names.forEach((name) => {
      const inst = data.students[name].instruments[id] || {};
      ilcInstrumentIssues(inst).forEach((x) => {
        const key = (x.step || "") + "|" + (x.title || "");
        const g = groups[key] || (groups[key] = {
          step: x.step || "", title: x.title || "", fix: x.fix || "", count: 0, names: []
        });
        g.count++;
        if (g.names.indexOf(name) < 0) g.names.push(name);
        if (!g.fix && x.fix) g.fix = x.fix;
      });
    });
    const arr = Object.keys(groups).map((k) => groups[k])
      .sort((a, b) => b.count - a.count || b.names.length - a.names.length)
      .slice(0, 8);
    const total = arr.reduce((s, x) => s + x.count, 0);
    let html = "<h4>" + ILC_INSTRUMENTS[id].name + "（" + total + " 条）</h4>";
    if (!arr.length) return html + '<p class="note">未记录到操作问题。</p>';
    html += '<table class="rep-table"><tr><th>环节</th><th>问题</th><th>次数</th><th>涉及人数</th><th>正确做法</th></tr>';
    arr.forEach((g) => {
      html += "<tr><td>" + ilcEsc(g.step || "—") + "</td><td>" + ilcEsc(g.title) + "</td><td>" + g.count +
        "</td><td>" + g.names.length + "</td><td>" + ilcEsc(g.fix || "—") + "</td></tr>";
    });
    return html + "</table>";
  }).join("");
}

function ilcOverallSuggestion(names, totalDone, rate, issues) {
  const totalSlots = names.length * 3;
  let s = "当前总体完成率 " + rate + "%。";
  if (rate === 100) s += "所有登记同学均已完成全部仪器学习。";
  else s += "仍有 " + (totalSlots - totalDone) + " 人次未完成，建议安排集中练习。";
  if (issues) s += "全组共记录 " + issues + " 条操作问题，建议按「常见问题汇总」中的高频项做一次集中讲解。";
  else s += "暂未记录到操作问题。";
  return s;
}

/* 总体报告：Word 正文 */
function ilcBuildOverallReportHtml() {
  const sec = ilcOverallReportSections();
  return "<h1>仪器学习总体报告</h1>" + '<p class="meta">' + ilcEsc(sec.meta) + "</p>" + sec.body;
}

/* ============================================================
   参与数据（管理员端 · 分仪器 / 分学习与实战·测试）
   数据来自 tracker.js 写入同一份 ilc_data_v1 的 inst.parts：
     parts[mode] = { clicks, buttons:{key:次数}, actions:[{t:毫秒,k:按钮键}], actCount, seconds }
     clickLabels[key] = 按钮显示名
   旧数据没有 parts 时各统计显示 "— / 暂无记录"，不做推断。
   ============================================================ */

/* 每台仪器的「学习」与「实战 / 测试」两部分名称 */
const ILC_MODE_DEFS = {
  pipette: {
    learn: { label: "闯关学习", short: "学习" },
    practice: { label: "实战练习", short: "实战" },
  },
  centrifuge: {
    learn: { label: "教程学习", short: "学习" },
    practice: { label: "任务测试", short: "测试" },
  },
  pcr: {
    learn: { label: "教程学习", short: "学习" },
    practice: { label: "任务 / 应急测试", short: "测试" },
  },
};

/* 两步间反应时间：相邻两次按钮操作的时间间隔统计
   只取 0.25 秒 ~ 3 分钟之间的间隔，排除误触双击与长时间停顿 */
function ilcReactionStats(actions) {
  const arr = (actions || []).filter((a) => a && typeof a.t === "number" && !isNaN(a.t));
  const gaps = [];
  for (let i = 1; i < arr.length; i++) {
    const g = arr[i].t - arr[i - 1].t;
    if (g >= 250 && g <= 180000) gaps.push(g);
  }
  if (!gaps.length) return { n: 0, sum: 0, avg: 0, min: 0, max: 0 };
  let sum = 0, min = gaps[0], max = gaps[0];
  gaps.forEach((g) => { sum += g; if (g < min) min = g; if (g > max) max = g; });
  return { n: gaps.length, sum: sum, avg: Math.round(sum / gaps.length), min: min, max: max };
}

/* 关卡 / 环节之间的用时：相邻两关完成时间之差（只取 30 分钟内的样本） */
function ilcLevelGapStats(inst) {
  const times = ilcInstrumentLevels(inst)
    .map((x) => (x.doneAt ? new Date(x.doneAt).getTime() : NaN))
    .filter((t) => !isNaN(t))
    .sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < times.length; i++) {
    const g = times[i] - times[i - 1];
    if (g >= 1000 && g <= 1800000) gaps.push(g);
  }
  if (!gaps.length) return { n: 0, avg: 0 };
  return { n: gaps.length, avg: Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length) };
}

/* 毫秒 → 可读时长（用于反应时间） */
function ilcFormatGap(ms) {
  if (!ms) return "—";
  const sec = ms / 1000;
  if (sec < 60) return (sec < 10 ? sec.toFixed(1) : Math.round(sec)) + " 秒";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m + " 分 " + s + " 秒";
}

/* 读取某台仪器某一参与部分（learn / practice）的统计 */
function ilcPartStats(inst, mode) {
  inst = inst || {};
  const p = (inst.parts && inst.parts[mode]) || {};
  const labels = inst.clickLabels || {};
  const buttons = Object.keys(p.buttons || {}).map((k) => ({
    key: k,
    label: labels[k] || k,
    count: p.buttons[k] || 0,
  })).sort((a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label), "zh"));
  const clicks = p.clicks || buttons.reduce((s, x) => s + x.count, 0);
  const actions = Array.isArray(p.actions) ? p.actions : [];
  return {
    startAt: p.startAt || "",
    clicks: clicks,
    buttons: buttons,
    buttonKinds: buttons.length,
    actions: actions,
    actCount: p.actCount || actions.length,
    reaction: ilcReactionStats(actions),
  };
}

/* 某部分进度文本（只依据已有字段；无数据显示未参与） */
function ilcPartProgressText(id, inst, mode) {
  const p = ilcInstrumentProgress(id, inst);
  const s = ilcPartStats(inst, mode);
  const entered = !!(s.startAt || s.clicks || s.actCount);
  if (mode === "learn") {
    if (!p.totalLv) return "—";
    if (!entered && p.levelsDone === 0) return "未参与";
    return "完成 " + p.levelsDone + " / " + p.totalLv + (p.hasPractice ? " 关" : " 环节");
  }
  if (id === "pipette") {
    if (p.practiceDone) return "已达标（" + p.practiceBest + " / " + p.practiceTotal + "）";
    if (!entered) return "未参与";
    return "未达标" + (p.practiceBest ? "（最高 " + p.practiceBest + " / " + p.practiceTotal + "）" : "");
  }
  if (!entered) return "未参与";
  return "已参与（点击 " + s.clicks + " 次）";
}

/* 全体汇总：点击、动作数、加权平均反应时间 */
function ilcDataCenterStats(data) {
  const names = Object.keys(data.students || {});
  let clicks = 0, acts = 0, gapSum = 0, gapN = 0, users = 0;
  names.forEach((name) => {
    const insts = (data.students[name] && data.students[name].instruments) || {};
    let has = false;
    Object.keys(insts).forEach((id) => {
      ["learn", "practice"].forEach((mode) => {
        const s = ilcPartStats(insts[id], mode);
        clicks += s.clicks;
        acts += s.actCount;
        if (s.actCount || s.startAt || s.clicks) has = true;
        if (s.reaction.n) { gapSum += s.reaction.sum; gapN += s.reaction.n; }
      });
    });
    if (has) users++;
  });
  return {
    users: users,
    clicks: clicks,
    acts: acts,
    reactionN: gapN,
    reactionAvg: gapN ? Math.round(gapSum / gapN) : 0,
  };
}

/* 不同按钮点击次数：行 = 部分·按钮，列 = 用户 */
function ilcDataButtonMatrixHtml(id, names, data) {
  const md = ILC_MODE_DEFS[id];
  let any = false;
  let body = "";
  ["learn", "practice"].forEach((mode) => {
    const perUser = {};
    const totals = {};
    const labels = {};
    names.forEach((name) => {
      const inst = ((data.students[name] && data.students[name].instruments) || {})[id] || {};
      const s = ilcPartStats(inst, mode);
      perUser[name] = {};
      s.buttons.forEach((b) => {
        perUser[name][b.key] = b.count;
        totals[b.key] = (totals[b.key] || 0) + b.count;
        labels[b.key] = b.label;
      });
    });
    const keys = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
    if (!keys.length) {
      body += '<tr><td class="dc-part">' + ilcEsc(md[mode].short) +
        '</td><td class="dc-empty" colspan="' + (names.length + 1) + '">暂无按钮点击记录</td></tr>';
      return;
    }
    any = true;
    keys.forEach((k, i) => {
      body += "<tr>" +
        (i === 0 ? '<td class="dc-part" rowspan="' + keys.length + '">' + ilcEsc(md[mode].short) + "</td>" : "") +
        '<td class="dc-btn-label">' + ilcEsc(labels[k] || k) + "</td>";
      names.forEach((name) => {
        const c = perUser[name][k] || 0;
        body += '<td class="' + (c ? "dc-num" : "dc-zero") + '">' + (c || "—") + "</td>";
      });
      body += "</tr>";
    });
  });
  let html = '<div class="dc-scroll"><table class="data-table dc-table dc-matrix"><thead><tr>' +
    '<th class="dc-sticky">部分</th><th>按钮</th>' +
    names.map((n) => "<th>" + ilcEsc(n) + "</th>").join("") +
    "</tr></thead><tbody>" + body + "</tbody></table></div>";
  html += any
    ? '<p class="note">单元格为该用户点击该按钮的次数；"—" 表示 0 次或未参与。同一按钮按全体点击总数从高到低排列；按钮名取自按钮文字 / 无障碍标签 / 标题。</p>'
    : '<p class="note">该仪器暂无按钮点击记录（旧数据不含点击埋点，或用户尚未开始操作）。</p>';
  return html;
}

/* 两步间反应时间表：行 = 用户 × 部分 */
function ilcDataReactionTableHtml(id, names, data) {
  const md = ILC_MODE_DEFS[id];
  let rows = "";
  names.forEach((name) => {
    const inst = ((data.students[name] && data.students[name].instruments) || {})[id] || {};
    const lg = ilcLevelGapStats(inst);
    ["learn", "practice"].forEach((mode) => {
      const s = ilcPartStats(inst, mode);
      const r = s.reaction;
      const levelGap = mode === "learn" && lg.n
        ? ilcFormatGap(lg.avg) + "（" + lg.n + " 次）"
        : "—";
      rows += "<tr><td class=\"dc-user\">" + ilcEsc(name) + "</td>" +
        '<td class="dc-part">' + ilcEsc(md[mode].short) + " · " + ilcEsc(md[mode].label) + "</td>" +
        "<td>" + (s.actCount || "—") + "</td>" +
        "<td>" + (r.n || "—") + "</td>" +
        "<td>" + (r.n ? ilcFormatGap(r.avg) : "—") + "</td>" +
        "<td>" + (r.n ? ilcFormatGap(r.min) : "—") + "</td>" +
        "<td>" + (r.n ? ilcFormatGap(r.max) : "—") + "</td>" +
        "<td>" + levelGap + "</td></tr>";
    });
  });
  return '<div class="dc-scroll"><table class="data-table dc-table"><thead><tr>' +
    '<th class="dc-sticky">用户</th><th>部分</th><th>操作次数</th><th>有效样本</th>' +
    "<th>两步间平均反应时间</th><th>最短</th><th>最长</th><th>关卡间平均用时</th></tr></thead><tbody>" +
    rows + "</tbody></table></div>" +
    '<p class="note">两步间反应时间 = 相邻两次按钮操作之间的时间间隔，统计范围为 0.25 秒 ~ 3 分钟（排除误触双击与长时间停顿）；关卡间平均用时 = 相邻两关完成时间之差，统计范围为 30 分钟内。样本不足时显示 "—"。</p>';
}

/* 管理员端「参与数据中心」整页内容 */
function ilcDataCenterHtml(data) {
  const names = Object.keys(data.students || {}).sort((a, b) => String(a).localeCompare(String(b), "zh"));
  const st = ilcDataCenterStats(data);
  const box = (num, label, small) =>
    '<div class="summary-box"><div class="num' + (small ? " dc-numtxt" : "") + '">' + num +
    '</div><div class="label">' + label + "</div></div>";

  let html = '<div class="progress-summary">' +
    box(names.length, "登记用户数") +
    box(st.clicks, "累计按钮点击次数") +
    box(st.acts, "记录操作动作数") +
    box(st.reactionN ? ilcFormatGap(st.reactionAvg) : "—", "整体平均反应时间", true) +
    "</div>";
  html += '<p class="note dc-note">数据来源：本机浏览器 localStorage（键 <code>ilc_data_v1</code>）中三个模拟器自动记录的数据，' +
    "已参与用户 " + st.users + " 人。按仪器分节，每节三张表：① 用户参与总览（学习 / 实战·测试分开，只记每部分首次开始时间）② 不同按钮点击次数 ③ 两步间反应时间。" +
    "旧数据不含点击埋点时会显示“暂无记录 / —”，不做推断。</p>";

  if (!names.length) return html + '<p class="note">还没有任何用户登记记录。</p>';

  Object.keys(ILC_INSTRUMENTS).forEach((id) => {
    const def = ILC_INSTRUMENTS[id];
    const md = ILC_MODE_DEFS[id];
    html += '<section class="dc-section">' +
      '<h2 class="dc-title">' + ilcEsc(def.name) +
      '<span class="dc-sub">学习部分：' + ilcEsc(md.learn.label) + "　|　实战 / 测试部分：" + ilcEsc(md.practice.label) + "</span></h2>";

    /* ① 用户参与总览 */
    html += '<h3 class="dc-h3">① 用户参与总览</h3>' +
      '<div class="dc-scroll"><table class="data-table dc-table dc-overview"><thead>' +
      '<tr><th rowspan="2" class="dc-sticky">用户</th>' +
      '<th colspan="4" class="dc-grp learn">' + ilcEsc("学习部分 · " + md.learn.label) + "</th>" +
      '<th colspan="4" class="dc-grp practice">' + ilcEsc("实战 / 测试部分 · " + md.practice.label) + "</th></tr>" +
      "<tr><th>进度</th><th>开始时间</th><th>点击</th><th>操作次数</th>" +
      "<th>进度</th><th>开始时间</th><th>点击</th><th>操作次数</th></tr></thead><tbody>";
    names.forEach((name) => {
      const inst = ((data.students[name] && data.students[name].instruments) || {})[id] || {};
      const L = ilcPartStats(inst, "learn");
      const P = ilcPartStats(inst, "practice");
      html += '<tr><td class="dc-user dc-sticky">' + ilcEsc(name) + "</td>" +
        "<td>" + ilcEsc(ilcPartProgressText(id, inst, "learn")) + "</td>" +
        "<td>" + (L.startAt ? ilcFormatTime(L.startAt) : "—") + "</td><td>" + L.clicks + "</td><td>" + L.actCount + "</td>" +
        "<td>" + ilcEsc(ilcPartProgressText(id, inst, "practice")) + "</td>" +
        "<td>" + (P.startAt ? ilcFormatTime(P.startAt) : "—") + "</td><td>" + P.clicks + "</td><td>" + P.actCount + "</td></tr>";
    });
    html += "</tbody></table></div>";

    /* ② 不同按钮点击次数 */
    html += '<h3 class="dc-h3">② 不同按钮点击次数（按用户）</h3>' + ilcDataButtonMatrixHtml(id, names, data);

    /* ③ 两步间反应时间 */
    html += '<h3 class="dc-h3">③ 两步间反应时间（按用户）</h3>' + ilcDataReactionTableHtml(id, names, data);

    html += "</section>";
  });

  return html;
}

/* ============================================================
   页面自动初始化
   仪器详情页在 <body> 上设置 data-instrument="pipette" 等属性后，
   会自动渲染"学习者横幅"和"打卡面板"，并开始统计学习时长。
   ============================================================ */

/* 学习者横幅：显示/切换当前学习者 */
function ilcRenderLearnerBanner(container) {
  const current = ilcGetCurrentUser();
  container.innerHTML = "";
  if (current) {
    container.innerHTML =
      '<span class="learner-hello">当前学习者：<strong>' + current + "</strong></span>" +
      '<button class="btn btn-link" id="ilc-switch-btn">切换学习者</button>';
    container.querySelector("#ilc-switch-btn").addEventListener("click", () => {
      const name = prompt("请输入学习同学的名字：", "");
      if (name && name.trim()) {
        ilcSetCurrentUser(name.trim());
        location.reload();
      }
    });
  } else {
    container.innerHTML =
      '<span class="learner-hello">还没有登记学习身份</span>' +
      '<input type="text" id="ilc-name-input" class="input" placeholder="输入你的名字">' +
      '<button class="btn btn-primary" id="ilc-start-btn">开始学习</button>';
    const start = () => {
      const input = container.querySelector("#ilc-name-input");
      const name = String(input.value == null ? "" : input.value).trim();
      if (name === "") {
        alert("请先输入你的名字，学习记录才能登记到你名下。");
        return;
      }
      ilcSetCurrentUser(name);
      location.reload();
    };
    container.querySelector("#ilc-start-btn").addEventListener("click", start);
    container.querySelector("#ilc-name-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") start();
    });
  }
}

/* 打卡面板 */
function ilcRenderCheckinPanel(container, instrumentId) {
  const current = ilcGetCurrentUser();
  const data = ilcLoadData();
  const student = current ? data.students[current] : null;
  const inst = student && student.instruments[instrumentId];

  container.innerHTML = "";
  if (!current) {
    container.innerHTML =
      '<p class="checkin-hint">登记学习身份后，即可在这里打卡登记学习完成情况。</p>';
    return;
  }
  if (inst && inst.done) {
    container.innerHTML =
      '<p class="checkin-done">✅ ' + current + " 已于 " + ilcFormatTime(inst.doneAt) +
      " 完成「" + ILC_INSTRUMENTS[instrumentId].name + "」学习打卡</p>" +
      '<button class="btn btn-link" id="ilc-recheckin-btn">重新打卡</button>';
    container.querySelector("#ilc-recheckin-btn").addEventListener("click", () => {
      if (confirm("确定重新打卡吗？打卡时间将被更新。")) {
        ilcCheckin(instrumentId);
        location.reload();
      }
    });
  } else {
    container.innerHTML =
      '<p class="checkin-hint">学完这台仪器了吗？打卡登记你的学习进度。</p>' +
      '<button class="btn btn-primary btn-large" id="ilc-checkin-btn">✓ 我已学完，打卡登记</button>';
    container.querySelector("#ilc-checkin-btn").addEventListener("click", () => {
      const res = ilcCheckin(instrumentId);
      if (res.ok) {
        alert("打卡成功！" + current + " 已完成「" + ILC_INSTRUMENTS[instrumentId].name + "」的学习登记。");
        location.reload();
      }
    });
  }
}

/* 学习时长统计：页面可见时每 5 秒累计一次 */
function ilcStartTracking(instrumentId) {
  const INTERVAL = 5;
  setInterval(() => {
    if (document.visibilityState === "visible") {
      ilcRecordTime(instrumentId, INTERVAL);
    }
  }, INTERVAL * 1000);
}

document.addEventListener("DOMContentLoaded", () => {
  const instrumentId = document.body.dataset.instrument;
  const banner = document.getElementById("learner-banner");
  if (banner) ilcRenderLearnerBanner(banner);
  const panel = document.getElementById("checkin-panel");
  if (panel && instrumentId) ilcRenderCheckinPanel(panel, instrumentId);
  if (instrumentId) ilcStartTracking(instrumentId);
});

/* ============================================================
   现场多人轮流使用：参与者昵称 + participantId 进度隔离
   ------------------------------------------------------------
   设计要点（不改动上面的任何既有逻辑）：
   1) 现有学习数据仍按「昵称」存进 students[name]，模拟器/看板/报告
      全部沿用，零改动；不同昵称天然是不同槽位，进度不串号。
   2) 额外引入 participantId，与昵称组合成"本次参与者"上下文，
      存在独立的 ilc_participants_v1，用于区分同名不同人/不同场次。
   3) 切换参与者时换一个新 pid + 昵称，进度按 (昵称+pid) 上下文隔离，
      历史 students 数据不删除（只切换当前上下文）。
   ============================================================ */
const ILC_PID_KEY = "ilc_participant_id";                /* 当前 participantId */
const ILC_PARTICIPANTS_KEY = "ilc_participants_v1";      /* { pid: {name, createdAt} } */

/* ============================================================
   统一显示名逻辑（唯一的姓名清洗/兜底口径）
   - 先取值 -> String() -> trim()
   - 仅 null / undefined / 空串 / 纯空格 / "null" / "undefined" / "NaN" 兜底「学习者」
   - 数字 0、字符串 "0"、"001"、"123" 等数字串一律原样返回
   - 不使用 !name 判断，避免数字 0 被误判为空
   ============================================================ */
function ilcDisplayName(v) {
  if (v === null || v === undefined) return "学习者";
  const s = String(v).trim();
  if (s === "" || s === "null" || s === "undefined" || s === "NaN") return "学习者";
  return s;
}

/* 兼容旧调用：ilcSafeName 现在等价于「清洗后的显示名」（数字 0 原样保留） */
function ilcSafeName(v) {
  return ilcDisplayName(v);
}

/* 显示用昵称：所有页面统一走 ilcDisplayName */
function ilcDisplayUser() {
  return ilcDisplayName(ilcGetCurrentUser());
}

/* 生成新的参与者 id */
function ilcNewPid() {
  return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* 读取/确保当前 participantId */
function ilcGetPid() {
  let pid = "";
  try { pid = localStorage.getItem(ILC_PID_KEY) || ""; } catch (e) {}
  return pid;
}
function ilcEnsurePid() {
  let pid = ilcGetPid();
  if (!pid) {
    pid = ilcNewPid();
    try { localStorage.setItem(ILC_PID_KEY, pid); } catch (e) {}
  }
  return pid;
}

/* 参与者名册（按 pid 隔离）：{ [pid]: { name, createdAt } } */
function ilcLoadParticipants() {
  try { return JSON.parse(localStorage.getItem(ILC_PARTICIPANTS_KEY)) || {}; } catch (e) { return {}; }
}
function ilcSaveParticipants(map) {
  try { localStorage.setItem(ILC_PARTICIPANTS_KEY, JSON.stringify(map)); } catch (e) {}
}
function ilcTouchParticipant(name, pid) {
  const id = pid || ilcEnsurePid();
  const all = ilcLoadParticipants();
  if (!all[id]) all[id] = { name: name, createdAt: new Date().toISOString() };
  else all[id].name = name;
  ilcSaveParticipants(all);
  return id;
}

/* 设置「本次参与者」：昵称 + 全新 participantId。
   复用 ilcSetCurrentUser 写身份，学生/教师与模拟器链路保持不变。 */
function ilcSetParticipant(name) {
  const clean = ilcDisplayName(name);
  const pid = ilcNewPid();
  try { localStorage.setItem(ILC_PID_KEY, pid); } catch (e) {}
  ilcSetCurrentUser(clean);            // 仍按昵称写 ilc_current_user（用户菜单/报告沿用它）
  ilcTouchParticipant(clean);          // 记录本次参与者（昵称 + pid）
  return { name: clean, pid: pid };
}

/* ============================================================
   勋章状态 · 统一真源（single source of truth）
   ------------------------------------------------------------
   三枚勋章完全由「三行进度」计算，不再读取任何旧的独立勋章 key，
   也不再依赖旧版「探索者徽章 / 三仪器全体验徽章」的记录口径。
     - 离心机勋章：离心机 6 / 6 关（trainingDone）或整体完成
     - 移液枪勋章：移液枪 6 / 6 关（trainingDone）或整体完成
     - PCR 仪勋章：PCR 仪 5 / 5 关（trainingDone）或整体完成
   完成条件同时兼容 done / doneFlag / overallDone 等历史完成标记，
   因此旧本地进度只要确实完成过对应仪器，会立即点亮，无需重新闯关。
   看板行首徽章、已点亮数量、集齐判断、合成按钮、奖状入口
   全部改用本函数，保证口径一致，不再出现「进度满但勋章不亮」。
   ============================================================ */
const ILC_BADGE_DEFS = [
  { id: "centrifuge", name: "离心机勋章", short: "离心机", icon: "🧪", tone: "green", need: 6 },
  { id: "pipette", name: "移液枪勋章", short: "移液枪", icon: "🔎", tone: "blue", need: 6 },
  { id: "pcr", name: "PCR 仪勋章", short: "PCR 仪", icon: "🏅", tone: "gold", need: 5 }
];

/* 三台设备徽章 SVG（与奖状页同款图案、提亮配色），首页行首与合成区共用。
   配色类 ba-* 在 style.css 的 .page-home 作用域内定义，未点亮仍由调用方显示问号空章。 */
function ilcBadgeSvg(id) {
  const ring = '<circle cx="24" cy="24" r="22" class="ba-ring"/>';
  let art = "";
  if (id === "centrifuge") {
    art =
      '<circle cx="24" cy="24" r="2.6" class="ba-dot"/>' +
      '<line x1="24" y1="24" x2="24" y2="14" class="ba-line"/>' +
      '<line x1="24" y1="24" x2="32.7" y2="29" class="ba-line"/>' +
      '<line x1="24" y1="24" x2="15.3" y2="29" class="ba-line"/>' +
      '<circle cx="24" cy="12.6" r="2" class="ba-line"/>' +
      '<circle cx="34" cy="29.8" r="2" class="ba-line"/>' +
      '<circle cx="14" cy="29.8" r="2" class="ba-line"/>' +
      '<path d="M 9 20 A 16 16 0 0 1 39 19" class="ba-gold" fill="none"/>' +
      '<path d="M 39 19 l -4 -0.6 M 39 19 l -0.6 -4" class="ba-gold" fill="none"/>';
  } else if (id === "pipette") {
    art =
      '<rect x="20.5" y="9" width="7" height="4" rx="1.4" class="ba-line"/>' +
      '<path d="M 19.5 13.5 L 28.5 13.5 L 27 29 L 21 29 Z" class="ba-line" fill="none"/>' +
      '<line x1="21.2" y1="18" x2="26.2" y2="18" class="ba-gold"/>' +
      '<line x1="21.6" y1="21.5" x2="25.8" y2="21.5" class="ba-gold"/>' +
      '<path d="M 22.4 29 L 25.6 29 L 24 36 Z" class="ba-line" fill="none"/>' +
      '<circle cx="24" cy="39" r="1.8" class="ba-gold-fill"/>';
  } else { /* pcr */
    art =
      '<rect x="10.5" y="13" width="27" height="20" rx="2.5" class="ba-line"/>' +
      '<line x1="10.5" y1="19" x2="37.5" y2="19" class="ba-gold"/>' +
      '<circle cx="14.5" cy="16" r="1" class="ba-dot"/>' +
      '<circle cx="18" cy="16" r="1" class="ba-dot"/>' +
      '<circle cx="16" cy="24" r="1.3" class="ba-dot"/>' +
      '<circle cx="21.3" cy="24" r="1.3" class="ba-dot"/>' +
      '<circle cx="26.6" cy="24" r="1.3" class="ba-dot"/>' +
      '<circle cx="31.9" cy="24" r="1.3" class="ba-dot"/>' +
      '<path d="M 14 30 L 19 27 L 23.5 30.5 L 28 27 L 34 29.5" class="ba-gold" fill="none"/>';
  }
  return '<svg class="badge-art-svg" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + ring + art + '</svg>';
}

function ilcGetBadgeStates() {
  const data = ilcLoadData();
  const students = (data && data.students) || {};
  const display = ilcDisplayUser();
  const raw = ilcGetCurrentUser();
  /* 昵称口径兜底：异常昵称（如 "0"）的历史数据可能落在原始槽位，
     优先显示名槽位，其次原始槽位，保证勋章与看板读同一份记录。 */
  const record = students[display] || students[raw] || {};
  const insts = record.instruments || {};

  const badges = ILC_BADGE_DEFS.map((def) => {
    const inst = insts[def.id] || {};
    const p = ilcInstrumentProgress(def.id, inst);
    /* 完成条件：关卡数达标(trainingDone) 或 整体完成(overallDone) 或 历史完成标记(done/doneFlag) */
    const done = !!(p.trainingDone || p.overallDone || p.doneFlag || inst.done === true);
    return {
      id: def.id,
      name: def.name,
      short: def.short,
      icon: def.icon,
      tone: def.tone,
      need: def.need,
      levelsDone: p.levelsDone,
      total: p.totalLv,
      done: done
    };
  });

  const count = badges.filter((b) => b.done).length;
  const all = count === badges.length;
  const m = badges.map((b) => (b.done ? "1" : "0")).join("");
  return { name: display, badges: badges, count: count, all: all, allThree: all, m: m };
}

/* 兼容旧调用：字段语义统一改为「完成」而非「有记录」 */
function ilcBadgesEarned(namesake) {
  const s = ilcGetBadgeStates();
  const byId = (id) => s.badges.find((b) => b.id === id) || { done: false };
  return {
    centDone: byId("centrifuge").done,
    pipetteDone: byId("pipette").done,
    pcrDone: byId("pcr").done,
    explorer: byId("pipette").done || byId("pcr").done,
    allThree: s.all,
    all: s.all,
    count: s.count,
    m: s.m
  };
}

/* 星级以完成学习为前提，保留最高实战成绩。 */
function ilcHasRecord(inst) {
  if (!inst || typeof inst !== "object") return false;
  const hasLevels = !!(inst.levels && typeof inst.levels === "object" && Object.keys(inst.levels).length > 0);
  const pr = inst.practice || {};
  const hasPractice = (pr.best || 0) > 0 || !!pr.done;
  const hasSessions = Array.isArray(inst.sessions) && inst.sessions.length > 0;
  return !!(inst.startAt || inst.lastSeenAt || inst.endAt || (inst.seconds || 0) > 0 || hasLevels || hasPractice || hasSessions);
}

function ilcStarLevel(id, p, hasRecord) {
  p = p || {};
  const levelsDone = p.levelsDone || 0;
  const trainingDone = !!p.trainingDone;
  const started = levelsDone > 0 || hasRecord || p.practiceRank;
  const stars = trainingDone ? (p.practiceRank || 1) : 0;
  const state = trainingDone ? "done" : started ? "active" : "idle";
  const label = [started ? "进行中" : "未开始", "学习完成", "实战有待改进", "实战全对"][stars];
  const starText = "★".repeat(stars) + "☆".repeat(3 - stars);
  return { state: state, label: label, stars: stars, starText: starText };
}

