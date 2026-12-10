// 中转站签到合集：萌马 + Yeelo + 皮皮 + Orbitix + OmniAI + 大肥鱼，六站一次跑完，每站单独报结果
// 认证：全部 Token-only（Authorization 请求头原样发送），不做账号密码登录
//   萌马：打开 https://mengmaai.pro/checkin 抓取到 mengma_token（账号1）
//   Yeelo：打开 https://demo.yeelo.fun/admin/user-info 抓取到 yeelo_token（账号1）
//   皮皮：打开 https://img.pipiwangcom.com/ 抓取 Authorization + Cookie 到 pipi_token / pipi_cookie（账号1）
//   Orbitix：打开 https://new.orbitix.site/profile 抓取到 orbitix_token（账号1）
//   OmniAI：打开 https://sub.omniai.cc/custom/daily-checkin 抓取到 omniai_token（账号1）
//   大肥鱼：打开 https://apikey.casa/redeem 抓取到 apikey_token（账号1）
// 每站 3 个固定栏位 + 多账号文本框（每行一个 Authorization，行首加 名字和中文分号可自定义通知里的名字；皮皮多账号还可以在后面再加一个中文分号接 Cookie）
// 每站单独开关：抓取开关-站名、站名每日签到（自动）、手动运行一次-站名；手动只跑那一个站，不查 done 标志
// 区间签到：六站共用一个签到时间设置（relay_time_*），默认 09:00，目标时间起 60 分钟窗口内跑，每站单独写 done 标志，一站失败不影响其他站
// 网络异常自动重试 2 次（间隔 3 秒，单次超时 60 秒），通知里只显示简短原因，不写 Token 值
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1";
const START_MS = Date.now();
const DEADLINE_MS = 480000; // 整轮 480 秒上限，超时停下并汇总已跑完的结果

function read(k) { return $persistentStore.read(k) || ""; }

// ---------- 自定义签到时间（六站共用） ----------
// relay_time_enabled：开关，启用自定义签到时间（默认关 = 每天 09:00）
// relay_time_mode：fixed = 指定时间 / random = 时间区间随机
// relay_time：指定时间 "HH:MM"，如 09:30
// relay_time_range：时间区间 "HH:MM-HH:MM"，如 08:00-10:00
const TIME_ENABLED_KEY = "relay_time_enabled";
const TIME_MODE_KEY = "relay_time_mode";
const TIME_KEY = "relay_time";
const TIME_RANGE_KEY = "relay_time_range";
const TIME_TARGET_KEY = "relay_time_target"; // 当天随机挑好的时间，格式 "YYYY-MM-DD HH:MM|HH:MM-HH:MM"
const DEFAULT_TIME_MIN = 9 * 60; // 默认 09:00

function isTrue(v) {
  return v === true || v === "true" || v === 1 || v === "1";
}
function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}
function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
function parseHM(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}
function fmtHM(min) {
  const h = Math.floor(min / 60), mi = min % 60;
  return String(h).padStart(2, "0") + ":" + String(mi).padStart(2, "0");
}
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

// ---------- 站点定义 ----------
var STATIONS = [
  { id: "mengma", name: "萌马", page: "https://mengmaai.pro/checkin", host: "https://mengmaai.pro",
    tokenKey: "mengma_token", cookieKey: "", nameKey: "mengma_name", extraKey: "mengma_accounts",
    doneKey: "relay_mengma_done", manualDoneKey: "relay_mengma_manual_done" },
  { id: "yeelo", name: "Yeelo", page: "https://demo.yeelo.fun/admin/user-info", host: "https://demo.yeelo.fun",
    tokenKey: "yeelo_token", cookieKey: "", nameKey: "yeelo_name", extraKey: "yeelo_accounts",
    doneKey: "relay_yeelo_done", manualDoneKey: "relay_yeelo_manual_done" },
  { id: "pipi", name: "皮皮", page: "https://img.pipiwangcom.com/", host: "https://img.pipiwangcom.com",
    tokenKey: "pipi_token", cookieKey: "pipi_cookie", nameKey: "pipi_name", extraKey: "pipi_accounts",
    doneKey: "relay_pipi_done", manualDoneKey: "relay_pipi_manual_done" },
  { id: "orbitix", name: "Orbitix", page: "https://new.orbitix.site/profile", host: "https://new.orbitix.site",
    tokenKey: "orbitix_token", cookieKey: "", nameKey: "orbitix_name", extraKey: "orbitix_accounts",
    doneKey: "relay_orbitix_done", manualDoneKey: "relay_orbitix_manual_done" },
  { id: "omniai", name: "OmniAI", page: "https://sub.omniai.cc/custom/daily-checkin", host: "https://sub.omniai.cc",
    tokenKey: "omniai_token", cookieKey: "", nameKey: "omniai_name", extraKey: "omniai_accounts",
    doneKey: "relay_omniai_done", manualDoneKey: "relay_omniai_manual_done" },
  { id: "apikey", name: "大肥鱼", page: "https://apikey.casa/redeem", host: "https://apikey.casa",
    tokenKey: "apikey_token", cookieKey: "", nameKey: "apikey_name", extraKey: "apikey_accounts",
    doneKey: "relay_apikey_done", manualDoneKey: "relay_apikey_manual_done" },
];
function stationById(id) {
  for (var i = 0; i < STATIONS.length; i++) if (STATIONS[i].id === id) return STATIONS[i];
  return null;
}
function argVal(key) {
  try {
    if (typeof $argument === "undefined" || !$argument) return undefined;
    return $argument[key];
  } catch (e) { return undefined; }
}
// 手动开关：manual_站名 为开的站（只跑这些站）
function manualStations() {
  var list = [];
  for (var i = 0; i < STATIONS.length; i++) {
    if (isTrue(argVal("manual_" + STATIONS[i].id))) list.push(STATIONS[i]);
  }
  return list;
}
// 自动开关：enable_站名，未传值时默认开
function enableOf(st) {
  var v = argVal("enable_" + st.id);
  if (v === undefined || v === null || v === "") return true;
  return isTrue(v);
}
// 自动：还有没跑过的站，且现在在目标时间起 60 分钟内
function pendingAutoStations() {
  var today = todayStr();
  var list = [];
  for (var i = 0; i < STATIONS.length; i++) {
    var st = STATIONS[i];
    if (!enableOf(st)) continue;
    if (read(st.doneKey) === today) continue;
    list.push(st);
  }
  return list;
}
function shouldRunAuto() {
  if (pendingAutoStations().length === 0) return false;
  var target = todayTargetMin();
  var now = nowMin();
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
        if (tries <= 2) { setTimeout(go, 3000); return; }
      }
      cb(e, r, d);
    }
    if (method === "POST") $httpClient.post(opts, done); else $httpClient.get(opts, done);
  }
  go();
}
function shortErr(e) {
  var s = String(e || "");
  if (/timeout/i.test(s)) return "请求超时";
  if (/cancel/i.test(s)) return "请求被取消";
  if (/not connected|offline|network connection/i.test(s)) return "网络未连接";
  if (/dns|host/i.test(s)) return "域名解析失败";
  return s.length > 30 ? s.slice(0, 30) + "…" : s;
}
function headersFor(st, acct) {
  var h = { "Accept": "application/json, text/plain, */*", "User-Agent": UA, "Referer": st.page, "Authorization": acct.token };
  if (acct.cookie) h["Cookie"] = acct.cookie;
  return h;
}
function isAlreadySigned(body) {
  if (!body) return false;
  var msg = String(body.msg || body.message || body.error || "");
  return msg.indexOf("已签") !== -1 || msg.indexOf("already") !== -1;
}
// 收集全部账号：账号1/2/3（固定栏位）+ 多账号文本框（每行一个完整的 Authorization 请求头值）
// 名字和账号之间用中文分号隔开：小号；Token；皮皮多账号还可以在后面再加一个中文分号接 Cookie
// 名字里不要带 @、= 号；Token 里有 = 号的账号，还用老写法 名字|Token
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
  if (/^Bearer\s+\S+$/i.test(rest)) return true; // Authorization 请求头是 "Bearer <token>" 形式
  return rest.length >= 10 && rest.indexOf(" ") === -1 && rest.indexOf("　") === -1 && rest.indexOf(";") === -1; // 裸 Token
}
function collectAccounts(st) {
  var list = [];
  for (var n = 0; n < 3; n++) {
    var suf = n === 0 ? "" : String(n + 1);
    var token = (read(st.tokenKey + suf) || "").trim();
    var cookie = st.cookieKey ? (read(st.cookieKey + suf) || "").trim() : "";
    var name = (read(st.nameKey + suf) || "").trim();
    var label = name || ("账号" + (n + 1));
    if (!token) continue;
    list.push({ label: label, token: token, cookie: cookie });
  }
  var lines = (read(st.extraKey) || "").split("\n");
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    var label = "账号" + (list.length + 1);
    var cred = line;
    var cookie = "";
    var bar = line.indexOf("|");
    if (bar > 0) {
      var nm = line.slice(0, bar).trim();
      var rest = line.slice(bar + 1).trim();
      if (nm && rest) {
        label = nm;
        var bar2 = rest.indexOf("|");
        if (bar2 > 0 && st.cookieKey) { cred = rest.slice(0, bar2).trim(); cookie = rest.slice(bar2 + 1).trim(); }
        else cred = rest;
      }
    } else {
      var semi = line.indexOf("；");
      if (semi > 0) {
        var nm2 = line.slice(0, semi).trim();
        var rest2 = line.slice(semi + 1).trim();
        if (looksLikeCred(rest2, nm2, true)) {
          label = nm2;
          var parts = rest2.split("；");
          cred = parts[0].trim();
          if (parts.length > 1 && st.cookieKey) cookie = parts.slice(1).join("；").trim();
          else if (parts.length > 1) cred = rest2;
        }
      }
    }
    if (!cred) continue;
    list.push({ label: label, token: cred, cookie: cookie });
  }
  return list;
}

// ---------- 萌马：签到 + 盲盒抽奖 ----------
// 状态 GET /api/v1/checkin/status?timezone=Asia%2FShanghai
// 签到 POST /api/v1/checkin/checkin（无请求体），抽奖 POST /api/v1/checkin/draw（无请求体）
// 奖励：签到每天 10~15 余额；连签每 7 天 +5 余额 +1 抽奖机会；盲盒 1/2/5/10/20/50 余额或谢谢参与
function mengmaStatus(st, acct, next) {
  httpReq("GET", {
    url: st.host + "/api/v1/checkin/status?timezone=Asia%2FShanghai",
    headers: headersFor(st, acct)
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开签到页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body || body.code !== 0 || !body.data || typeof body.data.checked_in_today === "undefined") {
      pushLine(st, acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    var data = body.data;
    if (data.checked_in_today) {
      var tail = "";
      if (data.state && typeof data.state.current_streak === "number") tail += "，连签 " + data.state.current_streak + " 天";
      if (typeof data.balance === "number") tail += "，余额 " + fmtNum(data.balance);
      var chances = (data.state && typeof data.state.chances === "number") ? data.state.chances : 0;
      if (chances > 0) {
        pushLine(st, acct.label + "：今日已签到" + tail + "，还有 " + chances + " 次抽奖机会");
        mengmaDraw(st, acct, chances, results.length - 1, next);
      } else {
        pushLine(st, acct.label + "：今日已签到" + tail + "，抽奖机会已用完");
        next();
      }
      return;
    }
    mengmaClaim(st, acct, next);
  });
}
function mengmaClaim(st, acct, next) {
  httpReq("POST", {
    url: st.host + "/api/v1/checkin/checkin",
    headers: headersFor(st, acct),
    body: ""
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开签到页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (isAlreadySigned(body)) {
      var dd = body && body.data ? body.data : null;
      var tail = "";
      if (dd && typeof dd.balance === "number") tail += "，余额 " + fmtNum(dd.balance);
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    if (!body || body.code !== 0 || !body.data) {
      var msg = body ? String(body.msg || body.message || "") : "";
      pushLine(st, acct.label + "：签到失败，" + (msg || ("服务器返回无法解析（HTTP " + (r && r.status) + "）")));
      next(); return;
    }
    var data = body.data;
    var line = acct.label + "：签到成功，+" + fmtNum(data.reward_balance) + " 余额";
    if (typeof data.streak === "number") line += "，连签 " + data.streak + " 天";
    if (typeof data.balance === "number") line += "，余额 " + fmtNum(data.balance);
    var chances = typeof data.chances === "number" ? data.chances : 0;
    if (chances > 0) {
      line += "，抽奖 " + chances + " 次";
      pushLine(st, line);
      mengmaDraw(st, acct, chances, results.length - 1, next);
    } else {
      pushLine(st, line);
      next();
    }
  });
}
function mengmaDraw(st, acct, chances, lineIdx, next) {
  var left = chances;
  var done = 0;
  function one() {
    if (left <= 0 || done >= 3) { next(); return; }
    httpReq("POST", {
      url: st.host + "/api/v1/checkin/draw",
      headers: headersFor(st, acct),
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

// ---------- Yeelo：运气签到（随机模式） ----------
// 状态 GET /api/daily-checkin/status；签到 POST /api/daily-checkin {"mode":"random"}
// 奖励是 draw_credits，3 天有效；固定奖励 10 Credit，运气签到随机给
function yeeloStatus(st, acct, next) {
  httpReq("GET", {
    url: st.host + "/api/daily-checkin/status",
    headers: headersFor(st, acct)
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开用户中心重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body || typeof body.checkedInToday === "undefined") {
      pushLine(st, acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    if (body.checkedInToday) {
      var tail = "";
      var c = yeeloTodayCredit(body);
      if (c !== null) tail += "，+" + c + " Credit";
      if (typeof body.balance === "number") tail += "，余额 " + body.balance + " Credit";
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    yeeloClaim(st, acct, next);
  });
}
function yeeloTodayCredit(body) {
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
function yeeloClaim(st, acct, next) {
  var h = headersFor(st, acct);
  h["Content-Type"] = "application/json";
  httpReq("POST", {
    url: st.host + "/api/daily-checkin",
    headers: h,
    body: JSON.stringify({ mode: "random" })
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：运气签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开用户中心重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body) {
      pushLine(st, acct.label + "：运气签到失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    var reward = null;
    if (body.adjustment && typeof body.adjustment.deltaAmount === "number") reward = body.adjustment.deltaAmount;
    else if (body.today && typeof body.today.creditAmount === "number") reward = body.today.creditAmount;
    if (reward !== null) {
      var tail = "，+" + reward + " Credit";
      var bal = null;
      if (body.adjustment && typeof body.adjustment.balanceAfter === "number") bal = body.adjustment.balanceAfter;
      else if (typeof body.balance === "number") bal = body.balance;
      if (bal !== null) tail += "，余额 " + bal + " Credit";
      pushLine(st, acct.label + "：运气签到成功" + tail);
      next(); return;
    }
    if (isAlreadySigned(body)) {
      var tail2 = "";
      var c = yeeloTodayCredit(body);
      if (c !== null) tail2 += "，+" + c + " Credit";
      if (typeof body.balance === "number") tail2 += "，余额 " + body.balance + " Credit";
      pushLine(st, acct.label + "：今日已签到" + tail2);
      next(); return;
    }
    var msg = String(body.msg || body.message || body.error || "");
    pushLine(st, acct.label + "：运气签到失败，" + (msg || ("HTTP " + (r && r.status))));
    next();
  });
}

// ---------- 皮皮：签到领积分（随机 100~200） ----------
// 状态 GET /api/v1/pc/me（quota.checkedIn / points / quotaLeft）
// 签到 POST /api/v1/pc/checkin，空 JSON 体 {}；成功 {ok:true, already, grantedPoints, grantedQuota, points, checkedIn:true}
// 认证同时发 Authorization 和 Cookie（抓包里两个头都有，Cookie 只在账号栏位里有就发，没有就不发）
function pipiStatus(st, acct, next) {
  httpReq("GET", {
    url: st.host + "/api/v1/pc/me",
    headers: headersFor(st, acct)
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开网站重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body || !body.quota) {
      pushLine(st, acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    var checked = body.checkedIn === true || body.quota.checkedIn === true;
    if (checked) {
      var tail = "";
      if (typeof body.points === "number") tail += "，积分 " + body.points;
      if (typeof body.quotaLeft === "number") tail += "，额度 " + body.quotaLeft;
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    pipiClaim(st, acct, next);
  });
}
function pipiClaim(st, acct, next) {
  var h = headersFor(st, acct);
  h["Content-Type"] = "application/json";
  httpReq("POST", {
    url: st.host + "/api/v1/pc/checkin",
    headers: h,
    body: "{}"
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开网站重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body) {
      pushLine(st, acct.label + "：签到失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    if (body.already === true || isAlreadySigned(body)) {
      var tail = "";
      if (typeof body.points === "number") tail += "，积分 " + body.points;
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    if (body.ok === true) {
      var line = acct.label + "：签到成功";
      if (typeof body.grantedPoints === "number") line += "，+" + body.grantedPoints + " 积分";
      if (typeof body.grantedQuota === "number") line += "，+" + body.grantedQuota + " 额度";
      if (typeof body.points === "number") line += "，积分 " + body.points;
      pushLine(st, line);
      next(); return;
    }
    var msg = String(body.msg || body.message || body.error || "");
    pushLine(st, acct.label + "：签到失败，" + (msg || ("HTTP " + (r && r.status))));
    next();
  });
}

// ---------- Orbitix：New API 签到，随机额度 ----------
// 状态 GET /api/user/checkin?month=YYYY-MM；签到 POST /api/user/checkin（无请求体）
// 奖励是 quota，站内 500000 quota = $1，单次约 $11~$19；POST 后端可能挂 Turnstile 验证，遇到只报一次不重试
function fmtUsdQuota(q) {
  if (typeof q !== "number") return null;
  return "$" + (q / 500000).toFixed(2);
}
function isTurnstileText(s) {
  if (!s) return false;
  var t = String(s);
  return /turnstile/i.test(t) || /challenge/i.test(t) || t.indexOf("人机") !== -1 || t.indexOf("验证") !== -1;
}
function orbitixTodayReward(body) {
  if (!body || !body.data || !body.data.stats || !body.data.stats.records) return null;
  var today = todayStr();
  var recs = body.data.stats.records;
  for (var i = 0; i < recs.length; i++) {
    if (recs[i].checkin_date === today && typeof recs[i].quota_awarded === "number") return recs[i].quota_awarded;
  }
  return null;
}
function orbitixStatus(st, acct, next) {
  httpReq("GET", {
    url: st.host + "/api/user/checkin?month=" + todayStr().slice(0, 7),
    headers: headersFor(st, acct)
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开个人资料页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body || body.success !== true || !body.data || !body.data.stats || typeof body.data.stats.checked_in_today === "undefined") {
      if (isTurnstileText(d) || (body && isTurnstileText(body.message || body.msg || ""))) {
        pushLine(st, acct.label + "：需要人机验证，自动签到做不了");
        next(); return;
      }
      pushLine(st, acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    var data = body.data;
    if (data.enabled === false) {
      pushLine(st, acct.label + "：签到未开启");
      next(); return;
    }
    if (data.stats.checked_in_today) {
      var tail = "";
      var reward = orbitixTodayReward(body);
      if (reward !== null) tail += "，+" + fmtUsdQuota(reward);
      if (typeof data.stats.total_checkins === "number") tail += "，累计签到 " + data.stats.total_checkins + " 次";
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    orbitixClaim(st, acct, next);
  });
}
function orbitixClaim(st, acct, next) {
  httpReq("POST", {
    url: st.host + "/api/user/checkin",
    headers: headersFor(st, acct),
    body: ""
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开个人资料页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (isTurnstileText(d) || (body && isTurnstileText(body.message || body.msg || ""))) {
      pushLine(st, acct.label + "：需要人机验证，自动签到做不了");
      next(); return;
    }
    if (isAlreadySigned(body)) {
      var tail = "";
      var reward = orbitixTodayReward(body);
      if (reward !== null) tail += "，+" + fmtUsdQuota(reward);
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    var awarded = null;
    if (body && body.data && typeof body.data.quota_awarded === "number") awarded = body.data.quota_awarded;
    else if (body && typeof body.quota_awarded === "number") awarded = body.quota_awarded;
    if (body && body.success === true && awarded !== null) {
      pushLine(st, acct.label + "：签到成功，+" + fmtUsdQuota(awarded));
      next(); return;
    }
    if (body && body.success === true) {
      pushLine(st, acct.label + "：签到成功");
      next(); return;
    }
    var msg = body ? String(body.msg || body.message || body.error || "") : "";
    pushLine(st, acct.label + "：签到失败，" + (msg || ("服务器返回无法解析（HTTP " + (r && r.status) + "）")));
    next();
  });
}

// ---------- OmniAI：Sub2API 每日签到 ----------
// 状态 GET /api/checkin/status；签到 POST /api/checkin（无请求体）
// 奖励：首次 $288，连签每天比前一天多 $10，漏签从 $288 重开，每月 1 日重置；重复签到返回 409，视为已签到
function omniaiStatus(st, acct, next) {
  httpReq("GET", {
    url: st.host + "/api/checkin/status",
    headers: headersFor(st, acct)
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开签到页重新抓取"); next(); return; }
    var body = parseBody(d);
    var data = body ? (body.data || body) : null;
    if (!body || !data || typeof data.checked_in === "undefined") {
      pushLine(st, acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    if (data.enabled === false) {
      pushLine(st, acct.label + "：签到未开启");
      next(); return;
    }
    if (data.checked_in === true) {
      var tail = "";
      if (typeof data.amount === "number") tail += "，+$" + fmtNum(data.amount);
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    omniaiClaim(st, acct, next);
  });
}
function omniaiClaim(st, acct, next) {
  httpReq("POST", {
    url: st.host + "/api/checkin",
    headers: headersFor(st, acct),
    body: ""
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开签到页重新抓取"); next(); return; }
    if (r && r.status === 409) {
      pushLine(st, acct.label + "：今日已签到");
      next(); return;
    }
    var body = parseBody(d);
    if (isAlreadySigned(body)) {
      var tail = "";
      var dd = body ? (body.data || body) : null;
      if (dd && typeof dd.amount === "number") tail += "，+$" + fmtNum(dd.amount);
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    var data = body ? (body.data || null) : null;
    var amount = null;
    if (data && typeof data.amount === "number") amount = data.amount;
    else if (body && typeof body.amount === "number") amount = body.amount;
    if (amount !== null) {
      pushLine(st, acct.label + "：签到成功，+$" + fmtNum(amount));
      next(); return;
    }
    if (body && (body.code === 0 || body.code === 200 || body.success === true)) {
      pushLine(st, acct.label + "：签到成功");
      next(); return;
    }
    var msg = body ? String(body.msg || body.message || body.error || "") : "";
    pushLine(st, acct.label + "：签到失败，" + (msg || ("服务器返回无法解析（HTTP " + (r && r.status) + "）")));
    next();
  });
}

// ---------- 大肥鱼：每日签到领余额 ----------
// 状态 GET /api/v1/redeem/checkin?timezone=Asia%2FShanghai；签到 POST /api/v1/redeem/checkin（无请求体）
// 统一信封 {code:0, data:{checked_in, reward}, message}；reward 是当日奖励金额（美元，12 月 10 日是 $20）；reward <= 0 表示签到暂未开启
// 401 报 Token 过期（刷新接口需 refresh_token，v1 不做自动刷新，401 就报过期让用户重开页面抓）
function apikeyStatus(st, acct, next) {
  httpReq("GET", {
    url: st.host + "/api/v1/redeem/checkin?timezone=Asia%2FShanghai",
    headers: headersFor(st, acct)
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：查询签到状态网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开兑换页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (!body || body.code !== 0 || !body.data || typeof body.data.checked_in === "undefined") {
      pushLine(st, acct.label + "：查询签到状态失败，服务器返回无法解析（HTTP " + (r && r.status) + "）");
      next(); return;
    }
    var data = body.data;
    if (typeof data.reward === "number" && data.reward <= 0) {
      pushLine(st, acct.label + "：签到暂未开启");
      next(); return;
    }
    if (data.checked_in === true) {
      var tail = "";
      if (typeof data.reward === "number") tail += "，+$" + fmtNum(data.reward);
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    apikeyClaim(st, acct, next);
  });
}
function apikeyClaim(st, acct, next) {
  httpReq("POST", {
    url: st.host + "/api/v1/redeem/checkin",
    headers: headersFor(st, acct),
    body: ""
  }, function (e, r, d) {
    if (e) { pushLine(st, acct.label + "：签到网络异常，" + shortErr(e)); next(); return; }
    if (r && r.status === 401) { pushLine(st, acct.label + "：Token 已过期，打开兑换页重新抓取"); next(); return; }
    var body = parseBody(d);
    if (isAlreadySigned(body)) {
      var tail = "";
      var dd = body ? (body.data || body) : null;
      if (dd && typeof dd.reward === "number") tail += "，+$" + fmtNum(dd.reward);
      pushLine(st, acct.label + "：今日已签到" + tail);
      next(); return;
    }
    if (!body || body.code !== 0 || !body.data) {
      var msg = body ? String(body.msg || body.message || "") : "";
      pushLine(st, acct.label + "：签到失败，" + (msg || ("服务器返回无法解析（HTTP " + (r && r.status) + "）")));
      next(); return;
    }
    var data = body.data;
    var line = acct.label + "：签到成功";
    if (typeof data.reward === "number") line += "，+$" + fmtNum(data.reward);
    pushLine(st, line);
    next();
  });
}

// ---------- 汇总执行 ----------
var results = []; // 每行已经带站名前缀，如 "萌马·账号1：..."
var queue = [];
var qidx = 0;
var ranStations = [];
var runIsManual = false;

function pushLine(st, line) {
  results.push(st.name + "·" + line);
}
function stationRunner(st, acct, next) {
  if (st.id === "mengma") mengmaStatus(st, acct, next);
  else if (st.id === "yeelo") yeeloStatus(st, acct, next);
  else if (st.id === "pipi") pipiStatus(st, acct, next);
  else if (st.id === "orbitix") orbitixStatus(st, acct, next);
  else if (st.id === "omniai") omniaiStatus(st, acct, next);
  else if (st.id === "apikey") apikeyStatus(st, acct, next);
  else next();
}
function processNext() {
  if (Date.now() - START_MS > DEADLINE_MS) {
    results.push("已到 480 秒上限，剩余站次跳过");
    finishRun();
    return;
  }
  if (qidx >= queue.length) { finishRun(); return; }
  var item = queue[qidx++];
  stationRunner(item.st, item.acct, processNext);
}
function runStations(list, isManual) {
  runIsManual = isManual;
  ranStations = list.slice();
  queue = [];
  qidx = 0;
  for (var i = 0; i < list.length; i++) {
    var st = list[i];
    var accts = collectAccounts(st);
    if (accts.length === 0) {
      results.push(st.name + "：还没填账号，打开 " + st.page + " 抓取 Token，或在 BoxJs 里粘贴");
      continue;
    }
    for (var j = 0; j < accts.length; j++) queue.push({ st: st, acct: accts[j] });
  }
  if (queue.length === 0) { finishRun(); return; }
  processNext();
}
function finishRun() {
  // 跑过的站都写 done，不管成功失败（失败也不再每分钟重试）
  var today = todayStr();
  for (var i = 0; i < ranStations.length; i++) {
    $persistentStore.write(today, ranStations[i].doneKey);
    if (runIsManual) $persistentStore.write(today, ranStations[i].manualDoneKey);
  }
  var names = [];
  for (var k = 0; k < ranStations.length; k++) names.push(ranStations[k].name);
  if (results.length === 0) {
    $notification.post("中转站签到", "还没填账号", "打开各站页面一次自动抓取 Token，或在 BoxJs 里粘贴 Authorization 请求头");
  } else {
    $notification.post("中转站签到", runIsManual ? ("手动运行：" + names.join("、")) : ("共 " + ranStations.length + " 个站"), results.join("\n"));
  }
  $done({});
}

function main() {
  try {
    var manuals = manualStations();
    if (manuals.length > 0) {
      // 手动运行不拦截：手动权限大于自动，只要开了手动开关就只跑那个站（跑完需手动关开关）
      var names = [];
      for (var i = 0; i < manuals.length; i++) names.push(manuals[i].name);
      $notification.post("中转站签到", "手动开始", "手动签到已开始：" + names.join("、"));
      runStations(manuals, true);
    } else if (!shouldRunAuto()) {
      $done({});
    } else {
      runStations(pendingAutoStations(), false);
    }
  } catch (err) {
    var today = todayStr();
    for (var i = 0; i < STATIONS.length; i++) $persistentStore.write(today, STATIONS[i].doneKey);
    $notification.post("中转站签到", "签到异常", String(err && err.message ? err.message : err));
    $done({});
  }
}
main();
