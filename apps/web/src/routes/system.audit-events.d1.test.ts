import { systemDatabaseMiddleware } from "@system/test/system-database-middleware.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { testAccountId } from "@system/test/system-test-id.test-support"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { createSystemSessionApplications } from "@system/test/create-system-session-applications.test-support"
import { requireIssuedSystemSession } from "@system/test/require-issued-system-session.test-support"
import { SystemSessionTestContext } from "@system/test/system-session-test-context.test-support"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { GET as GET_ONE } from "@/routes/system.audit-events.$eventId"
import { GET as GET_MANY } from "@/routes/system.audit-events"
import { describe, expect, test } from "vitest"
import { hc } from "hono/client"
import { z } from "zod"

const now = new Date("2026-01-02T00:00:00.000Z")
const occurredAt = new Date("2026-01-01T00:00:00.000Z")
const readerAccountId = zAccountId.parse(testAccountId("system-audit-reader"))
const deniedAccountId = zAccountId.parse(testAccountId("system-audit-denied"))

describe("System Audit HTTP", () => {
  test("System IAMでreadを制御し、成功・拒否を同じappend-only台帳へ自己監査する", async () => {
    const fixture = await SystemSessionTestContext.create()
    await fixture.database
      .prepare(`INSERT INTO system_accounts
           (id, status, token_version, created_at, updated_at)
         VALUES (?1, 'active', 0, ?3, ?3), (?2, 'active', 0, ?3, ?3)`)
      .bind(readerAccountId, deniedAccountId, occurredAt.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_roles
           (id, key, kind, name, created_at, updated_at)
         VALUES ('560a353d-f414-4b02-88dd-2517d0e3a1fe', 'system:audit-reader', 'managed', 'Audit reader', ?1, ?1)`)
      .bind(occurredAt.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_role_permissions (role_id, permission_key)
         VALUES ('560a353d-f414-4b02-88dd-2517d0e3a1fe', 'audit:read')`)
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_role_bindings
           (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
         VALUES ('50bf847c-b958-4039-83ef-e1a215188f70', ?1, '560a353d-f414-4b02-88dd-2517d0e3a1fe', NULL, NULL, ?2, NULL)`)
      .bind(readerAccountId, occurredAt.getTime())
      .run()

    const seedEvent = SystemAuditEventEntity.create(crypto.randomUUID(), {
      actorAccountId: readerAccountId,
      action: "system.session.issued",
      targetType: "system:session",
      targetId: "session-1",
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt,
    })
    expect(seedEvent).not.toBeInstanceOf(Error)
    if (seedEvent instanceof Error) {
      return
    }
    expect(
      await new SystemAuditEventRepository(createContext(fixture.context.env.DB)).append(seedEvent),
    ).toBeUndefined()

    const applications = createSystemSessionApplications({
      context: fixture.context,
      jwtSecret: "system-session-test-jwt-secret",
      sessionTtlMilliseconds: 604_800_000,
    })
    expect(applications).not.toBeInstanceOf(Error)
    if (applications instanceof Error) {
      return
    }
    const readerSession = requireIssuedSystemSession(
      await applications.issue.execute({
        accountId: readerAccountId,
        tokenVersion: 0,
        now: new Date(),
        auditContext: { authorizationJson: null, metadataJson: null },
      }),
    )
    const deniedSession = requireIssuedSystemSession(
      await applications.issue.execute({
        accountId: deniedAccountId,
        tokenVersion: 0,
        now: new Date(),
        auditContext: { authorizationJson: null, metadataJson: null },
      }),
    )

    const app = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (context, next) => {
        context.set("now", () => now)
        await next()
      })
      .get("/system/audit-events", ...GET_MANY)
      .get("/system/audit-events/:eventId", ...GET_ONE)
    const request = (
      input: Parameters<typeof app.request>[0],
      init?: Parameters<typeof app.request>[1],
    ) =>
      app.request(input, init, {
        DB: fixture.context.env.DB,
        JWT_SECRET: "system-session-test-jwt-secret",
      })
    const reader = hc<typeof app>("http://system.test", {
      fetch: request,
      headers: { authorization: `Bearer ${readerSession.accessToken}` },
    })
    const denied = hc<typeof app>("http://system.test", {
      fetch: request,
      headers: { authorization: `Bearer ${deniedSession.accessToken}` },
    })

    const listed = await reader.system["audit-events"].$get({ query: {} })
    expect(listed.status).toBe(200)
    const listedBody = await listed.json()
    expect("events" in listedBody).toBe(true)
    if (!("events" in listedBody)) {
      return
    }
    expect(listedBody.total).toBe(3)
    expect(listedBody.events.some((event) => event.event_id === seedEvent.eventId)).toBe(true)

    const detailed = await reader.system["audit-events"][":eventId"].$get({
      query: {},
      param: { eventId: seedEvent.eventId },
    })
    expect(detailed.status).toBe(200)
    expect(await detailed.json()).toMatchObject({
      event_id: seedEvent.eventId,
      action: "system.session.issued",
    })

    const forbidden = await denied.system["audit-events"].$get({ query: {} })
    expect(Number(forbidden.status)).toBe(403)
    expect(
      (await fixture.database
        .prepare(`SELECT count(*) AS total
           FROM system_audit_events
           WHERE action = 'system.audit.list' AND outcome = 'denied'`)
        .first<Record<string, unknown>>()) as { total: number },
    ).toEqual({ total: 1 })
  })

  test("続きのページは最初の境界を渡すと、一覧の自己監査や途中の追記でずれず開始時の行を各1回だけ返す", async () => {
    const fixture = await SystemSessionTestContext.create()
    // access tokenの期限は実時刻で検査されるため、発行を実時刻に置き、要求時刻と既存行をその後へ並べる。
    const issuedAt = new Date()
    const at = (seconds: number) => new Date(issuedAt.getTime() + seconds * 1000)
    const requestedAt = at(60)
    await fixture.database
      .prepare(`INSERT INTO system_accounts
           (id, status, token_version, created_at, updated_at)
         VALUES (?1, 'active', 0, ?2, ?2)`)
      .bind(readerAccountId, issuedAt.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_roles
           (id, key, kind, name, created_at, updated_at)
         VALUES ('560a353d-f414-4b02-88dd-2517d0e3a1fe', 'system:audit-reader', 'managed', 'Audit reader', ?1, ?1)`)
      .bind(issuedAt.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_role_permissions (role_id, permission_key)
         VALUES ('560a353d-f414-4b02-88dd-2517d0e3a1fe', 'audit:read')`)
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_role_bindings
           (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
         VALUES ('50bf847c-b958-4039-83ef-e1a215188f70', ?1, '560a353d-f414-4b02-88dd-2517d0e3a1fe', NULL, NULL, ?2, NULL)`)
      .bind(readerAccountId, issuedAt.getTime())
      .run()

    const repository = new SystemAuditEventRepository(createContext(fixture.context.env.DB))
    const append = async (props: Readonly<{ targetId: string; occurredAt: Date }>) => {
      const event = SystemAuditEventEntity.create(crypto.randomUUID(), {
        actorAccountId: deniedAccountId,
        action: "system.record.updated",
        targetType: "system:record",
        targetId: props.targetId,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: null,
        beforeJson: null,
        afterJson: null,
        metadataJson: null,
        occurredAt: props.occurredAt,
      })
      if (event instanceof Error) {
        throw event
      }
      expect(await repository.append(event)).toBeUndefined()
      return event.eventId
    }
    const seedIds = [
      await append({ targetId: "a", occurredAt: at(1) }),
      await append({ targetId: "b", occurredAt: at(2) }),
      await append({ targetId: "c", occurredAt: at(2) }),
      await append({ targetId: "d", occurredAt: at(3) }),
    ]

    const applications = createSystemSessionApplications({
      context: fixture.context,
      jwtSecret: "system-session-test-jwt-secret",
      sessionTtlMilliseconds: 604_800_000,
    })
    if (applications instanceof Error) {
      throw applications
    }
    const readerSession = await applications.issue.execute({
      accountId: readerAccountId,
      tokenVersion: 0,
      now: issuedAt,
      auditContext: { authorizationJson: null, metadataJson: null },
    })
    if (readerSession instanceof Error || readerSession.kind === "rejected") {
      throw new Error("reader session was not issued")
    }

    const app = systemFactory
      .createApp()
      .use("*", systemDatabaseMiddleware)
      .use("*", async (context, next) => {
        context.set("now", () => requestedAt)
        await next()
      })
      .get("/system/audit-events", ...GET_MANY)
    const reader = hc<typeof app>("http://system.test", {
      fetch: (input: Parameters<typeof app.request>[0], init?: Parameters<typeof app.request>[1]) =>
        app.request(input, init, {
          DB: fixture.context.env.DB,
          JWT_SECRET: "system-session-test-jwt-secret",
        }),
      headers: { authorization: `Bearer ${readerSession.accessToken}` },
    })
    const pageSchema = z.object({
      events: z.array(z.object({ event_id: z.string() })),
      total: z.number(),
      boundary: z.string().nullable().optional(),
    })
    const occurredFrom = at(0.5).toISOString()
    const readPage = async (query: Readonly<{ offset: string; boundary?: string }>) => {
      const response = await reader.system["audit-events"].$get({
        query: { limit: "2", occurred_from: occurredFrom, ...query },
      })
      expect(response.status).toBe(200)
      return pageSchema.parse(await response.json())
    }

    const first = await readPage({ offset: "0" })
    expect(first.total).toBe(4)
    const boundary = String(first.boundary)
    const thirdPartyId = await append({ targetId: "late", occurredAt: requestedAt })
    const second = await readPage({ offset: "2", boundary })

    const collected = [...first.events, ...second.events].map((event) => event.event_id)
    expect(collected.toSorted()).toEqual(seedIds.toSorted())
    expect(new Set(collected).size).toBe(4)
    expect(collected).not.toContain(thirdPartyId)
    expect(second.total).toBe(4)
    expect(second.boundary).toBe(boundary)

    const unbounded = await readPage({ offset: "2" })
    expect(unbounded.total).toBeGreaterThan(4)
    expect(unbounded.boundary?.startsWith(`${requestedAt.getTime()}.`)).toBe(true)
  })
})
