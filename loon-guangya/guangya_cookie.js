// 光鸭·臻影社 Cookie + nonce 抓取：打开用户中心时，从 /wp-admin/admin-ajax.php 请求里保存 Cookie 和签到 nonce
// 只存到账号1（guangya_cookie / guangya_nonce / guangya_checkin_nonce），多账号在 BoxJs 里粘贴
// nonce 来源：
//   - POST action=user_checkin 的请求体里有 nonce 和 _wpnonce
//   - POST action=zy_checkin_calendar 的请求体里有 nonce
// Cookie 是整串原样保存；没变时不重复通知
const COOKIE_KEY = "guangya_cookie";
const NONCE_KEY = "guangya_nonce";
const CHECKIN_NONCE_KEY = "guangya_checkin_nonce";

function main() {
  var headers = ($request && $request.headers) || {};
  var cookie = headers["Cookie"] || headers["cookie"] || "";
  var body = "";
  try { body = ($request && $request.body) || ""; } catch (e) { body = ""; }
  if (typeof body !== "string") body = String(body || "");

  var changed = false;
  if (cookie && String(cookie).trim()) {
    var oldCookie = $persistentStore.read(COOKIE_KEY) || "";
    if (oldCookie !== cookie) {
      $persistentStore.write(cookie, COOKIE_KEY);
      changed = true;
    }
  }
  var nonce = "";
  var checkinNonce = "";
  var m1 = body.match(/(?:^|&)nonce=([^&]+)/);
  var m2 = body.match(/(?:^|&)_wpnonce=([^&]+)/);
  if (m1) nonce = decodeURIComponent(m1[1]);
  if (m2) checkinNonce = decodeURIComponent(m2[1]);
  if (nonce) {
    var oldNonce = $persistentStore.read(NONCE_KEY) || "";
    if (oldNonce !== nonce) $persistentStore.write(nonce, NONCE_KEY);
  }
  if (checkinNonce) {
    var oldCheckin = $persistentStore.read(CHECKIN_NONCE_KEY) || "";
    if (oldCheckin !== checkinNonce) $persistentStore.write(checkinNonce, CHECKIN_NONCE_KEY);
  }
  if (changed) {
    var name = ($persistentStore.read("guangya_name") || "").trim();
    var label = name || "账号1";
    $notification.post("光鸭签到", "Cookie 获取成功", "已获取光鸭 Cookie，已保存到" + label + "，明天自动签到");
  }
  $done({});
}
main();
