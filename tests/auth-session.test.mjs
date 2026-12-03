import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-typescript.mjs";

const previousSecret = process.env.ADMIN_SESSION_SECRET;
const secret = "isolated-session-test-secret";
process.env.ADMIN_SESSION_SECRET = secret;
after(() => {
  if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
  else process.env.ADMIN_SESSION_SECRET = previousSecret;
});
const auth = createLoader()("src/lib/auth.ts");
const sign = payload => `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
const named = value => sign(`v2.${Buffer.from(JSON.stringify(value)).toString("base64url")}`);
const now = () => Math.floor(Date.now() / 1000);

test("verified sessions return the actual login ID and reject identity or expiry tampering", async () => {
  const cookie = await auth.createAdminSessionCookieValue("운영자.admin");
  const session = await auth.readAdminSessionCookie(cookie);
  assert.equal(session.adminId, "운영자.admin");
  assert.ok(session.expiresAt >= now() + auth.ADMIN_SESSION_MAX_AGE_SECONDS - 1);
  assert.equal(await auth.verifyAdminSessionCookie(cookie), true);
  const parts = cookie.split(".");
  for (const change of [{adminId:"another-admin"}, {expiresAt:session.expiresAt+1000}]) {
    const forged = Buffer.from(JSON.stringify({...session,...change})).toString("base64url");
    assert.equal(await auth.readAdminSessionCookie(`v2.${forged}.${parts[2]}`), null);
  }
  for (const invalid of [undefined, "", "123", cookie+".extra", "v3."+parts.slice(1).join("."), "v2..signature"]) {
    assert.equal(await auth.verifyAdminSessionCookie(invalid), false);
  }
});

test("legacy sessions stay valid without guessing an account and expiry limits apply to both formats", async () => {
  const expiresAt = now()+300;
  assert.deepEqual(await auth.readAdminSessionCookie(sign(String(expiresAt))), {expiresAt,adminId:null});
  for (const expiry of [now()-1, now(), now()+auth.ADMIN_SESSION_MAX_AGE_SECONDS+120, 1.5, null, "wrong"]) {
    assert.equal(await auth.readAdminSessionCookie(sign(String(expiry))), null);
    assert.equal(await auth.readAdminSessionCookie(named({expiresAt:expiry,adminId:"operator"})), null);
  }
  for (const adminId of [undefined, null, "", " ", 3, {}]) {
    assert.equal(await auth.readAdminSessionCookie(named({expiresAt,adminId})), null);
  }
  assert.equal(await auth.readAdminSessionCookie(sign("v2.not-json")), null);
});

test("login binds the verified ID to an HttpOnly session and logout clears the same cookie", async () => {
  let accepted = false;
  const checked = [];
  const load = createLoader({"@/lib/admin-auth": {verifyAdminCredentials: async (id,password) => {
    checked.push([id,password]); return accepted;
  }}});
  const login = load("src/app/auth/login/route.ts").POST;
  const request = (id=" operator.kim ",password="test-password") => new Request("http://localhost/auth/login",{
    method:"POST",body:new URLSearchParams({admin_id:id,password}),
  });
  const denied = await login(request());
  assert.equal(denied.cookies.get(auth.ADMIN_COOKIE_NAME),undefined);
  assert.match(denied.headers.get("location"), /login\?error=1$/);
  accepted = true;
  const success = await login(request());
  const cookie = success.cookies.get(auth.ADMIN_COOKIE_NAME);
  assert.equal((await auth.readAdminSessionCookie(cookie.value)).adminId,"operator.kim");
  assert.deepEqual(checked.at(-1),["operator.kim","test-password"]);
  assert.equal(cookie.httpOnly,true);
  assert.equal(cookie.sameSite,"lax");
  assert.equal(cookie.path,"/");
  assert.equal(cookie.maxAge,auth.ADMIN_SESSION_MAX_AGE_SECONDS);
  const logout = await load("src/app/auth/logout/route.ts").POST(new Request("http://localhost/auth/logout",{method:"POST"}));
  assert.equal(logout.cookies.get(auth.ADMIN_COOKIE_NAME).maxAge,0);
  assert.equal(logout.cookies.get(auth.ADMIN_COOKIE_NAME).value,"");
});

test("all authenticated routes place the escaped account and logout in the desktop sidebar", () => {
  let pathname = "/";
  const load = createLoader({
    "next/navigation": {usePathname:()=>pathname},
    "next/link": {__esModule:true,default:({children,...props})=>React.createElement("a",props,children),useLinkStatus:()=>({pending:false})},
  });
  const AppChrome = load("src/components/app-chrome.tsx").default;
  const render = adminId => renderToStaticMarkup(React.createElement(AppChrome,{adminId},React.createElement("h1",null,"Page content")));
  for (const route of ["/","/members","/members/new","/members/test/edit","/workouts","/workout-records","/weekly-exceptions","/penalty-documents","/operation-periods"]) {
    pathname = route;
    const html = render("operator.<kim>");
    assert.doesNotMatch(html,/main-header|header-account|account-chip/);
    const sidebar = html.match(/<aside\b[^>]*>([\s\S]*?)<\/aside>/)[1];
    assert.match(sidebar,/sidebar-footer[\s\S]*operator\.&lt;kim&gt;[\s\S]*action="\/auth\/logout" method="post"/);
    assert.match(html, /mobile-topbar/);
    assert.match(html, /메뉴 열기/);
    assert.match(html, /<h1>Page content<\/h1>/);
  }
  assert.match(render(null), /title="관리자"/);
  pathname = "/login";
  assert.doesNotMatch(render("operator"), /sidebar|auth\/logout|mobile-topbar/);
});
