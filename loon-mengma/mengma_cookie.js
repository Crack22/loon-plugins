// MengMa Token 抓取：打开签到页时，从 /api/v1/checkin/* 请求里保存 Authorization 请求头（原样保存，签到时原样发送）
// 只存到账号1（mengma_token），多账号在 BoxJs 里粘贴；没变时不重复通知
const TOKEN_KEY = "mengma_token";

function main() {
  var url = ($request && $request.url) || "";
  var headers = ($request && $request.headers) || {};
  var token = headers["Authorization"] || headers["authorization"] || "";
  if (!token || !String(token).trim()) { $done({}); return; }
  token = String(token).trim();
  var oldToken = $persistentStore.read(TOKEN_KEY) || "";
  if (oldToken === token) { $done({}); return; }
  $persistentStore.write(token, TOKEN_KEY);
  var name = ($persistentStore.read("mengma_name") || "").trim();
  var label = name || "账号1";
  $notification.post("MengMa签到", "Token 获取成功", "已获取 MengMa Token，已保存到" + label + "，明天自动签到");
  $done({});
}
main();
