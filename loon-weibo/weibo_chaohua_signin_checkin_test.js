// 微博超话签到·测试版（从正式版 weibo_chaohua_signin_checkin.js 原样复制，只改手动运行相关逻辑）
// 测试版只做一件事：手动触发就跑一次。不读 BoxJs 时间设置，不看今天有没有跑过，
// 不写正式版的 weibo_time_done / manualRun_done，所以跑测试不会拦住正式版的自动签到。
// 只读正式版存的 weibo_chaohua_tokens / weibo_signin_tokens，不改、不覆盖、不重新抓取。
// 每天自动做两件事：
// 1) 微博每日签到：POST /2/checkin/add（fmz200 的做法）
// 2) 超话签到：重放已关注超话列表（POST flowlist，可翻页），把所有超话全部签到一遍
const CHAOHUA_KEY = "weibo_chaohua_tokens";
const SIGNIN_KEY = "weibo_signin_tokens";
const INTERVAL = 2000; // 超话之间间隔 2 秒，避免请求过快（测试版：网络差时少等一点）
const TIMEOUT = 8000; // 单次请求超时 8 秒（测试版：正式版 15 秒，网络抖动时 25 个超话很容易跑满 600 秒被 Loon 杀掉，杀之前没有任何通知）
const RETRY_DELAY = 2000; // 失败重试前等 2 秒
const DEADLINE_MS = 480000; // 总时长护栏 480 秒：快到 Loon 的 600 秒上限前主动收尾发通知，不等被杀
const TEST_DONE_KEY = "weibo_chaohua_test_done"; // 测试版自己的标记，只记测试跑过，不碰正式版的 weibo_time_done
const STARTED_AT = Date.now();
function elapsedMs() { return Date.now() - STARTED_AT; }
const MANUAL_DONE_KEY = "manualRun_done";

function read(key) {
const v = $persistentStore.read(key);
return v === null || v === undefined? "": v;
}
function write(key, val) {
try { $persistentStore.write(val, key); } catch (e) {}
}
function readArr(key) {
try { return JSON.parse(read(key) || "[]");} catch (e) { return [];}
}
// 去重：同一账号抓了多次时只留第一条，避免通知重复
function dedupeTokens(tokens, idField) {
  const seen = new Set();
  const out = [];
  for (const t of tokens) {
    const id = t && t[idField];
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    out.push(t);
  }
  return out;
}

// 读设置里的开关（没传参数时默认开）
function argOn(name) {
  try {
    if (typeof $argument === "undefined" || !$argument) return true;
    const v = $argument[name];
    if (v === undefined || v === null || v === "") return true;
    return v === true || v === "true";
  } catch (e) { return true; }
}
// 手动运行开关：没传参数时默认关（和 argOn 默认开不同）
function manualOn() {
  try {
    if (typeof $argument === "undefined" || !$argument) return false;
    const v = $argument["manualRun"];
    return v === true || v === "true";
  } catch (e) { return false; }
}
// ---------- 自定义签到时间 ----------
// BoxJs 设置（两个微博应用共用同一套 key）：
// weibo_time_enabled：开关，启用自定义签到时间（默认关 = 每天 09:00）
// weibo_time_mode：fixed = 指定时间 / random = 时间区间随机
// weibo_time：指定时间 "HH:MM"，如 09:30
// weibo_time_range：时间区间 "HH:MM-HH:MM"，如 08:00-10:00
const TIME_ENABLED_KEY = "weibo_time_enabled";
const TIME_MODE_KEY = "weibo_time_mode";
const TIME_KEY = "weibo_time";
const TIME_RANGE_KEY = "weibo_time_range";
const TIME_TARGET_KEY = "weibo_time_target"; // 当天随机挑好的时间，格式 "YYYY-MM-DD HH:MM|HH:MM-HH:MM"
const TIME_DONE_KEY = "weibo_time_done"; // 自动签到今天已跑过的日期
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
    // 当天已挑过且区间没变 → 用存好的；否则重新随机挑一个
    const stored = read(TIME_TARGET_KEY);
    if (stored) {
      const sp = stored.split("|");
      if (sp.length === 2 && sp[0].slice(0, 10) === today && sp[1] === range) {
        const t = parseHM(sp[0].slice(11));
        if (t !== null) return t;
      }
    }
    const pick = start + Math.floor(Math.random() * (end - start + 1));
    write(TIME_TARGET_KEY, today + " " + fmtHM(pick) + "|" + range);
    return pick;
  }
  return DEFAULT_TIME_MIN;
}
// 自动定时是否该跑：目标时间起 60 分钟内且今天还没跑过（窗口外不跑，避免打开 Loon 时补跑）
function shouldRunAuto() {
  const today = todayStr();
  if (read(TIME_DONE_KEY) === today) return false;
  const target = todayTargetMin();
  const now = nowMin();
  return now >= target && now < target + 60;
}
function parseQuery(qs) {
const out = {};
if (!qs) return out;
qs.split("&").forEach(function (pair) {
const i = pair.indexOf("=");
if (i < 0) return;
const k = pair.slice(0, i);
const v = pair.slice(i + 1).replace(/\+/g, " ");
try { out[k] = decodeURIComponent(v);} catch (e) { out[k] = v;}
});
return out;
}
function encodeQuery(params) {
return Object.keys(params).map(function (k) {
return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]);
}).join("&");
}
function sleep(ms) {
return new Promise(function (resolve) { setTimeout(resolve, ms);});
}
// 重放抓到的请求时，去掉会让服务器返回脚本解析不了的数据的请求头：
// accept-encoding 含 br（Brotli）时，Loon 的 $httpClient 未必会解压，
// 拿到的就是一串二进制，JSON.parse 直接失败，列表就取不到；
// content-length 是抓包那次的旧值，翻页改了 body 后长度就对不上。
// 去掉这两个头，服务器会直接返回明文 JSON，长度也由客户端自己算。
function cleanHeaders(headers) {
  const h = Object.assign({}, headers || {});
  const drop = ["accept-encoding", "content-length", "cronet_rid", "snrt"];
  for (const k of Object.keys(h)) {
    if (drop.indexOf(k.toLowerCase()) !== -1) delete h[k];
  }
  return h;
}
function httpGet(url, headers) {
return new Promise(function (resolve) {
let done = false;
const timer = setTimeout(function () {
if (done) return;
done = true;
resolve({ error: "请求超时", status: 0, body: ""});
}, TIMEOUT);
$httpClient.get({ url: url, headers: cleanHeaders(headers)}, function (error, response, data) {
if (done) return;
done = true;
clearTimeout(timer);
resolve({ error: error, status: response? response.status: 0, body: data || ""});
});
});
}
function httpPost(url, headers, body) {
return new Promise(function (resolve) {
let done = false;
const timer = setTimeout(function () {
if (done) return;
done = true;
resolve({ error: "请求超时", status: 0, body: ""});
}, TIMEOUT);
const h = cleanHeaders(headers);
$httpClient.post({ url: url, headers: h, body: body || ""}, function (error, response, data) {
if (done) return;
done = true;
clearTimeout(timer);
resolve({ error: error, status: response? response.status: 0, body: data || ""});
});
});
}
function shortMsg(data) {
if (!data) return "无返回";
try {
const o = JSON.parse(data);
return o.msg || o.errmsg || o.message || ("code=" + (o.code!== undefined? o.code: "?"));
} catch (e) {
return String(data).slice(0, 80);
}
}

// ---------- 1) 微博每日签到 ----------
async function dailySignin(lines) {
const tokens = dedupeTokens(readArr(SIGNIN_KEY), "weibo_id");
if (tokens.length === 0) {
lines.push("微博签到：还没抓取数据，打开微博 App 随便刷一下");
return;
}
for (const item of tokens) {
const weiboId = item.weibo_id || "未知";
try {
const params = parseQuery((item.signin_url || "").split("?")[1] || "");
if (!params.from ||!params.uid ||!params.s ||!params.gsid) {
lines.push("微博签到[" + weiboId + "]：签到链接不完整，请重新抓取");
continue;
}
// 先拿用户信息（不是必须的，失败就用 uid 当名字）
let username = weiboId;
const info = await httpGet(item.signin_url, item.headers || {});
if (!info.error && info.body) {
try {
const u = JSON.parse(info.body);
if (u.name) username = u.name;
} catch (e) {}
}
const token = "from=" + params.from + "&uid=" + params.uid + "&s=" + params.s + "&gsid=" + params.gsid;
let resp = await httpPost("https://api.weibo.cn/2/checkin/add?c=iphone&" + token, {
"User-Agent": "Weibo/52588 (iPhone; iOS 14.5; Scale/3.00)"
}, "");
if (resp.error || !resp.body) {
  // 网络抖动只丢这一次就太亏：等 2 秒重试一次，还失败才记失败
  await sleep(RETRY_DELAY);
  resp = await httpPost("https://api.weibo.cn/2/checkin/add?c=iphone&" + token, {
  "User-Agent": "Weibo/52588 (iPhone; iOS 14.5; Scale/3.00)"
  }, "");
}
if (resp.error ||!resp.body) {
lines.push("微博签到[" + username + "]：失败 " + (resp.error || "无返回") + "（已重试 1 次）");
continue;
}
let o;
try { o = JSON.parse(resp.body);} catch (e) {
lines.push("微博签到[" + username + "]：返回解析失败");
continue;
}
if (o.status === 10000) {
const days = o.data && o.data.continuous;
const reward = o.data && o.data.title_style && o.data.title_style[0];
lines.push("微博签到[" + username + "]：✅连续签到" + days + "天，本次收益" + reward + "积分");
} else if (o.errno === 30000) {
lines.push("微博签到[" + username + "]：" + (o.errmsg || "失败"));
} else {
lines.push("微博签到[" + username + "]：" + shortMsg(resp.body));
}
} catch (e) {
lines.push("微博签到[" + weiboId + "]：执行异常 " + (e.message || e));
}
}
}

// ---------- 2) 超话签到：取全部已关注超话 ----------
// 从列表响应里提取超话（card_type=8 的卡片，scheme 里取 containerid=100808xxx）
function extractTopics(obj, nameList, idList, seenIds) {
let count = 0;
if (!obj.items) return count;
for (const item of obj.items) {
if (item.category!== "group" ||!item.items) continue;
for (const sub of item.items) {
if (sub.category!== "card" ||!sub.data) continue;
const data = sub.data;
if (data.card_type!== 8) continue;
const match = (data.scheme || "").match(/containerid=([a-f0-9]+)/);
if (!match) continue;
const id = match[1];
if (seenIds.has(id)) continue;
seenIds.add(id);
nameList.push(data.title_sub || data.title || "");
idList.push(id);
count++;
}
}
return count;
}
// 改 POST body 用于翻页（flowlist：taskType=loadMore + since_id 递增，不用 page）
function modifyBodyForPagination(body, sinceId, maxId) {
const pairs = body.split("&");
const result = [];
let foundTaskType = false, addedManualType = false, addedInvokeType = false;
let foundSinceId = false, foundPagingType = false;
for (const pair of pairs) {
const idx = pair.indexOf("=");
const key = idx > -1? pair.substring(0, idx): pair;
if (key === "taskType") { foundTaskType = true; result.push("taskType=loadMore"); continue;}
if (key === "manualType") { addedManualType = true; result.push("manualType=scroll"); continue;}
if (key === "invokeType") { addedInvokeType = true; result.push("invokeType=manual"); continue;}
if (key === "since_id") { foundSinceId = true; result.push("since_id=" + sinceId); continue;}
if (key === "page") continue; // flowlist 不用 page 参数，移除
if (key === "max_id") { result.push(pair); continue;}
if (key === "pagingType") { foundPagingType = true; result.push("pagingType=cursor"); continue;}
result.push(pair);
}
if (!foundTaskType) result.push("taskType=loadMore");
if (!addedManualType) result.push("manualType=scroll");
if (!addedInvokeType) result.push("invokeType=manual");
if (!foundSinceId) result.push("since_id=" + sinceId);
if (!foundPagingType) result.push("pagingType=cursor");
return result.join("&");
}
async function getAllTopics(token) {
const nameList = [], idList = [];
const seenIds = new Set();
let failReason = "";
let headers = {};
try { headers = JSON.parse(token.tokenHeaders || "{}");} catch (e) { headers = {};}
let page = 1, sinceId = "", maxId = "", hasMore = true;
const maxPages = 10;
while (hasMore && page <= maxPages) {
let body = token.tokenBody;
if (page > 1) body = modifyBodyForPagination(body, sinceId, maxId);
if (page > 1 && body === token.tokenBody) {
console.log("分页 body 未变化，停止获取后续超话列表");
break;
}
const resp = await httpPost(token.tokenUrl, headers, body);
if (resp.error ||!resp.body) {
failReason = "请求失败：" + (resp.error || "无响应");
console.log("获取超话列表失败：" + (resp.error || "无响应"));
break;
}
let obj;
try { obj = JSON.parse(resp.body);} catch (e) {
failReason = "响应解析失败（可能是压缩过的二进制）";
console.log("解析超话列表响应失败");
break;
}
if (obj.errmsg) {
failReason = "服务器返回：" + obj.errmsg;
console.log("获取超话列表错误：" + obj.errmsg + "，账号可能过期了");
break;
}
const found = extractTopics(obj, nameList, idList, seenIds);
console.log("第" + page + "页找到 " + found + " 个超话");
if (found === 0) { hasMore = false; break;}
const moreInfo = obj.moreInfo || {};
if (moreInfo.params && moreInfo.params.since_id) {
const nextPage = parseInt(moreInfo.params.page || "0", 10);
page = (nextPage && nextPage!== page)? nextPage: page + 1;
sinceId = moreInfo.params.since_id;
maxId = moreInfo.params.max_id || "";
} else {
hasMore = false;
}
}
return { nameList: nameList, idList: idList, failReason: failReason };
}
// 单个超话签到：把签到链接里的 fid/pageid 换成这个超话的
async function checkinOne(token, id, name) {
const sendUrl = token.checkinurl
.replace(/fid=[a-f0-9]+/, "fid=" + id)
.replace(/pageid%3D[a-f0-9]+/, "pageid%3D" + id);
let headers = {};
try { headers = JSON.parse(token.checkinHeaders || "{}");} catch (e) { headers = {};}
const resp = await httpGet(sendUrl, headers);
const cleanName = (name || "").replace(/超话/, "");
if (resp.error) return { ok: false, text: cleanName + "：❌请求失败 " + resp.error};
if (resp.status === 200) {
let o;
try { o = JSON.parse(resp.body);} catch (e) {
return { ok: false, text: cleanName + "：❌响应解析失败"};
}
if (o.errmsg!== undefined) {
if (o.errcode === 382004) return { ok: true, text: cleanName + "：✨今天已签到"};
return { ok: false, text: cleanName + "：" + o.errmsg};
}
if (o.result === 1) {
const btn = o.button && o.button.name? o.button.name: "签到成功";
return { ok: true, text: cleanName + "：✅" + btn};
}
return { ok: false, text: cleanName + "：发生错误"};
}
if (resp.status === 418) return { ok: false, text: cleanName + "：签到太频繁啦，请稍后再试"};
if (resp.status === 511) return { ok: false, text: cleanName + "：需要身份验证，请稍后再试"};
return { ok: false, text: cleanName + "：发生错误（" + resp.status + "）"};
}
async function chaohuaSignin(lines) {
const tokens = dedupeTokens(readArr(CHAOHUA_KEY), "userId");
if (tokens.length === 0) {
lines.push("超话签到：还没抓取数据，打开微博 App → 超话社区 → 我的 → 关注");
return;
}
for (const token of tokens) {
const userId = token.userId || "未知";
const required = ["tokenUrl", "tokenHeaders", "tokenBody", "checkinurl", "checkinHeaders"];
const missing = required.some(function (k) { return!token[k];});
if (missing) {
lines.push("超话签到[" + userId + "]：数据不完整，请重新抓取");
continue;
}
try {
const topics = await getAllTopics(token);
if (topics.nameList.length === 0) {
lines.push("超话签到[" + userId + "]：未获取到关注的超话" + (topics.failReason ? "，" + topics.failReason : "，可能凭证已过期"));
continue;
}
let success = 0, fail = 0;
const details = [];
const failedIdx = [];
for (let j = 0; j < topics.nameList.length; j++) {
if (elapsedMs() > DEADLINE_MS) {
  lines.push("超话签到[" + userId + "]：到 480 秒护栏主动收尾，剩下 " + (topics.nameList.length - j) + " 个没跑（不是凭证问题，是网络太慢跑不完）");
  break;
}
const r = await checkinOne(token, topics.idList[j], topics.nameList[j]);
if (r.ok) success++; else { fail++; failedIdx.push(j); }
details.push(r.text);
await sleep(INTERVAL);
}
// 第一轮失败的统一重试一次：早上网络抖动丢的几个，靠这一轮补回来
let recovered = 0;
for (const j of failedIdx) {
  if (elapsedMs() > DEADLINE_MS) { lines.push("重试到 480 秒护栏停止，还有 " + (failedIdx.length - failedIdx.indexOf(j)) + " 个失败的没重试"); break; }
  await sleep(RETRY_DELAY);
  const r = await checkinOne(token, topics.idList[j], topics.nameList[j]);
  if (r.ok) { success++; fail--; recovered++; details[j] = r.text + "（重试补上）"; }
  else { details[j] = r.text + "（重试仍失败）"; }
  await sleep(INTERVAL);
}
lines.push("超话签到[" + userId + "]：成功" + success + "个，失败" + fail + "个" + (recovered > 0 ? "，重试补上" + recovered + "个" : "") + "，共" + topics.nameList.length + "个");
lines.push(details.join("\n"));
} catch (e) {
lines.push("超话签到[" + userId + "]：执行异常 " + (e.message || e));
}
}
}

// ---------- 主流程（测试版） ----------
// 正式版手动失败最可能的原因：
// ① 两条 cron（自动 + 手动）同时指同一个脚本，手动开关开着时两条每分钟都触发，互相抢跑；
// ② 手动分支靠 $argument["manualRun"] 判断，Loon 没把这个参数传进来时就掉进自动分支，
//    窗口外 / 今天已跑过就悄悄 $done({}) 退出，全程一个通知都没有 —— 和你说的“手动无法执行、没有通知”一模一样；
// ③ 通知只在最后发一次，网络差时 25 个超话跑满 600 秒被 Loon 杀掉，杀之前什么都没有。
// 测试版的改法：插件里只留一条 cron（enable={manualRun}），脚本一触发就无条件跑，
// 不判断 manualRun 参数、不读时间设置、不查今天跑没跑过；开头先发一条“测试开始”通知，
// 收到开头没收到结尾 = 中途被杀 / 超时，收到结尾看汇总就知道哪几个失败、为什么失败。
async function main() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const startText = hh + ":" + mm;
  try { $notification.post("微博超话签到·测试", "测试开始 " + startText, "手动触发已收到，正在跑签到…跑完会再发一条汇总"); } catch (e) {}
  const lines = [];
  lines.push("测试开始 " + startText + "（只读正式版凭证，不改正式版）");
  try {
    if (argOn("dailySignin")) await dailySignin(lines); else lines.push("微博签到：已在设置里关闭");
    if (argOn("chaohuaSignin")) await chaohuaSignin(lines); else lines.push("超话签到：已在设置里关闭");
  } catch (e) {
    lines.push("执行异常：" + (e && e.message || e));
  }
  lines.push("用时约 " + Math.round(elapsedMs() / 1000) + " 秒");
  write(TEST_DONE_KEY, todayStr());
  $notification.post("微博超话签到·测试", "测试完成 " + startText, lines.join("\n"));
  $done({});
}
main().catch(function (e) {
  $notification.post("微博超话签到·测试", "执行异常", String(e && e.message || e));
  $done({});
});
