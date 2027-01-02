import { expect, test } from "vitest"
import { createSystemWorkTestFixture } from "@tests/system/create-system-work-test-fixture.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { AuthorizeSystemRead } from "@open-base/core/access/authorization/interface/queries/authorize-system-read"
import { McpEventService } from "@open-base/core/messaging/notification/interface/operations/mcp-event-service"

test("署名付き購読、再送、解除、資格失効を配信前に検査する", async () => {
  const fixture = await createSystemWorkTestFixture()
  const owner = fixture.claims("owner")
  const recipient = fixture.claims("recipient")
  const origin = "https://receiver.example.com"
  const secret = "whsec_" + btoa("s".repeat(32))
  let position = 0
  let fail = false
  const sent: { eventId: string; url: string }[] = []
  const make = () =>
    new McpEventService(createContext(fixture.db), {
      authorize: (authentication, at) =>
        new AuthorizeSystemRead(createContext(fixture.db)).execute({ authentication, at }),
      keys: JSON.stringify({ 1: btoa("k".repeat(32)) }),
      callbackOrigins: [origin],
      sources: {
        "record.updated": {
          description: "A record changed",
          inputSchema: { type: "object" },
          payloadSchema: { type: "object" },
          allowed: (permissions) => permissions.has("system:work:read"),
          accepts: (args) => Object.keys(args).length === 0,
          start: async () => position,
          next: async (account, _, __, cursor) =>
            position > cursor && account === owner.accountId
              ? {
                  position,
                  eventId: String(position),
                  occurredAt: Date.now(),
                  data: { id: "record" },
                }
              : null,
        },
      },
      deliver: async (url, init) => {
        expect(init.redirect).toBe("error")
        const headers = new Headers(init.headers)
        if (typeof init.body !== "string") {
          throw new Error("expected JSON body")
        }
        const body = init.body
        const parsed = JSON.parse(body)
        const key = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode("s".repeat(32)),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"],
        )
        const signed = btoa(
          String.fromCharCode(
            ...new Uint8Array(
              await crypto.subtle.sign(
                "HMAC",
                key,
                new TextEncoder().encode(
                  headers.get("webhook-id") + "." + headers.get("webhook-timestamp") + "." + body,
                ),
              ),
            ),
          ),
        )
        expect(headers.get("webhook-signature")).toBe("v1," + signed)
        if (parsed.type === "verification") {
          return Response.json({ challenge: parsed.challenge })
        }
        sent.push({ eventId: parsed.eventId, url })
        if (fail) {
          fail = false
          return new Response(null, { status: 503 })
        }
        return new Response(null, { status: 204 })
      },
    })
  const subscribe = async (path: string, auth = owner) => {
    const response = await make().handle(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "events/subscribe",
        params: {
          name: "record.updated",
          arguments: {},
          delivery: { mode: "webhook", url: origin + path, secret },
        },
      },
      auth,
    )
    return await response!.json()
  }
  const due = async () => {
    await fixture.db
      .prepare("UPDATE system_mcp_event_subscriptions SET next_at=0 WHERE status='active'")
      .run()
    await make().dispatch()
  }
  const first = (await subscribe("/first")) as { result: { id: string } }
  expect(first).toMatchObject({ result: { id: expect.any(String) } })
  expect(await subscribe("/first")).toMatchObject({ result: { id: first.result.id } })
  await subscribe("/second", recipient)
  position = 1
  fail = true
  await due()
  await due()
  await due()
  expect(sent).toEqual([
    { url: origin + "/first", eventId: "record.updated.1" },
    { url: origin + "/first", eventId: "record.updated.1" },
  ])
  const encrypted = await fixture.db
    .prepare("SELECT envelope FROM system_mcp_event_subscriptions")
    .all()
  expect(JSON.stringify(encrypted)).not.toContain(secret)
  expect(JSON.stringify(encrypted)).not.toContain(origin)
  await make().handle(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "events/unsubscribe",
      params: {
        name: "record.updated",
        arguments: {},
        delivery: { mode: "webhook", url: origin + "/first" },
      },
    },
    owner,
  )
  position = 2
  await due()
  expect(sent).toHaveLength(2)
  await subscribe("/revoked")
  await fixture.db
    .prepare(
      "UPDATE system_accounts SET status='suspended',token_version=token_version+1,updated_at=updated_at+1 WHERE id=?",
    )
    .bind(owner.accountId)
    .run()
  position = 3
  await due()
  expect(sent).toHaveLength(2)
})
