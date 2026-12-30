import { ForbiddenError } from "@open-base/core/lib/errors"
import { Hono } from "hono"
import { expect, test } from "vitest"
import type { HonoEnv, Variables } from "@/bindings"
import { requireActiveEmployee } from "@/api/http/auth/require-active-employee"
import { requireRoutinePermission } from "@/api/http/work/require-routine-permission"

/** 認証も名簿も持たない構成。`c.var` の口だけを用意する。 */
function appWith(ports: Pick<Variables, "findActiveEmployee" | "authorizeRoutine">) {
  const app = new Hono<HonoEnv>()
  app.use(async (c, next) => {
    c.set("findActiveEmployee", ports.findActiveEmployee)
    c.set("authorizeRoutine", ports.authorizeRoutine)
    await next()
  })
  app.get("/employee", async (c) => {
    const actor = await requireActiveEmployee(c, "submission_decider")
    return c.json({ employeeId: actor.employeeId })
  })
  app.get("/routine", requireRoutinePermission("routine:read"), (c) =>
    c.json({ accountId: c.var.routineAccess.accountId }),
  )
  return app
}

const access = { accountId: "account", now: new Date(0), guards: [] }

test("本人の確かめを c.var の口だけから受け取る", async () => {
  const app = appWith({
    findActiveEmployee: async (basis) => ({
      ...access,
      db: {} as D1Database,
      employeeId: basis,
      requestId: "request",
      disclose: async () => {},
      audit: () => [],
    }),
    authorizeRoutine: async (permission) => ({ ...access, accountId: permission, machine: false }),
  })
  expect(await (await app.request("/employee")).json()).toEqual({
    employeeId: "submission_decider",
  })
  expect(await (await app.request("/routine")).json()).toEqual({ accountId: "routine:read" })
})

test("口が断ったら403にし、理由を返す", async () => {
  const app = appWith({
    findActiveEmployee: async () => new ForbiddenError("active_employment_required"),
    authorizeRoutine: async () => new ForbiddenError("routine_forbidden"),
  })
  const employee = await app.request("/employee")
  expect(employee.status).toBe(403)
  expect(await employee.text()).toBe("active_employment_required")
  expect((await app.request("/routine")).status).toBe(403)
})
