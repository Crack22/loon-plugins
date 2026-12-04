// 包子PT每日签到：Cookie 抓取方式（登录有图片验证码 + 人机验证，脚本不做账号密码登录）
// 账号1/2/3：baozi_cookie(+2/+3)，打开签到页 https://p.t-baozi.cc/attendance.php 一次自动抓取到账号1，或在 BoxJs 里粘贴完整 Cookie（须含 c_secure_pass）
// 多账号：baozi_accounts，每行一个完整 Cookie
// 通知：固定账号名 baozi_name(+2/+3)，不填显示 账号1/2/3
// 接口（用户 Loon 抓包 2026-12-05 05:33 确认，账号 xunuo，已连签 5 天）：
//   签到就是 GET /attendance.php 本身：打开签到页，服务器直接签到，没有单独的签到请求，没有表单，没有 POST
//   抓包里只有 GET /messages.php 和 GET /attendance.php（Referer: messages.php），其余都是静态资源
//   新签成功时页面写：签到成功，这是您的第 5 次签到，已连续签到 5 天，本次签到获得 500 个魔力值
//   奖励：首次签到 100 魔力，每多连签一天加 100，封顶 3000；2026-12-01 至 12-05 分别是 100/200/300/400/500
//   当天已签时页面不再给新奖励，日历里当天是 attendance-complete；补签要补签卡（用户 0 张），不做补签
//   Cookie 失效时 GET /attendance.php 会 302 跳登录页或返回登录页，页面不再是已登录状态
// 网络异常自动重试 2 次（间隔 3 秒，单次超时 20 秒），通知里只显示简短原因，不写 Cookie 值
const HOST = "https://p.t-baozi.cc";
const ATTENDANCE_URL = HOST + "/attendance.php";
const MESSAGES_URL = HOST + "/messages.php";
const COOKIE_KEY = "baozi_cookie";
const EXTRA_KEY = "baozi_accounts";
const NAME_KEY = "baozi_name";
const NAME = "包子";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1";

function read(k) { return $persistentStore.read(k) || ""; }

// ---------- 自定义签到时间 ----------
// BoxJs 设置：
// baozi_time_enabled：开关，启用自定义签到时间（默认关 = 每天 09:00）
// baozi_time_mode：fixed = 指定时间 / random = 时间区间随机
// baozi_time：指定时间 "HH:MM"，如 09:30
// baozi_time_range：时间区间 "HH:MM-HH:MM"，如 08:00-10:00
const TIME_ENABLED_KEY = "baozi_time_enabled";
const TIME_MODE_KEY = "baozi_time_mode";
const TIME_KEY = "baozi_time";
const TIME_RANGE_KEY = "baozi_time_range";
const TIME_TARGET_KEY = "baozi_time_target"; // 当天随机挑好的时间，格式 "YYYY-MM-DD HH:MM|HH:MM-HH:MM"
const TIME_DONE_KEY = "baozi_time_done"; // 自动签到今天已跑过的日期
const MANUAL_DONE_KEY = "baozi_manual_done"; // 手动运行一次今天已跑过的日期
const DEFAULT_TIME_MIN = 9 * 60; // 默认 09:00

// 开关值可能是 "true"/true/"1"/1，都当作开
function isTrue(v) {
  return v === true || v === "true" || v === 1 || v === "1";
}
// 本地日期 YYYY-MM-DD（不用 toISOString，那是 UTC 日期，凌晨会差一天）
function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}
// 现在是今天的第几分钟（本地时间）
function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
// "HH:MM" 转分钟，非法返回 null
function parseHM(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}
// 分钟转 "HH:MM"
function fmtHM(min) {
  const h = Math.floor(min / 60), mi = min % 60;
  return String(h).padStart(2, "0") + ":" + String(mi).padStart(2, "0");
}
// 今天的目标签到时间（分钟）。未启用或配置非法时回落到 09:00
function todayTargetMin() {
  if (!isTrue(read(TIME_ENABLED_KEY))) return DEFAULT_TIME_MIN;
  const mode = (read(TIME_MODE_KEY) || "").trim();
  if (mode === "fixed") {
    const t = parseHM(read(TIME_KEY));
    return t === null ? DEFAULT_TIME_MIN : t;
  }
  if (mode === "random") {
    const range = (read(TIME_RANGE_KEY) || "").trim();
    const parts = range.split("-");
    if (parts.length !== 2) return DEFAULT_TIME_MIN;
    const start = parseHM(parts[0]), end = parseHM(parts[1]);
    if (start === null || end === null || end <= start) return DEFAULT_TIME_MIN;
    const today = todayStr();
    const stored = read(TIME_TARGET_KEY);
    if (stored) {
      const sp = stored.split("|");
      if (sp.length === 2 && sp[0].slice(0, 10) === today && sp[1] === range) {
        const t = parseHM(sp[0].slice(11));
        if (t !== null) return t;
      }
    }
    const pick = start + Math.floor(Math.random() * (end - start + 1));
    $persistentStore.write(today + " " + fmtHM(pick) + "|" + range, TIME_TARGET_KEY);
    return pick;
  }
  return DEFAULT_TIME_MIN;
}
// 自动定时是否该跑：目标时间起 60 分钟内且今天还没跑过（窗口外不跑，避免打开 Loon 时补跑）
function manualOn() {
  try {
    if (typeof $argument === "undefined" || !$argument) return false;
    const v = $argument["manualRun"];
    return v === true || v === "true";
  } catch (e) { return false; }
}
function shouldRunAuto() {
  const today = todayStr();
  if (read(TIME_DONE_KEY) === today) return false;
  const target = todayTargetMin();
  const now = nowMin();
  return now >= target && now < target + 60;
}

// 网络异常时重试：最多 2 次，间隔 3 秒；HTTP 响应（哪怕是业务失败）不重试
function httpReq(method, opts, cb) {
  var tries = 0;
  opts.timeout = 20000; // Loon 的 timeout 单位是毫秒，不是秒
  function go() {
    function done(e, r, d) {
      if (e) {
        tries++;
        if (tries <= 2) { console.log("[包子签到] 请求异常，第 " + tries + " 次重试"); setTimeout(go, 3000); return; }
      }
      cb(e, r, d);
    }
    if (method === "POST") $httpClient.post(opts, done); else $httpClient.get(opts, done);
  }
  go();
}
// 把 Loon 的长错误串缩成一句人话
function shortErr(e) {
  var s = String(e || "");
  if (/timeout/i.test(s)) return "请求超时";
  if (/cancel/i.test(s)) return "请求被取消";
  if (/not connected|offline|network connection/i.test(s)) return "网络未连接";
  if (/dns|host/i.test(s)) return "域名解析失败";
  return s.length > 30 ? s.slice(0, 30) + "…" : s;
}

// 去标签后的纯文本：签到句在 HTML 里被 <b> 标签切断，直接在原文上匹配不到
function plainText(html) {
  var s = String(html || "");
  s = s.replace(/<script[\s\S]*?<\/script>/gi, " ");
  s = s.replace(/<style[\s\S]*?<\/style>/gi, " ");
  s = s.replace(/<[^>]+>/g, "");
  s = s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  s = s.replace(/\s+/g, " ");
  return s;
}
// 解析签到页：返回 {expired, already, reward, streak, total, todayComplete}
function parseAttendance(body) {
  var raw = String(body || "");
  var text = plainText(raw);
  var out = { expired: false, already: false, reward: null, streak: null, total: null, todayComplete: false };
  // 未登录：页面不是已登录状态，或跳登录页
  var title = "";
  var tm = raw.match(/<title>([^<]*)<\/title>/i);
  if (tm) title = tm[1];
  if (raw.indexOf("is-authenticated") === -1 && text.indexOf("欢迎回来") === -1) {
    if (/登录/.test(title) || raw.indexOf("login.php") !== -1 || /请先登录|需要登录|登录后才能/.test(text)) {
      out.expired = true;
      return out;
    }
    if (/Cloudflare|Attention Required|人机验证/.test(text) && text.indexOf("签到") === -1) {
      out.expired = true;
      return out;
    }
  }
  // 当天已签的说法（新签成功的页面里没有这句）
  if (/已经签到|今日已签到|今天已经签到|今日已签/.test(text)) out.already = true;
  // 新签奖励：这是您的第 5 次签到，已连续签到 5 天，本次签到获得 500 个魔力值
  var m1 = text.match(/第\s*(\d+)\s*次签到/);
  var m2 = text.match(/已连续签到\s*(\d+)\s*天/);
  var m3 = text.match(/本次签到获得\s*([\d,]+)\s*个魔力值/);
  if (m1) out.total = parseInt(m1[1], 10);
  if (m2) out.streak = parseInt(m2[1], 10);
  if (m3) out.reward = parseInt(m3[1].replace(/,/g, ""), 10);
  // 日历里当天 attendance-complete：抓包 2026-12-05 的页面里当天就是 complete 且 title 是当天奖励
  var today = todayStr();
  var calRe = new RegExp('"start":"' + today + '"[^}]*attendance-complete');
  if (calRe.test(raw)) out.todayComplete = true;
  return out;
}

// 收集全部账号：账号1/2/3（固定栏位）+ 多账号文本框
// 多账号每行一个完整 Cookie；名字和账号之间用中文分号隔开：小号；Cookie
// 名字里不要带 @、= 号；Cookie 里一定有 = 号
function looksLikeCred(rest, nm) {
  if (!nm || !rest) return false;
  if (nm.indexOf("=") !== -1 || nm.indexOf(";") !== -1 || nm.indexOf("@") !== -1) return false;
  if (nm.length > 20) return false;
  if (rest.indexOf("=") === -1) return false;
  return rest.length >= 10;
}
function splitName(line) {
  var label = null, cred = line;
  var bar = line.indexOf("|");
  if (bar > 0) {
    var nm = line.slice(0, bar).trim();
    var rest = line.slice(bar + 1).trim();
    if (nm && rest) { label = nm; cred = rest; }
  } else {
    var semi = line.indexOf("；");
    if (semi > 0) {
      var nm2 = line.slice(0, semi).trim();
      var rest2 = line.slice(semi + 1).trim();
      if (looksLikeCred(rest2, nm2)) { label = nm2; cred = rest2; }
    }
  }
  return { label: label, cred: cred };
}
function collectAccounts() {
  var list = [];
  for (var n = 0; n < 3; n++) {
    var suf = n === 0 ? "" : String(n + 1);
    var cookie = (read(COOKIE_KEY + suf) || "").trim();
    var name = (read(NAME_KEY + suf) || "").trim();
    var label = name || ("账号" + (n + 1));
    if (!cookie) continue;
    list.push({ label: label, cookie: cookie });
  }
  var lines = (read(EXTRA_KEY) || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    var sp = splitName(line);
    var label2 = sp.label || ("账号" + (list.length + 1));
    var ck = (sp.cred || "").trim();
    if (!ck || ck.indexOf("=") === -1) continue;
    list.push({ label: label2, cookie: ck });
  }
  return list;
}

var accounts = collectAccounts();
var results = [];
var idx = 0;

function processNext() {
  if (idx >= accounts.length) { finish(); return; }
  var acct = accounts[idx++];
  runAccount(acct, processNext);
}

function runAccount(acct, next) {
  if (!acct.cookie) {
    results.push(acct.label + "：Cookie 为空，打开签到页重新抓取");
    next(); return;
  }
  // 签到就是打开签到页本身：GET /attendance.php，服务器直接签到
  httpReq("GET", {
    url: ATTENDANCE_URL,
    headers: {
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Referer": MESSAGES_URL,
      "User-Agent": UA,
      "Cookie": acct.cookie
    }
  }, function (e, r, d) {
    if (e) { results.push(acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    var status = r && r.status;
    if (status === 301 || status === 302) {
      results.push(acct.label + "：Cookie 已失效，打开一次签到页重新抓取");
      next(); return;
    }
    if (status && status !== 200) {
      results.push(acct.label + "：签到失败，HTTP " + status);
      next(); return;
    }
    var parsed = parseAttendance(d);
    if (parsed.expired) {
      results.push(acct.label + "：Cookie 已失效，打开一次签到页重新抓取");
      next(); return;
    }
    if (parsed.already) {
      results.push(acct.label + "：今日已签到");
      next(); return;
    }
    if (parsed.reward !== null) {
      var tail = "签到成功，本次 +" + parsed.reward + " 魔力";
      if (parsed.streak !== null) tail += "，连签 " + parsed.streak + " 天";
      if (parsed.total !== null) tail += "（第 " + parsed.total + " 次）";
      results.push(acct.label + "：" + tail);
      next(); return;
    }
    if (parsed.todayComplete) {
      results.push(acct.label + "：今日已签到");
      next(); return;
    }
    results.push(acct.label + "：签到失败，服务器返回无法解析（HTTP " + status + "）");
    next();
  });
}

function finish() {
  // 跑完一轮就写 done，不管成功失败（失败也不再每分钟重试）
  $persistentStore.write(todayStr(), TIME_DONE_KEY);
  if (results.length === 0) {
    $notification.post(NAME + "签到", "还没填账号", "打开签到页一次自动抓取 Cookie，或在 BoxJs 里粘贴 Cookie");
  } else {
    $notification.post(NAME + "签到", "共 " + results.length + " 个账号", results.join("\n"));
  }
  if (manualOn()) $persistentStore.write(todayStr(), MANUAL_DONE_KEY);
  $done({});
}

function main() {
  try {
    if (manualOn()) {
      // 手动运行不拦截：手动权限大于自动，只要开了手动开关就跑（跑完需手动关开关）
      // 先发一条开始通知，避免中途被杀时全程没有任何通知
      try {
        var _now = new Date();
        var _startText = String(_now.getHours()).padStart(2, "0") + ":" + String(_now.getMinutes()).padStart(2, "0");
        $notification.post(NAME + "签到", "手动开始 " + _startText, "手动触发已收到，正在跑签到…跑完会再发一条汇总");
      } catch (e) {}
      runAll();
    } else if (shouldRunAuto()) {
      runAll();
    } else {
      $done({});
    }
  } catch (err) {
    $persistentStore.write(todayStr(), TIME_DONE_KEY);
    $notification.post(NAME + "签到", "签到异常", String(err && err.message ? err.message : err));
    $done({});
  }
}
function runAll() {
  if (accounts.length === 0) { finish(); return; }
  processNext();
}
main();
