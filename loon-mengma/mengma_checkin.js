// MengMa 每日签到 + 盲盒抽奖：Authorization 请求头抓取方式（登录是 LinuxDO OAuth / 邮箱+密码，脚本不做账号密码登录）
// 账号1/2/3：mengma_token(+2/+3)，打开签到页 https://mengmaai.pro/checkin 一次自动抓取到账号1，或在 BoxJs 里粘贴完整的 Authorization 请求头值
// 多账号：mengma_accounts，每行一个完整的 Authorization 请求头值；行首加 名字和一个中文分号可自定义通知里的名字（以前 名字| 的写法也还能用）
// 通知：固定账号名 mengma_name(+2/+3)，不填显示 账号1/2/3
// 状态：GET /api/v1/checkin/status?timezone=Asia%2FShanghai
//   返回 {"code":0,"data":{"config":{"daily_balance_min":10,"daily_balance_max":15,"daily_chances":1,"streak_bonus_every":7,"streak_bonus_balance":5,"streak_bonus_chances":1,"lottery_enabled":true},"state":{"chances":0,"current_streak":2},"balance":62.16,"today":"2026-12-05","checked_in_today":false}}
//   checked_in_today 为 true 表示今日已签到；state.chances 是剩余抽奖机会
// 签到：POST /api/v1/checkin/checkin，无请求体
//   成功返回 {"code":0,"data":{"checkin_date":"2026-12-05","streak":3,"reward_balance":11.08,"chances_awarded":1,"chances":1,"balance":73.24}}
// 抽奖（盲盒）：POST /api/v1/checkin/draw，无请求体
//   成功返回 {"code":0,"data":{"draw":{"prize_id":1,"prize_name":"谢谢参与","prize_type":"none","amount":0},"chances":0,"balance":73.24}}
// 认证：Authorization 请求头（抓取时原样保存，签到时原样发送）；401 表示 Token 已过期，打开签到页重新抓取
// 奖励：签到每天 10~15 余额；连签每 7 天 +5 余额 +1 抽奖机会；每次签到给 1 次抽奖机会；盲盒奖品 1/2/5/10/20/50 余额或谢谢参与
// 网络异常自动重试 2 次（间隔 3 秒，单次超时 60 秒），通知里只显示简短原因，不写 Token 值
const HOST = "https://mengmaai.pro";
const CHECKIN_PAGE = HOST + "/checkin";
const TOKEN_KEY = "mengma_token";
const EXTRA_KEY = "mengma_accounts";
const NAME_KEY = "mengma_name";
const NAME = "MengMa";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1";

function read(k) { return $persistentStore.read(k) || ""; }

// ---------- 自定义签到时间 ----------
// BoxJs 设置：
// mengma_time_enabled：开关，启用自定义签到时间（默认关 = 每天 09:00）
// mengma_time_mode：fixed = 指定时间 / random = 时间区间随机
// mengma_time：指定时间 "HH:MM"，如 09:30
// mengma_time_range：时间区间 "HH:MM-HH:MM"，如 08:00-10:00
const TIME_ENABLED_KEY = "mengma_time_enabled";
const TIME_MODE_KEY = "mengma_time_mode";
const TIME_KEY = "mengma_time";
const TIME_RANGE_KEY = "mengma_time_range";
const TIME_TARGET_KEY = "mengma_time_target"; // 当天随机挑好的时间，格式 "YYYY-MM-DD HH:MM|HH:MM-HH:MM"
const TIME_DONE_KEY = "mengma_time_done"; // 自动签到今天已跑过的日期
const MANUAL_DONE_KEY = "mengma_manual_done"; // 手动运行一次今天已跑过的日期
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

function parseBody(data) {
  try { return JSON.parse(data); } catch (e) { return null; }
}
function fmtNum(n) {
  if (typeof n !== "number") return String(n);
  return String(Math.round(n * 100) / 100);
}
// 网络异常时重试：最多 2 次，间隔 3 秒；HTTP 响应（哪怕是业务失败）不重试
function httpReq(method, opts, cb) {
  var tries = 0;
  opts.timeout = 60000; // Loon 的 timeout 单位是毫秒，不是秒
  function go() {
    function done(e, r, d) {
      if (e) {
        tries++;
        if (tries <= 2) { console.log("[MengMa签到] 请求异常，第 " + tries + " 次重试"); setTimeout(go, 3000); return; }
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
  return { "Accept": "application/json, text/plain, */*", "User-Agent": UA, "Referer": CHECKIN_PAGE, "Authorization": acct.token };
}
// 判断响应是不是“已经签过”：只看 checked_in_today 和文案
function isAlreadySigned(body) {
  if (!body) return false;
  var d = body.data || body;
  if (d.checked_in_today === true) return true;
  var msg = String(body.msg || body.message || d.msg || d.message || "");
  return msg.indexOf("已签") !== -1 || msg.indexOf("already") !== -1;
}

// 收集全部账号：账号1/2/3（固定栏位）+ 多账号文本框（每行一个完整的 Authorization 请求头值）
// 名字和账号之间用中文分号隔开：小号；Token
// 名字里不要带 @、= 号；Token 里有 = 号的账号，还用老写法 名字|Token
function looksLikeCred(rest, nm) {
  if (!nm || !rest) return false;
  if (nm.indexOf("=") !== -1 || nm.indexOf(";") !== -1 || nm.indexOf("@") !== -1) return false;
  if (nm.length > 20) return false;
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
      // 名字用中文分号隔开：小号；Token（名字里不要带 @、= 号）
      var semi = line.indexOf("；");
      if (semi > 0) {
        var nm2 = line.slice(0, semi).trim();
        var rest2 = line.slice(semi + 1).trim();
        if (looksLikeCred(rest2, nm2)) { label = nm2; cred = rest2; }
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
    results.push(acct.label + "：Token 为空，打开签到页重新抓取");
    next(); return;
  }
  checkStatus(acct, next);
}

function checkStatus(acct, next) {
  httpReq("GET", {
    url: HOST + "/api/v1/checkin/status?timezone=Asia%2FShanghai",
    headers: headersFor(acct)
  }, function (e, r, d) {
    if (e) { results.push(acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { results.push(acct.label + "：Token 已过期，打开签到页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body || body.code !== 0 || !body.data || typeof body.data.checked_in_today === "undefined") {
      results.push(acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    var data = body.data;
    if (data.checked_in_today) {
      var tail = "";
      if (data.state && typeof data.state.current_streak === "number") tail += "，连签 " + data.state.current_streak + " 天";
      if (typeof data.balance === "number") tail += "，余额 " + fmtNum(data.balance);
      var chances = (data.state && typeof data.state.chances === "number") ? data.state.chances : 0;
      if (chances > 0) {
        results.push(acct.label + "：今日已签到" + tail + "，还有 " + chances + " 次抽奖机会");
        doDraw(acct, chances, results.length - 1, next);
      } else {
        results.push(acct.label + "：今日已签到" + tail + "，抽奖机会已用完");
        next();
      }
      return;
    }
    claim(acct, next);
  });
}

function claim(acct, next) {
  httpReq("POST", {
    url: HOST + "/api/v1/checkin/checkin",
    headers: headersFor(acct),
    body: ""
  }, function (e, r, d) {
    if (e) { results.push(acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { results.push(acct.label + "：Token 已过期，打开签到页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (isAlreadySigned(body)) {
      var dd = body && body.data ? body.data : null;
      var tail = "";
      if (dd && typeof dd.balance === "number") tail += "，余额 " + fmtNum(dd.balance);
      results.push(acct.label + "：今日已签到" + tail);
      next(); return;
    }
    if (!body || body.code !== 0 || !body.data) {
      var msg = body ? String(body.msg || body.message || "") : "";
      results.push(acct.label + "：签到失败，" + (msg || ("服务器返回无法解析（HTTP " + (r && r.status) + "）")));
      next(); return;
    }
    var data = body.data;
    var line = acct.label + "：签到成功，+" + fmtNum(data.reward_balance) + " 余额";
    if (typeof data.streak === "number") line += "，连签 " + data.streak + " 天";
    if (typeof data.balance === "number") line += "，余额 " + fmtNum(data.balance);
    var chances = typeof data.chances === "number" ? data.chances : 0;
    if (chances > 0) {
      line += "，抽奖 " + chances + " 次";
      results.push(line);
      doDraw(acct, chances, results.length - 1, next);
    } else {
      results.push(line);
      next();
    }
  });
}

// 抽奖：机会用完或到上限（每轮最多 3 次）就停；每次抽奖结果追加到同一行
function doDraw(acct, chances, lineIdx, next) {
  var left = chances;
  var done = 0;
  function one() {
    if (left <= 0 || done >= 3) { next(); return; }
    httpReq("POST", {
      url: HOST + "/api/v1/checkin/draw",
      headers: headersFor(acct),
      body: ""
    }, function (e, r, d) {
      if (e) { results[lineIdx] += "；抽奖网络异常，" + shortErr(e); next(); return; }
      if (r && r.status === 401) { results[lineIdx] += "；抽奖失败，Token 已过期，打开签到页重新抓取"; next(); return; }
      var body = parseBody(d);
      if (!body || body.code !== 0 || !body.data || !body.data.draw) {
        var msg = body ? String(body.msg || body.message || "") : "";
        results[lineIdx] += "；抽奖失败，" + (msg || ("服务器返回无法解析（HTTP " + (r && r.status) + "）"));
        next(); return;
      }
      var draw = body.data.draw;
      var prize = draw.prize_name || "";
      if (typeof draw.amount === "number" && draw.amount > 0) prize += " +" + fmtNum(draw.amount) + " 余额";
      results[lineIdx] += "；盲盒：" + prize;
      if (typeof body.data.balance === "number") results[lineIdx] += "，余额 " + fmtNum(body.data.balance);
      left = typeof body.data.chances === "number" ? body.data.chances : left - 1;
      done++;
      one();
    });
  }
  one();
}

function finish() {
  // 跑完一轮就写 done，不管成功失败（失败也不再每分钟重试）
  $persistentStore.write(todayStr(), TIME_DONE_KEY);
  if (results.length === 0) {
    $notification.post(NAME + "签到", "还没填账号", "打开签到页一次自动抓取 Token，或在 BoxJs 里粘贴 Authorization 请求头值");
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
      $notification.post(NAME + "签到", "手动开始", "手动签到已开始");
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
