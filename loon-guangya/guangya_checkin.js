// 光鸭·臻影社每日签到：Cookie + nonce 抓取方式（登录有拼图滑块，脚本不做账号密码登录）
// 账号1/2/3：guangya_cookie(+2/+3) + guangya_nonce(+2/+3) + guangya_checkin_nonce(+2/+3)，打开用户中心自动抓取到账号1，或在 BoxJs 里粘贴
// 多账号：guangya_accounts，每行一个完整 Cookie，可在后面加中文分号再写 nonce 和 _wpnonce：Cookie；nonce；_wpnonce
// 通知：固定账号名 guangya_name(+2/+3)，不填显示 账号1/2/3
// 接口（用户 Loon 抓包 2026-11-30 00:16 确认，账号 xunuo，连签 3 天）：
//   状态/查签到：POST /wp-admin/admin-ajax.php，action=get_current_user（返回 {"is_logged_in":true,"user_data":{"user_login":"xunuo",...}}）
//   刷新签到日历：POST /wp-admin/admin-ajax.php，action=zy_checkin_calendar&nonce=<data-nonce>
//     返回 {"html":"<div class=\"zy-checkin\" data-nonce=\"...\" data-checkin-nonce=\"...\" data-checked=\"0\">...","error":false}
//     data-checked 为 1 表示今日已签到；返回的 html 里带当天最新的 data-nonce / data-checkin-nonce，签到前先用它刷新
//   签到：POST /wp-admin/admin-ajax.php，action=user_checkin&nonce=<data-nonce>&_wpnonce=<data-checkin-nonce>
//     成功 {"msg":"连续签到成功！ 积分+3 经验值+3","data":{"integral":3,"points":3,"time":"2026-11-30 00:16:52"},"continuous_day":3,"error":false}
//     奖励按连签天数给：第 1 天 +1，第 3 天 +3；签到本身不弹滑块
//   nonce 是 WordPress nonce，约 12 小时一换；每次刷新日历都会返回新 nonce，脚本签到成功后会把新 nonce 存回，下次直接用
//   nonce 过期 / Cookie 失效时，打开一次用户中心 https://www.guangya.net/user/ 重新抓取
// 注意：GET /user/ 返回的是宝塔 WAF 解密页（JS 解密后才出真页面），$httpClient 拿不到页面里的 nonce，
//   所以不要用 GET 取 nonce；nonce 只从抓包和 zy_checkin_calendar 返回的 html 里拿
// 网络异常自动重试 2 次（间隔 3 秒，单次超时 20 秒），通知里只显示简短原因，不写 Cookie / nonce 值
const HOST = "https://www.guangya.net";
const AJAX_URL = HOST + "/wp-admin/admin-ajax.php";
const USER_URL = HOST + "/user/";
const COOKIE_KEY = "guangya_cookie";
const NONCE_KEY = "guangya_nonce";
const CHECKIN_NONCE_KEY = "guangya_checkin_nonce";
const EXTRA_KEY = "guangya_accounts";
const NAME_KEY = "guangya_name";
const NAME = "光鸭";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1";

function read(k) { return $persistentStore.read(k) || ""; }

// ---------- 自定义签到时间 ----------
// BoxJs 设置：
// guangya_time_enabled：开关，启用自定义签到时间（默认关 = 每天 09:00）
// guangya_time_mode：fixed = 指定时间 / random = 时间区间随机
// guangya_time：指定时间 "HH:MM"，如 09:30
// guangya_time_range：时间区间 "HH:MM-HH:MM"，如 08:00-10:00
const TIME_ENABLED_KEY = "guangya_time_enabled";
const TIME_MODE_KEY = "guangya_time_mode";
const TIME_KEY = "guangya_time";
const TIME_RANGE_KEY = "guangya_time_range";
const TIME_TARGET_KEY = "guangya_time_target"; // 当天随机挑好的时间，格式 "YYYY-MM-DD HH:MM|HH:MM-HH:MM"
const TIME_DONE_KEY = "guangya_time_done"; // 自动签到今天已跑过的日期
const MANUAL_DONE_KEY = "guangya_manual_done"; // 手动运行一次今天已跑过的日期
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
// 手动运行开关：没传参数时默认关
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

function parseBody(data) {
  try { return JSON.parse(data); } catch (e) { return null; }
}
// 网络异常时重试：最多 2 次，间隔 3 秒；HTTP 响应（哪怕是业务失败）不重试
function httpReq(method, opts, cb) {
  var tries = 0;
  opts.timeout = 20000; // Loon 的 timeout 单位是毫秒，不是秒
  function go() {
    function done(e, r, d) {
      if (e) {
        tries++;
        if (tries <= 2) { console.log("[光鸭签到] 请求异常，第 " + tries + " 次重试"); setTimeout(go, 3000); return; }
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
function ajaxHeaders(acct) {
  return {
    "Accept": "*/*",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "Origin": HOST,
    "Referer": USER_URL,
    "User-Agent": UA,
    "Cookie": acct.cookie
  };
}
function postForm(acct, body, cb) {
  var h = ajaxHeaders(acct);
  httpReq("POST", { url: AJAX_URL, headers: h, body: body }, cb);
}
// 从日历 html 里取 data-nonce / data-checkin-nonce / data-checked
function parseCalendarHtml(html) {
  if (!html) return null;
  var nonce = null, checkinNonce = null, checked = null;
  var m1 = String(html).match(/data-nonce="([^"]+)"/);
  var m2 = String(html).match(/data-checkin-nonce="([^"]+)"/);
  var m3 = String(html).match(/data-checked="(\d)"/);
  if (m1) nonce = m1[1];
  if (m2) checkinNonce = m2[1];
  if (m3) checked = m3[1];
  if (!nonce && !checkinNonce && checked === null) return null;
  return { nonce: nonce, checkinNonce: checkinNonce, checked: checked };
}
function isAlreadySignedMsg(msg) {
  var s = String(msg || "");
  return s.indexOf("已签") !== -1 || s.indexOf("already") !== -1;
}

// 收集全部账号：账号1/2/3（固定栏位，Cookie + nonce + _wpnonce）+ 多账号文本框
// 多账号每行一个完整 Cookie，后面可加中文分号再写 nonce 和 _wpnonce：Cookie；nonce；_wpnonce
// 名字和账号之间用中文分号隔开：小号；Cookie / 小号；Cookie；nonce；_wpnonce
// 账号本身也用中文分号，所以只有剩下那段像一个完整账号、且名字那段不像账号的一部分时，才把第一个中文分号当名字分隔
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
    list.push({ label: label, cookie: cookie, nonce: (read(NONCE_KEY + suf) || "").trim(), checkinNonce: (read(CHECKIN_NONCE_KEY + suf) || "").trim(), saveNonce: (function (s) {
      return function (nonce, checkinNonce) {
        if (nonce) $persistentStore.write(nonce, NONCE_KEY + s);
        if (checkinNonce) $persistentStore.write(checkinNonce, CHECKIN_NONCE_KEY + s);
      };
    })(suf) });
  }
  var lines = (read(EXTRA_KEY) || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    var sp = splitName(line);
    var label2 = sp.label || ("账号" + (list.length + 1));
    var parts = sp.cred.split("；");
    var ck = (parts[0] || "").trim();
    if (!ck || ck.indexOf("=") === -1) continue;
    list.push({
      label: label2, cookie: ck,
      nonce: (parts[1] || "").trim(), checkinNonce: (parts[2] || "").trim(),
      saveNonce: function () {}
    });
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
    results.push(acct.label + "：Cookie 为空，打开用户中心重新抓取");
    next(); return;
  }
  checkLogin(acct, next);
}

// 先查登录状态：Cookie 失效就不用再往下试了
function checkLogin(acct, next) {
  postForm(acct, "action=get_current_user", function (e, r, d) {
    if (e) { results.push(acct.label + "：查询登录状态网络异常，" + shortErr(e)); next(); return; }
    var body = parseBody(d);
    if (!body || typeof body.is_logged_in === "undefined") {
      results.push(acct.label + "：查询登录状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    if (body.is_logged_in !== true) {
      results.push(acct.label + "：Cookie 已失效，打开一次用户中心重新抓取");
      next(); return;
    }
    refreshCalendar(acct, next);
  });
}

// 刷新签到日历：既是查今天签没签，也是拿当天最新的 nonce
function refreshCalendar(acct, next) {
  postForm(acct, "action=zy_checkin_calendar&nonce=" + encodeURIComponent(acct.nonce || ""), function (e, r, d) {
    if (e) { results.push(acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    var body = parseBody(d);
    var cal = body ? parseCalendarHtml(body.html) : null;
    if (!cal) {
      // 日历没返回可用 html：可能是 nonce 过期；直接用存的 nonce 试一次签到，服务器会告诉今天签没签
      if (acct.nonce && acct.checkinNonce) { doCheckin(acct, next, 0); return; }
      results.push(acct.label + "：查询签到状态失败，打开一次用户中心重新抓取 nonce");
      next(); return;
    }
    // 日历返回了新 nonce，先存起来（下次直接用），再按 data-checked 判断
    if (cal.nonce) acct.nonce = cal.nonce;
    if (cal.checkinNonce) acct.checkinNonce = cal.checkinNonce;
    if (acct.saveNonce) acct.saveNonce(cal.nonce, cal.checkinNonce);
    if (cal.checked === "1") {
      results.push(acct.label + "：今日已签到");
      next(); return;
    }
    doCheckin(acct, next, 0);
  });
}

function doCheckin(acct, next, retry) {
  if (!acct.nonce || !acct.checkinNonce) {
    results.push(acct.label + "：nonce 缺失，打开一次用户中心重新抓取");
    next(); return;
  }
  postForm(acct, "action=user_checkin&nonce=" + encodeURIComponent(acct.nonce) + "&_wpnonce=" + encodeURIComponent(acct.checkinNonce), function (e, r, d) {
    if (e) { results.push(acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    var body = parseBody(d);
    if (!body) {
      results.push(acct.label + "：签到失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    var msg = String(body.msg || body.message || "");
    if (body.error === false) {
      var tail = "";
      if (typeof body.continuous_day === "number") tail += "，连签 " + body.continuous_day + " 天";
      results.push(acct.label + "：签到成功，" + msg + tail);
      next(); return;
    }
    if (isAlreadySignedMsg(msg)) {
      results.push(acct.label + "：今日已签到");
      next(); return;
    }
    // nonce 过期时再刷新一次日历拿新 nonce，重试一次
    if (retry < 1 && /nonce|校验|过期|invalid|forbidden/i.test(msg)) {
      refreshCalendarRetry(acct, next);
      return;
    }
    results.push(acct.label + "：签到失败，" + (msg || ("HTTP " + (r && r.status))));
    next();
  });
}
function refreshCalendarRetry(acct, next) {
  postForm(acct, "action=zy_checkin_calendar&nonce=" + encodeURIComponent(acct.nonce || ""), function (e, r, d) {
    var body = parseBody(d);
    var cal = body ? parseCalendarHtml(body.html) : null;
    if (cal && cal.nonce && cal.checkinNonce) {
      acct.nonce = cal.nonce;
      acct.checkinNonce = cal.checkinNonce;
      if (acct.saveNonce) acct.saveNonce(cal.nonce, cal.checkinNonce);
      if (cal.checked === "1") { results.push(acct.label + "：今日已签到"); next(); return; }
      doCheckin(acct, next, 1);
      return;
    }
    results.push(acct.label + "：签到失败，nonce 已过期，打开一次用户中心重新抓取");
    next();
  });
}

function finish() {
  // 跑完一轮就写 done，不管成功失败（失败也不再每分钟重试）
  $persistentStore.write(todayStr(), TIME_DONE_KEY);
  if (results.length === 0) {
    $notification.post(NAME + "签到", "还没填账号", "打开用户中心一次自动抓取 Cookie，或在 BoxJs 里粘贴 Cookie");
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
