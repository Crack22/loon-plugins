// 包子PT Cookie 抓取：打开签到页 /attendance.php 或收件箱 /messages.php 时，从请求头里保存 Cookie
// 只存到账号1（baozi_cookie），多账号在 BoxJs 里粘贴
// Cookie 是整串原样保存（须含 c_secure_pass）；没变时不重复通知；不写 Cookie 值到通知或日志
const COOKIE_KEY = "baozi_cookie";

function main() {
  var headers = ($request && $request.headers) || {};
  var cookie = headers["Cookie"] || headers["cookie"] || "";
  if (!cookie || !String(cookie).trim()) { $done({}); return; }
  cookie = String(cookie).trim();
  if (cookie.indexOf("c_secure_pass=") === -1) { $done({}); return; }
  var oldCookie = $persistentStore.read(COOKIE_KEY) || "";
  if (oldCookie === cookie) { $done({}); return; }
  $persistentStore.write(cookie, COOKIE_KEY);
  var name = ($persistentStore.read("baozi_name") || "").trim();
  var label = name || "账号1";
  $notification.post("包子签到", "Cookie 获取成功", "已获取包子 Cookie，已保存到" + label + "，明天自动签到");
  $done({});
}
main();
