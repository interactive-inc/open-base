import type { EmployedActorAuthorization } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireOutboundConnector } from "@open-base/core/system/integration/interface/queries/require-outbound-connector"
import { ProjectReferenceSourceValue } from "@open-base/core/work/project/domain/values/project-reference-source.value"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { Bindings } from "@/bindings"

type Actor = Pick<
  Awaited<ReturnType<EmployedActorAuthorization["execute"]>>,
  "guards" | "accountId" | "requestId"
>

type Reference = Readonly<{
  /** 外部台帳の接続先。設定が無ければ、このアプリの台帳を使う。 */
  connector: string | undefined
  directory: Bindings["PROJECT_REFERENCE_DIRECTORY"]
  kind: "customer" | "offering"
  id: string
}>

/**
 * 案件が指す顧客か商品の台帳を決める。外部台帳を使う配備では、登録した接続先に問い合わせ、有効で参照してよい記録に
 * 限る。応答を待つ間に接続先が変わった場合も断る。接続先が使えないときは503で止める。
 */
export async function resolveProjectReference(
  c: Context,
  actor: Actor,
  reference: Reference,
): Promise<ProjectReferenceSourceValue> {
  const connector = reference.connector

  if (connector === undefined) {
    return new ProjectReferenceSourceValue({ external: null })
  }

  const failed = () => new HTTPException(503, { message: "project_directory_unavailable" })
  const unavailable = () =>
    new HTTPException(409, { message: "client_project_reference_unavailable" })

  if (!reference.directory || !z.uuid().lowercase().safeParse(connector).success) {
    throw failed()
  }

  const readConnector = () =>
    new RequireOutboundConnector(c)
      .execute({ id: connector, guards: actor.guards })
      .catch(() => null)
  const registered = await readConnector()

  if (!registered) {
    throw failed()
  }

  const result = await lookup(reference.directory, {
    connector_id: connector,
    kind: reference.kind,
    id: reference.id,
    account_id: actor.accountId,
    request_id: actor.requestId,
  }).catch(() => null)

  if (!result) {
    throw failed()
  }

  if (!result.active || !result.allowed) {
    throw unavailable()
  }

  if ((await readConnector())?.revision !== registered.revision) {
    throw unavailable()
  }

  return new ProjectReferenceSourceValue({
    external: {
      connector_id: connector,
      connector_revision: registered.revision,
      record_revision: result.record_revision,
    },
  })
}

async function lookup(
  directory: NonNullable<Bindings["PROJECT_REFERENCE_DIRECTORY"]>,
  input: Readonly<{
    connector_id: string
    kind: "customer" | "offering"
    id: string
    account_id: string
    request_id: string
  }>,
) {
  const responseSchema = z.strictObject({
    connector_id: z.literal(input.connector_id),
    kind: z.literal(input.kind),
    id: z.literal(input.id),
    account_id: z.literal(input.account_id),
    request_id: z.literal(input.request_id),
    active: z.boolean(),
    allowed: z.boolean(),
    record_revision: z.number().int().positive(),
  })
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new Error("project directory timed out"))
    }, 3000)
  })

  const read = async () => {
    const response = await directory.fetch(
      new Request("https://directory.invalid/resolve", {
        method: "POST",
        redirect: "error",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
        signal: controller.signal,
      }),
    )

    if (response.status !== 200) {
      throw new Error("project directory rejected the request")
    }

    return responseSchema.parse(await response.json())
  }

  try {
    return await Promise.race([read(), timeout])
  } finally {
    clearTimeout(timer)
  }
}
