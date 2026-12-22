import { routeOwner } from "./ownership"
import { inspectDependencies } from "./check-domain-boundaries"
import { expect, test } from "vitest"
import { Hono } from "hono"
import { routeUrls } from "./flat-routes"
import { contextUrls, collectRegistrations, sortRegistrations } from "./gen-app"

test("ファイル名の階層、任意部分、エスケープをURLに変換する", () => {
  expect(routeUrls("_index.ts")).toEqual(["/"])
  expect(routeUrls("users.$user/route.ts")).toEqual(["/users/:user"])
  expect(routeUrls("_auth.login.ts")).toEqual(["/login"])
  expect(routeUrls("users_.($user).settings.ts")).toEqual([
    "/users/:user/settings",
    "/users/settings",
  ])
  expect(routeUrls("(admin).sitemap[.]xml.ts")).toEqual(["/admin/sitemap.xml", "/sitemap.xml"])
  expect(routeUrls("[_index].[$].ts")).toEqual(["/_index/$"])
  expect(() => routeUrls("users.$id.ts")).toThrow()
})
test("固定パス、単一の変数、残りのパスの順に一致する", async () => {
  const app = new Hono()
  const routes = ["users.$.ts", "users.$user.ts", "users.me.ts"].flatMap((file) =>
    routeUrls(file).map((url) => ({
      method: "GET" as const,
      url,
      module: file,
      alias: file,
      authorization: null,
    })),
  )
  for (const { url, module } of sortRegistrations(routes)) {
    app.get(url, (c) => c.json([module, c.req.param()]))
  }
  expect(await (await app.request("/users/me")).json()).toEqual(["users.me.ts", {}])
  expect(await (await app.request("/users/one")).json()).toEqual([
    "users.$user.ts",
    { user: "one" },
  ])
  expect(await (await app.request("/users/one/two")).json()).toEqual([
    "users.$.ts",
    { "*": "one/two" },
  ])
})
test("非公開の認証ルートを生成しない", async () => {
  const routes = await collectRegistrations()
  expect(routes.some((r) => r.url === "/work/tasks/:task")).toBe(true)
  expect(
    routes.filter((r) =>
      /^\/system\/(?:sessions|browser-login-codes|browser-sessions|cli-authorizations|cli-authorization-callback|cli-sessions|identity-sessions|oauth\/mcp-grants)$/.test(
        r.url,
      ),
    ),
  ).toEqual([])
})

test("公開URLは必ずcontextの名前から始まる", () => {
  const contexts = new Set(["company", "system", "talent"])
  expect(contextUrls("talent.reviews.sheets.$sheet.ts", contexts)).toEqual([
    "/talent/reviews/sheets/:sheet",
  ])
  expect(() => contextUrls("users.$user.ts", contexts)).toThrow()
  expect(() => contextUrls("(company).users.$user.ts", contexts)).toThrow()
})

test("会社の標準機能として公開する評価にも独立したモデル境界を適用する", () => {
  expect(routeOwner("company.employees.ts")).toBe("company/workforce")
  const owner = routeOwner("talent.reviews.sheets.$sheet.ts")
  expect(owner).toBe("talent/review")
  const file = owner + "/domain/entities/review-sheet.entity.ts"
  expect(
    inspectDependencies(
      file,
      'import { Employee } from "@open-base/core/company/workforce/domain/entities/employee.entity"',
    ),
  ).toHaveLength(1)
})
