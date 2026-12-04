// Yeelo (YeeImagine) 每日签到：Authorization 抓取方式（登录是 LinuxDO OAuth，脚本不做账号密码登录）
// 账号1/2/3：yeelo_token(+2/+3)，打开用户中心 https://demo.yeelo.fun/admin/user-info 自动抓取到账号1，或在 BoxJs 里粘贴 Authorization 请求头
// 多账号：yeelo_accounts，每行一个 Authorization 请求头；行首加 名字和一个中文分号可自定义通知里的名字（以前 名字| 的写法也还能用）
// 通知：固定账号名 yeelo_name(+2/+3)，不填显示 账号1/2/3
// 状态：GET /api/daily-checkin/status
//   返回 {"checkedInToday":false,"currentDate":"2026-12-05","today":null,"month":{"checkedCount":2,"checkedDates":["2026-12-03","2026-12-04"],"records":[{"date":"2026-12-03","creditAmount":18},{"date":"2026-12-04","creditAmount":10}]},"rewardCredit":10,"quotaKey":"draw_credits","balance":38}
//   checkedInToday 为 true 表示今日已签到；today 为 null 表示今天还没签
// 签到（运气签到，随机模式）：POST /api/daily-checkin，JSON 体 {"mode":"random"}
//   成功返回 {"message":"随机签到成功，获得 7 Credit（3 天有效）","adjustment":{"deltaAmount":7,"balanceBefore":38,"balanceAfter":45},"checkedInToday":true,"today":{"date":"2026-12-05","creditAmount":7},"balance":45}
// 认证：Authorization 请求头（原样发送）；401 表示 Token 已过期，打开用户中心重新抓取
// 奖励是 draw_credits，3 天有效；固定奖励 10 Credit，运气签到随机给（抓包：2026-12-03 +18、2026-12-04 +10、2026-12-05 +7）
// 网络异常自动重试 2 次（间隔 3 秒，单次超时 60 秒），通知里只显示简短原因，不写 Token 值
const HOST = "https://demo.yeelo.fun";
const USER_INFO = HOST + "/admin/user-info";
const TOKEN_KEY = "yeelo_token";
const EXTRA_KEY = "yeelo_accounts";
const NAME_KEY = "yeelo_name";
const NAME = "Yeelo";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1";

function read(k) { return $persistentStore.read(k) || ""; }

// ---------- 自定义签到时间 ----------
// BoxJs 设置：
// yeelo_time_enabled：开关，启用自定义签到时间（默认关 = 每天 09:00）
// yeelo_time_mode：fixed = 指定时间 / random = 时间区间随机
// yeelo_time：指定时间 "HH:MM"，如 09:30
// yeelo_time_range：时间区间 "HH:MM-HH:MM"，如 08:00-10:00
const TIME_ENABLED_KEY = "yeelo_time_enabled";
const TIME_MODE_KEY = "yeelo_time_mode";
const TIME_KEY = "yeelo_time";
const TIME_RANGE_KEY = "yeelo_time_range";
const TIME_TARGET_KEY = "yeelo_time_target"; // 当天随机挑好的时间，格式 "YYYY-MM-DD HH:MM|HH:MM-HH:MM"
const TIME_DONE_KEY = "yeelo_time_done"; // 自动签到今天已跑过的日期
const MANUAL_DONE_KEY = "yeelo_manual_done"; // 手动运行一次今天已跑过的日期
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
  opts.timeout = 60000; // Loon 的 timeout 单位是毫秒，不是秒
  function go() {
    function done(e, r, d) {
      if (e) {
        tries++;
        if (tries <= 2) { console.log("[Yeelo签到] 请求异常，第 " + tries + " 次重试"); setTimeout(go, 3000); return; }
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
function headersFor(acct) {
  return { "Accept": "application/json, text/plain, */*", "User-Agent": UA, "Referer": USER_INFO, "Authorization": acct.token };
}
// 从状态响应里取今天已签到的奖励（today 对象或本月记录里找当天）
function todayCredit(body) {
  if (!body) return null;
  if (body.today && typeof body.today.creditAmount === "number") return body.today.creditAmount;
  if (body.month && body.month.records) {
    var today = todayStr();
    for (var i = 0; i < body.month.records.length; i++) {
      if (body.month.records[i].date === today && typeof body.month.records[i].creditAmount === "number") {
        return body.month.records[i].creditAmount;
      }
    }
  }
  return null;
}
// 判断响应是不是“已经签过”：只看 checkedInToday 和文案；注意签到成功响应里
// checkedInToday:true 表示本次签成功，不是已签过，不能单凭它当成已签处理
function isAlreadySigned(body) {
  if (!body) return false;
  var msg = String(body.msg || body.message || body.error || "");
  return msg.indexOf("已签") !== -1 || msg.indexOf("already") !== -1;
}

// 收集全部账号：账号1/2/3（固定栏位）+ 多账号文本框（每行一个 Authorization 请求头）
// 名字和账号之间用中文分号隔开：小号；账号；密码 / 小号；Cookie / 小号；Token
// 账号本身也用中文分号，所以只有剩下那段像一个完整账号、且名字那段不像账号的一部分时，才把第一个中文分号当名字分隔
// 名字里不要带 @、= 号；密码里有 = 号或中文分号的账号，还用老写法 名字|账号
function looksLikeCred(rest, nm, allowToken) {
  if (!nm || !rest) return false;
  if (nm.indexOf("=") !== -1 || nm.indexOf(";") !== -1 || nm.indexOf("@") !== -1) return false;
  if (nm.length > 20) return false;
  var parts = rest.split("；");
  if (parts.length >= 2) {
    for (var i = 0; i < parts.length; i++) if (!parts[i].trim()) return false;
    return true;
  }
  if (rest.indexOf("=") !== -1 && rest.length >= 10) return true; // Cookie
  if (allowToken !== true) return false;
  // Authorization 请求头是 "Bearer <token>" 形式，中间有一个空格，也算合法 Token
  if (/^Bearer\s+\S+$/i.test(rest)) return true;
  return rest.length >= 10 && rest.indexOf(" ") === -1 && rest.indexOf("　") === -1 && rest.indexOf(";") === -1; // 裸 Token
}

function collectAccounts() {
  var list = [];
  for (var n = 0; n < 3; n++) {
    var suf = n === 0 ? "" : String(n + 1);
    var token = (read(TOKEN_KEY + suf) || "").trim();
    var name = (read(NAME_KEY + suf) || "").trim();
    var label = name || ("账号" + (n + 1));
    if (!token) continue;
    list.push({ label: label, token: token });
  }
  var lines = (read(EXTRA_KEY) || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    var label = "账号" + (list.length + 1);
    var cred = line;
    var bar = line.indexOf("|");
    if (bar > 0) {
      var nm = line.slice(0, bar).trim();
      var rest = line.slice(bar + 1).trim();
      if (nm && rest) { label = nm; cred = rest; }
    } else {
      // 名字用中文分号隔开：小号；账号；密码 / 小号；Cookie / 小号；Token（名字里不要带 @、= 号）
      var semi = line.indexOf("；");
      if (semi > 0) {
        var nm2 = line.slice(0, semi).trim();
        var rest2 = line.slice(semi + 1).trim();
        if (looksLikeCred(rest2, nm2, true)) { label = nm2; cred = rest2; }
      }
    }
    if (!cred) continue;
    list.push({ label: label, token: cred });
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
  if (!acct.token) {
    results.push(acct.label + "：Token 为空，打开用户中心重新抓取");
    next(); return;
  }
  checkStatus(acct, next);
}

function checkStatus(acct, next) {
  httpReq("GET", {
    url: HOST + "/api/daily-checkin/status",
    headers: headersFor(acct)
  }, function (e, r, d) {
    if (e) { results.push(acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { results.push(acct.label + "：Token 已过期，打开用户中心重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body || typeof body.checkedInToday === "undefined") {
      results.push(acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    if (body.checkedInToday) {
      var tail = "";
      var c = todayCredit(body);
      if (c !== null) tail += "，+" + c + " Credit";
      if (typeof body.balance === "number") tail += "，余额 " + body.balance + " Credit";
      results.push(acct.label + "：今日已签到" + tail);
      next(); return;
    }
    claim(acct, next);
  });
}

// 运气签到：POST /api/daily-checkin {"mode":"random"}
function claim(acct, next) {
  httpReq("POST", {
    url: HOST + "/api/daily-checkin",
    headers: (function () {
      var h = headersFor(acct);
      h["Content-Type"] = "application/json";
      return h;
    })(),
    body: JSON.stringify({ mode: "random" })
  }, function (e, r, d) {
    if (e) { results.push(acct.label + "：运气签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { results.push(acct.label + "：Token 已过期，打开用户中心重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body) {
      results.push(acct.label + "：运气签到失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    // 本次签成功：有 adjustment.deltaAmount 或 today.creditAmount
    var reward = null;
    if (body.adjustment && typeof body.adjustment.deltaAmount === "number") reward = body.adjustment.deltaAmount;
    else if (body.today && typeof body.today.creditAmount === "number") reward = body.today.creditAmount;
    if (reward !== null) {
      var tail = "，+" + reward + " Credit";
      var bal = null;
      if (body.adjustment && typeof body.adjustment.balanceAfter === "number") bal = body.adjustment.balanceAfter;
      else if (typeof body.balance === "number") bal = body.balance;
      if (bal !== null) tail += "，余额 " + bal + " Credit";
      results.push(acct.label + "：运气签到成功" + tail);
      next(); return;
    }
    if (isAlreadySigned(body)) {
      var tail2 = "";
      var c = todayCredit(body);
      if (c !== null) tail2 += "，+" + c + " Credit";
      if (typeof body.balance === "number") tail2 += "，余额 " + body.balance + " Credit";
      results.push(acct.label + "：今日已签到" + tail2);
      next(); return;
    }
    var msg = String(body.msg || body.message || body.error || "");
    results.push(acct.label + "：运气签到失败，" + (msg || ("HTTP " + (r && r.status))));
    next();
  });
}

function finish() {
  // 跑完一轮就写 done，不管成功失败（失败也不再每分钟重试）
  $persistentStore.write(todayStr(), TIME_DONE_KEY);
  if (results.length === 0) {
    $notification.post(NAME + "签到", "还没填账号", "打开用户中心一次自动抓取 Token，或在 BoxJs 里粘贴 Authorization 请求头");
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
      // 先发一条手动开始通知，静默退出或超时被杀也能留下跑过的证据
      $notification.post(NAME + "签到", "手动开始", "手动运行已开始，跑完记得关掉手动开关");
      runAll();
    } else if (!shouldRunAuto()) {
      $done({});
    } else {
      runAll();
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
