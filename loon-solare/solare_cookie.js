// Solare Cookie 抓取：打开控制台时，从 /api/* 请求里保存 Cookie 请求头
// 只存到账号1（solare_cookie），多账号在 BoxJs 里粘贴；没变时不重复通知
const COOKIE_KEY = "solare_cookie";

function main() {
  var url = ($request && $request.url) || "";
  var headers = ($request && $request.headers) || {};
  var cookie = headers["Cookie"] || headers["cookie"] || "";
  if (!cookie || !String(cookie).trim()) { $done({}); return; }
  cookie = String(cookie).trim();
  var oldCookie = $persistentStore.read(COOKIE_KEY) || "";
  if (oldCookie === cookie) { $done({}); return; }
  $persistentStore.write(cookie, COOKIE_KEY);
  var name = ($persistentStore.read("solare_name") || "").trim();
  var label = name || "账号1";
  $notification.post("Solare签到", "Cookie 获取成功", "已获取 Solare Cookie，已保存到" + label + "，明天自动签到");
  $done({});
}
main();
