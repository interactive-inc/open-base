import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { createSystemSessionApplications } from "@tests/system/create-system-session-applications.test-support"
import { requireIssuedSystemSession } from "@tests/system/require-issued-system-session.test-support"
import { SystemSessionTestContext } from "@tests/system/system-session-test-context.test-support"
import {
  DELETE as DELETE_ONE,
  GET as GET_ONE,
  PATCH as PATCH_ONE,
} from "@/routes/system.notifications.$notification"
import { GET as GET_MANY, PATCH as PATCH_MANY, POST } from "@/routes/system.notifications"
import { GET as GET_UNREAD_COUNT } from "@/routes/system.notifications.unread-count"
import { systemFactory } from "@/api/http/system/system-factory"
import { describe, expect, test } from "vitest"
import { hc } from "hono/client"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { employedApiFixture } from "@tests/employed-api"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { prepareReview } from "@tests/prepare-review"

const now = new Date("2026-01-01T00:00:00.000Z")
const accountId = new AccountIdValue({ value: "bef4604e-c494-4c4b-a921-b479186557c2" }).value

describe("System Notification HTTP", () => {
  test("publish・list・detail・既読・一括既読・dismissをAccount境界で完結する", async () => {
    const fixture = await SystemSessionTestContext.create()
    await fixture.database
      .prepare(`INSERT INTO system_accounts
           (id, status, token_version, created_at, updated_at)
         VALUES (?1, 'active', 0, ?2, ?2)`)
      .bind(accountId, now.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_roles
           (id, key, kind, name, created_at, updated_at)
         VALUES ('319464a5-fe67-4a38-8e7f-07a8d64591d8', 'system:notification-sender', 'managed',
                 'Notification sender', ?1, ?1)`)
      .bind(now.getTime())
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_iam_role_permissions (role_id, permission_key)
         VALUES ('319464a5-fe67-4a38-8e7f-07a8d64591d8', 'notification:send')`)
      .run()
    await fixture.database
      .prepare(`INSERT INTO system_role_bindings
           (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
         VALUES ('01fed7f6-b372-4c2b-83ba-c5e22f432953', ?1, '319464a5-fe67-4a38-8e7f-07a8d64591d8', NULL, NULL, ?2, NULL)`)
      .bind(accountId, now.getTime())
      .run()

    const applications = createSystemSessionApplications({
      context: fixture.context,
      jwtSecret: "system-session-test-jwt-secret",
      sessionTtlMilliseconds: 604_800_000,
    })
    expect(applications).not.toBeInstanceOf(Error)
    if (applications instanceof Error) {
      return
    }
    const issuance = requireIssuedSystemSession(
      await applications.issue.execute({
        accountId,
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
      .get("/system/notifications", ...GET_MANY)
      .post("/system/notifications", ...POST)
      .patch("/system/notifications", ...PATCH_MANY)
      .get("/system/notifications/unread-count", ...GET_UNREAD_COUNT)
      .get("/system/notifications/:notification", ...GET_ONE)
      .patch("/system/notifications/:notification", ...PATCH_ONE)
      .delete("/system/notifications/:notification", ...DELETE_ONE)
    const request = (
      input: Parameters<typeof app.request>[0],
      init?: Parameters<typeof app.request>[1],
    ) =>
      app.request(input, init, {
        DB: fixture.context.env.DB,
        JWT_SECRET: "system-session-test-jwt-secret",
      })
    const client = hc<typeof app>("http://system.test", {
      fetch: request,
      headers: { authorization: `Bearer ${issuance.accessToken}` },
    })

    const published = await client.system.notifications.$post({
      json: {
        recipient_account_ids: [accountId],
        kind: "system:test",
        title: "System notification",
        body: "Portable notification body",
        source: { type: "system:test-source", id: "source-1" },
        action: { type: "system:test-action", id: "target-1" },
        resource_scope: { type: "system:test-resource", id: "resource-1" },
        priority: "high",
      },
    })
    expect(published.status).toBe(201)
    const publishedBody = await published.json()
    expect("delivery_ids" in publishedBody).toBe(true)
    if (!("delivery_ids" in publishedBody)) {
      return
    }
    const deliveryId = publishedBody.delivery_ids[0]
    expect(deliveryId).toBeTypeOf("string")
    if (deliveryId === undefined) {
      return
    }

    const unknownRecipient = await client.system.notifications.$post({
      json: {
        recipient_account_ids: [
          new AccountIdValue({ value: testAccountId("unknown-account") }).value,
        ],
        kind: "system:test",
        title: "Unknown recipient",
        body: null,
        source: null,
      },
    })
    expect(Number(unknownRecipient.status)).toBe(404)

    // 権限を読んだ後、保存する前に役割を外された人の通知は残さない。
    const revoked = await app.request(
      "/system/notifications",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${issuance.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          recipient_account_ids: [accountId],
          kind: "system:test",
          title: "Revoked",
        }),
      },
      {
        DB: interruptLocalD1(fixture.database, /insert into "system_notification_messages"/i, () =>
          fixture.database.prepare("UPDATE system_role_bindings SET revoked_at = created_at").run(),
        ),
        JWT_SECRET: "system-session-test-jwt-secret",
      },
    )
    expect(revoked.status).toBe(503)
    const refused = await client.system.notifications.$post({
      json: { recipient_account_ids: [accountId], kind: "system:test", title: "Refused" },
    })
    expect(Number(refused.status)).toBe(403)

    const listed = await client.system.notifications.$get({ query: {} })
    expect(listed.status).toBe(200)
    expect(await listed.json()).toMatchObject({
      total: 1,
      notifications: [
        {
          id: deliveryId,
          action: { type: "system:test-action", id: "target-1" },
          resource_scope: { type: "system:test-resource", id: "resource-1" },
          priority: "high",
          sender: { account_id: accountId, label: null },
        },
      ],
    })

    const unread = await client.system.notifications["unread-count"].$get()
    expect(unread.status).toBe(200)
    expect(await unread.json()).toEqual({ unread_count: 1 })

    const detail = await client.system.notifications[":notification"].$get({
      param: { notification: deliveryId },
    })
    expect(detail.status).toBe(200)
    expect(await detail.json()).toMatchObject({
      id: deliveryId,
      read_at: null,
      action: { type: "system:test-action", id: "target-1" },
      resource_scope: { type: "system:test-resource", id: "resource-1" },
      priority: "high",
    })

    // 既読・非表示を書いた直後に資格が失効したら、受信状態を全て戻し、やり直せる。
    await fixture.database
      .prepare(`CREATE TRIGGER end_session AFTER UPDATE ON system_notification_deliveries
      BEGIN UPDATE system_sessions SET revoked_at = created_at; END`)
      .run()
    for (const [path, method] of [
      ["/system/notifications", "PATCH"],
      [`/system/notifications/${deliveryId}`, "PATCH"],
      [`/system/notifications/${deliveryId}`, "DELETE"],
    ] as const) {
      const rejected = await request(path, {
        method,
        headers: {
          authorization: `Bearer ${issuance.accessToken}`,
          "content-type": "application/json",
        },
        body: method === "PATCH" ? JSON.stringify({ read: true }) : undefined,
      })
      expect(rejected.status).toBe(403)
      expect(
        await fixture.database
          .prepare("SELECT read_at,dismissed_at FROM system_notification_deliveries WHERE id=?")
          .bind(deliveryId)
          .first(),
      ).toEqual({ read_at: null, dismissed_at: null })
    }
    await fixture.database.prepare("DROP TRIGGER end_session").run()

    const marked = await client.system.notifications[":notification"].$patch({
      param: { notification: deliveryId },
      json: { read: true },
    })
    expect(marked.status).toBe(200)
    expect(await marked.json()).toMatchObject({ id: deliveryId, read_at: now.toISOString() })

    const markedAgain = await client.system.notifications.$patch({ json: { read: true } })
    expect(markedAgain.status).toBe(200)
    expect(await markedAgain.json()).toEqual({ marked_count: 0 })

    const dismissed = await client.system.notifications[":notification"].$delete({
      param: { notification: deliveryId },
    })
    expect(dismissed.status).toBe(204)

    const missing = await client.system.notifications[":notification"].$get({
      param: { notification: deliveryId },
    })
    expect(Number(missing.status)).toBe(404)
  })
})

test("従業員への通知は、保存できない題名と本文を400で、アカウントを使えない宛先を404で断る", async () => {
  const { call, db, fixture } = await employedApiFixture("/", "health", ["notification:send"], 0)
  // 従業員番号の R1 から R4 を付ける。
  await prepareReview(fixture, call, "health_review")
  const send = async (code: string, title: string, body?: string) => {
    const response = await call("company/notifications", {
      recipient_employee_code: code,
      title,
      body,
    })
    return response.status
  }

  expect(await send("R2", "会議", "変更\nあり")).toBe(201)
  // 送り主は、送った時の名前で残す。
  expect(
    await db
      .prepare("SELECT sender_account_id, sender_label FROM system_notification_messages")
      .all(),
  ).toMatchObject({
    results: [{ sender_account_id: fixture.people[0]!.accountId, sender_label: "Member 0" }],
  })
  expect(await send("R2", "会議", "")).toBe(400)
  expect(await send("R2", " ")).toBe(400)
  expect(await send("R2", "会議\n変更")).toBe(400)

  const link = fixture.resources.find(
    (resource) =>
      resource.type === "account-employee-link" &&
      resource.attributes.employeeId === fixture.people[2]!.employeeId,
  )!
  await fixture.write([{ ...link, revision: 2, state: "void" }])
  expect(await send("R3", "会議")).toBe(404)

  await db
    .prepare(
      "UPDATE system_accounts SET status = 'suspended', token_version = 1, updated_at = updated_at + 1 WHERE id = ?",
    )
    .bind(fixture.people[3]!.accountId)
    .run()
  expect(await send("R4", "会議")).toBe(404)
})
