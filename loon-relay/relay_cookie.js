// 中转站签到合集 Token 抓取：按请求域名分站保存 Authorization 请求头（原样保存，签到时原样发送）
//   mengmaai.pro -> mengma_token；demo.yeelo.fun -> yeelo_token
//   img.pipiwangcom.com -> pipi_token + pipi_cookie（两个头都保存）
//   new.orbitix.site -> orbitix_token
//   sub.omniai.cc -> omniai_token
//   apikey.casa -> apikey_token
// 只存到各站的账号1，多账号在 BoxJs 里粘贴；没变时不重复通知
// 每个站的抓取由插件里对应的“抓取开关-站名”控制，本脚本只按域名分流
var SITES = [
  { host: "mengmaai.pro", name: "萌马", tokenKey: "mengma_token", cookieKey: "", nameKey: "mengma_name" },
  { host: "demo.yeelo.fun", name: "Yeelo", tokenKey: "yeelo_token", cookieKey: "", nameKey: "yeelo_name" },
  { host: "img.pipiwangcom.com", name: "皮皮", tokenKey: "pipi_token", cookieKey: "pipi_cookie", nameKey: "pipi_name" },
  { host: "new.orbitix.site", name: "Orbitix", tokenKey: "orbitix_token", cookieKey: "", nameKey: "orbitix_name" },
  { host: "sub.omniai.cc", name: "OmniAI", tokenKey: "omniai_token", cookieKey: "", nameKey: "omniai_name" },
  { host: "apikey.casa", name: "大肥鱼", tokenKey: "apikey_token", cookieKey: "", nameKey: "apikey_name" },
];

function main() {
  var url = ($request && $request.url) || "";
  var headers = ($request && $request.headers) || {};
  var site = null;
  for (var i = 0; i < SITES.length; i++) {
    if (url.indexOf(SITES[i].host) !== -1) { site = SITES[i]; break; }
  }
  if (!site) { $done({}); return; }
  var token = headers["Authorization"] || headers["authorization"] || "";
  if (!token || !String(token).trim()) { $done({}); return; }
  token = String(token).trim();
  var changed = false;
  var oldToken = $persistentStore.read(site.tokenKey) || "";
  if (oldToken !== token) {
    $persistentStore.write(token, site.tokenKey);
    changed = true;
  }
  if (site.cookieKey) {
    var cookie = headers["Cookie"] || headers["cookie"] || "";
    if (cookie && String(cookie).trim()) {
      cookie = String(cookie).trim();
      var oldCookie = $persistentStore.read(site.cookieKey) || "";
      if (oldCookie !== cookie) {
        $persistentStore.write(cookie, site.cookieKey);
        changed = true;
      }
    }
  }
  if (!changed) { $done({}); return; }
  var name = ($persistentStore.read(site.nameKey) || "").trim();
  var label = name || "账号1";
  $notification.post("中转站签到", site.name + " Token 获取成功", "已获取" + site.name + " Token，已保存到" + label + "，明天自动签到");
  $done({});
}
main();
