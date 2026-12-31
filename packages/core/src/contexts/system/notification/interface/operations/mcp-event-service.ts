import { sql, type SQL } from "drizzle-orm"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { toHex } from "@open-base/core/lib/crypto/to-hex"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"

type Args = Record<string, unknown>
type EventSource = Readonly<{
  description: string
  inputSchema: object
  payloadSchema: object
  allowed: (permissions: ReadonlySet<string>) => boolean
  accepts: (args: Args) => boolean
  start: () => Promise<number>
  next: (
    owner: string,
    principal: string,
    args: Args,
    cursor: number,
  ) => Promise<{
    position: number
    eventId: string
    occurredAt: number
    data: object
  } | null>
}>
type Options = Readonly<{
  sources: Readonly<Record<string, EventSource>>
  /** 現在の認証と権限の再照合は入口で組み立てる。 */
  authorize: (
    authentication: SystemReadAuthentication,
    at: Date,
  ) => Promise<
    | {
        permissionKeys: ReadonlySet<string>
        principalId: string | null
        assertions: (at: Date) => ReadonlyArray<D1PreparedStatement> | Error
      }
    | null
    | Error
  >
  callbackOrigins: readonly string[]
  keys: string
  /** 配備側が信頼した公開 HTTPS 宛先だけに接続する transport。 */
  deliver: (url: string, init: RequestInit) => Promise<Response>
}>
type Row = {
  id: string
  account_id: string
  event_name: string
  envelope: string
  expires_at: number
  cursor: number
  generation: number
  attempts: number
  lease: string | null
}
type Stored = { url: string; secret: string; args: Args; authentication: SystemReadAuthentication }
const table = "system_mcp_event_subscriptions"
const encoder = new TextEncoder()

/** MCP Events の webhook 購読と配信。業務の種類、認証方式、許可する宛先は組み立て側が渡す。 */
export class McpEventService {
  private readonly sealer: JsonSealer

  constructor(
    private readonly c: Context,
    private readonly options: Options,
  ) {
    this.sealer = JsonSealer.fromEnv(options.keys, "MCP_EVENT_KEYS")
  }

  private static record(value: unknown): value is Args {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }

  private static canonical(this: void, value: unknown): unknown {
    return Array.isArray(value)
      ? value.map(McpEventService.canonical)
      : McpEventService.record(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, McpEventService.canonical(value[key])]),
          )
        : value
  }

  private static keyBytes(secret: string) {
    if (!secret.startsWith("whsec_")) {
      return null
    }

    const bytes = decodeBase64(secret.slice(6))

    return bytes && bytes.length >= 24 && bytes.length <= 64 ? bytes : null
  }

  private statement(query: SQL) {
    return toD1Statement(this.c.env.DB, query)
  }

  private callback(raw: unknown): string | null {
    if (typeof raw !== "string" || raw.length > 2048) {
      return null
    }

    try {
      const url = new URL(raw)

      if (
        url.protocol !== "https:" ||
        url.port ||
        url.username ||
        url.password ||
        url.hash ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
        !this.options.callbackOrigins.includes(url.origin)
      ) {
        return null
      }

      return url.href
    } catch {
      return null
    }
  }

  private async id(owner: string, name: string, args: Args, url: string) {
    return toHex(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          encoder.encode(JSON.stringify([owner, name, McpEventService.canonical(args), url])),
        ),
      ),
    )
  }

  private async post(stored: Stored, subscriptionId: string, eventId: string, body: object) {
    if (this.callback(stored.url) !== stored.url) {
      throw new Error("callback_not_allowed")
    }

    const bytes = McpEventService.keyBytes(stored.secret)

    if (!bytes) {
      throw new Error("secret_invalid")
    }

    const payload = JSON.stringify(body)

    if (encoder.encode(payload).length > 262144) {
      throw new Error("event_too_large")
    }

    const timestamp = Math.floor(Date.now() / 1000).toString()

    const key = await crypto.subtle.importKey(
      "raw",
      bytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    )

    const signature = toBase64(
      new Uint8Array(
        await crypto.subtle.sign(
          "HMAC",
          key,
          encoder.encode(eventId + "." + timestamp + "." + payload),
        ),
      ),
    )

    return this.options.deliver(stored.url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        "webhook-id": eventId,
        "webhook-timestamp": timestamp,
        "webhook-signature": "v1," + signature,
        "X-MCP-Subscription-Id": subscriptionId,
      },
      body: payload,
    })
  }

  private async verify(stored: Stored, subscriptionId: string) {
    const challenge = crypto.randomUUID()

    const reply = await this.post(stored, subscriptionId, crypto.randomUUID(), {
      type: "verification",
      challenge,
    })

    if (!reply.ok || !reply.body) {
      return false
    }

    const reader = reply.body.getReader()
    const decoder = new TextDecoder()
    let text = ""

    try {
      for (;;) {
        const part = await reader.read()

        if (part.done) {
          break
        }

        text += decoder.decode(part.value, { stream: true })

        if (text.length > 2048) {
          return false
        }
      }

      text += decoder.decode()

      const echoed = (JSON.parse(text) as Args).challenge

      if (typeof echoed !== "string" || echoed.length !== challenge.length) {
        return false
      }

      let difference = 0

      for (let i = 0; i < challenge.length; i++) {
        difference |= challenge.charCodeAt(i) ^ echoed.charCodeAt(i)
      }

      return difference === 0
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  }

  /** tools と同じ認証を通った JSON-RPC だけを扱う。他のメソッドは既存の MCP サーバーへ返す。 */
  async handle(
    message: unknown,
    authentication: SystemReadAuthentication,
  ): Promise<Response | null> {
    if (
      !McpEventService.record(message) ||
      typeof message.method !== "string" ||
      !message.method.startsWith("events/")
    ) {
      return null
    }

    const id = message.id ?? null
    const result = (value: object) => Response.json({ jsonrpc: "2.0", id, result: value })

    const error = (code: number, detail: string) =>
      Response.json({ jsonrpc: "2.0", id, error: { code, message: detail } })

    if (message.jsonrpc !== "2.0" || (typeof id !== "string" && typeof id !== "number")) {
      return error(-32600, "Invalid request")
    }

    const proof = await this.options.authorize(authentication, new Date())

    if (!proof || proof instanceof Error) {
      return error(-32000, "Access denied")
    }

    if (message.method === "events/list") {
      return result({
        events: Object.entries(this.options.sources)
          .filter((entry) => entry[1].allowed(proof.permissionKeys))
          .map((entry) => ({
            name: entry[0],
            description: entry[1].description,
            delivery: ["webhook"],
            inputSchema: entry[1].inputSchema,
            payloadSchema: entry[1].payloadSchema,
          })),
      })
    }

    if (message.method !== "events/subscribe" && message.method !== "events/unsubscribe") {
      return error(-32601, "Method not found")
    }

    const raw = message.params
    const p = McpEventService.record(raw) ? { ...raw, arguments: raw.arguments ?? {} } : raw

    if (
      !McpEventService.record(p) ||
      typeof p.name !== "string" ||
      !McpEventService.record(p.arguments) ||
      !McpEventService.record(p.delivery) ||
      p.delivery.mode !== "webhook"
    ) {
      return error(-32602, "Invalid subscription")
    }

    const source = Object.hasOwn(this.options.sources, p.name)
      ? this.options.sources[p.name]
      : undefined

    const url = this.callback(p.delivery.url)

    if (!source || !url || !source.accepts(p.arguments)) {
      return error(-32602, "Invalid subscription")
    }

    const subscriptionId = await this.id(authentication.accountId, p.name, p.arguments, url)

    if (message.method === "events/unsubscribe") {
      await this.statement(
        sql`UPDATE system_mcp_event_subscriptions SET status='stopped', generation=generation+1, envelope='{}', lease=NULL, lease_until=NULL WHERE id=${subscriptionId} AND account_id=${authentication.accountId}`,
      ).run()

      return result({})
    }

    if (
      !source.allowed(proof.permissionKeys) ||
      typeof p.delivery.secret !== "string" ||
      !McpEventService.keyBytes(p.delivery.secret) ||
      (p.cursor !== undefined && p.cursor !== null)
    ) {
      return error(-32602, "Invalid subscription")
    }

    const ttl = p.ttlMs === undefined || p.ttlMs === null ? 86400000 : p.ttlMs

    if (typeof ttl !== "number" || !Number.isSafeInteger(ttl) || ttl <= 0) {
      return error(-32602, "Invalid lifetime")
    }

    const stored: Stored = { url, secret: p.delivery.secret, args: p.arguments, authentication }

    try {
      if (!(await this.verify(stored, subscriptionId))) {
        return error(-32015, "Callback verification failed")
      }

      const now = Date.now()
      const expires = Math.min(now + ttl, now + 86400000, authentication.expiresAtMs)

      if (expires <= now) {
        return error(-32000, "Authorization expired")
      }

      const sealed = await this.sealer.seal(stored, { table, id: subscriptionId, revision: 1 })

      if (sealed instanceof Error) {
        return error(-32000, "Subscription storage unavailable")
      }

      const cursor = await source.start()
      const guards = proof.assertions(new Date())

      if (guards instanceof Error) {
        return error(-32000, "Access denied")
      }

      await this.c.env.DB.batch([
        ...guards,
        this.statement(sql`INSERT INTO system_mcp_event_subscriptions
          (id,account_id,event_name,envelope,expires_at,cursor,generation,next_at,attempts,status)
          VALUES (${subscriptionId},${authentication.accountId},${p.name},${JSON.stringify(sealed)},${expires},${cursor},1,${now},0,'active')
          ON CONFLICT(id) DO UPDATE SET envelope=excluded.envelope, expires_at=excluded.expires_at,
            cursor=CASE WHEN status='active' AND expires_at > excluded.next_at THEN cursor ELSE excluded.cursor END,
            generation=generation+1, next_at=excluded.next_at, attempts=0, status='active', lease=NULL, lease_until=NULL`),
      ])

      return result({
        id: subscriptionId,
        refreshBefore: new Date(expires).toISOString(),
        cursor: null,
        truncated: false,
      })
    } catch {
      return error(-32015, "Subscription or callback unavailable")
    }
  }

  /** SDK の initialize 結果に、実装済みのイベント能力だけを加える。 */
  async advertise(response: Response): Promise<Response> {
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      return response
    }

    const value = await response
      .clone()
      .json()
      .catch(() => null)

    if (
      !McpEventService.record(value) ||
      !McpEventService.record(value.result) ||
      !McpEventService.record(value.result.capabilities)
    ) {
      return response
    }

    value.result.capabilities.events = {}

    const headers = new Headers(response.headers)

    headers.delete("content-length")

    return Response.json(value, { status: response.status, headers })
  }

  /** 一つの購読につき同時に一つの配信。失敗時はカーソルを進めず再試行する。 */
  async dispatch() {
    const now = Date.now()

    const due = await this.statement(sql`SELECT id FROM system_mcp_event_subscriptions
      WHERE status='active' AND next_at<=${now} AND (lease_until IS NULL OR lease_until<=${now})
      ORDER BY next_at,id LIMIT 20`).all<{ id: string }>()

    await Promise.all(
      due.results.map(async (subscription) => {
        const lease = crypto.randomUUID()

        const row =
          await this.statement(sql`UPDATE system_mcp_event_subscriptions SET lease=${lease},lease_until=${now + 60000}
        WHERE id=${subscription.id} AND status='active' AND next_at<=${now} AND (lease_until IS NULL OR lease_until<=${now})
        RETURNING *`).first<Row>()

        if (!row) {
          return
        }

        const finish = (cursor: number, attempts: number, nextAt: number, status: string) =>
          this.statement(sql`UPDATE system_mcp_event_subscriptions
        SET cursor=${cursor},attempts=${attempts},next_at=${nextAt},status=${status},lease=NULL,lease_until=NULL,
        envelope=CASE WHEN ${status}='stopped' THEN '{}' ELSE envelope END
        WHERE id=${row.id} AND generation=${row.generation} AND lease=${lease}`).run()

        const stop = () => finish(row.cursor, row.attempts, now, "stopped")

        const retry = () =>
          row.attempts >= 7
            ? stop()
            : finish(
                row.cursor,
                row.attempts + 1,
                Date.now() + Math.min(3600000, 1000 * 2 ** (row.attempts + 1)),
                "active",
              )

        try {
          if (row.expires_at <= Date.now()) {
            await stop()

            return
          }

          const opened = await this.sealer.open(JSON.parse(row.envelope), {
            table,
            id: row.id,
            revision: 1,
          })

          if (opened instanceof Error || !McpEventService.record(opened)) {
            await stop()

            return
          }

          const stored = opened as unknown as Stored

          if (stored.authentication.accountId !== row.account_id || !this.callback(stored.url)) {
            await stop()

            return
          }

          const source = this.options.sources[row.event_name]

          const proof = await this.options.authorize(stored.authentication, new Date())

          if (proof instanceof Error) {
            await retry()

            return
          }

          if (
            !source ||
            !proof ||
            !source.allowed(proof.permissionKeys) ||
            !source.accepts(stored.args)
          ) {
            await stop()

            return
          }

          if (!proof.principalId) {
            await stop()

            return
          }

          const watermark = await source.start()

          const event = await source.next(
            row.account_id,
            proof.principalId,
            stored.args,
            row.cursor,
          )

          if (!event) {
            await finish(Math.max(row.cursor, watermark), 0, now + 1000, "active")

            return
          }

          if (!Number.isSafeInteger(event.position) || event.position <= row.cursor) {
            await stop()

            return
          }

          const guards = proof.assertions(new Date())

          if (guards instanceof Error) {
            await stop()

            return
          }

          // 認可と購読の版を送信の直前に再確認。失効・解除された古い配信は送らない。
          const checked = await this.c.env.DB.batch([
            ...guards,
            this.statement(
              sql`SELECT id FROM system_mcp_event_subscriptions WHERE id=${row.id} AND generation=${row.generation} AND lease=${lease} AND status='active' AND expires_at>${Date.now()}`,
            ),
          ])

          if (!checked.at(-1)?.results.length) {
            return
          }

          const eventId = row.event_name + "." + event.eventId

          const response = await this.post(stored, row.id, eventId, {
            eventId,
            name: row.event_name,
            timestamp: new Date(event.occurredAt).toISOString(),
            data: event.data,
            cursor: null,
          })

          await response.body?.cancel().catch(() => undefined)

          if (response.ok) {
            await finish(event.position, 0, now, "active")

            return
          }

          if (
            response.status === 410 ||
            response.status === 413 ||
            (response.status >= 400 && response.status < 500 && response.status !== 429)
          ) {
            await stop()

            return
          }

          await retry()
        } catch {
          await retry()
        }
      }),
    )
  }
}
