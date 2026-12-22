import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireOutboundConnector } from "@open-base/core/system/integration/interface/queries/require-outbound-connector"
import { z } from "zod"
import type { Bindings } from "@/bindings"
import { RequireActiveCustomer } from "@open-base/core/external/counterparty/interface/queries/require-active-customer"
import { RequireActiveOffering } from "@open-base/core/catalog/offering/interface/queries/require-active-offering"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { HTTPException } from "hono/http-exception"

export function projectReferences(
  c: Context,
  permissions: ReadonlySet<string>,
  enabledOptInApps: string | undefined,
  at: Date,
  external?: {
    env: Pick<
      Bindings,
      "PROJECT_REFERENCE_DIRECTORY" | "PROJECT_CUSTOMER_CONNECTOR" | "PROJECT_OFFERING_CONNECTOR"
    >
    accountId: string
    requestId: string
    guards: readonly D1PreparedStatement[]
  },
) {
  const date = at.toISOString().slice(0, 10)
  const disabled = resolveDisabledFeatureKeys({ enabledOptInApps, disabledDefaultApps: undefined })
  return (kind: "customer" | "offering", id: string) => {
    // 参照の種類の名前は外部台帳との取り決めなので、機能キーと権限はcontextの名前へ写す。
    const context = kind === "customer" ? "counterparty" : "offering"
    if (disabled.includes(context) || !permissions.has(`${context}:read`)) {
      throw new HTTPException(403, { message: "project_reference_forbidden" })
    }
    const connector =
      kind === "customer"
        ? external?.env.PROJECT_CUSTOMER_CONNECTOR
        : external?.env.PROJECT_OFFERING_CONNECTOR
    if (connector !== undefined && external) {
      return validateExternal(c, external, connector, kind, id)
    }
    const guard =
      kind === "customer"
        ? new RequireActiveCustomer(c).execute({ id, date })
        : new RequireActiveOffering(c).execute({ id, date })
    return { source: { kind: "local" as const }, guard }
  }
}

async function validateExternal(
  c: Context,
  external: NonNullable<Parameters<typeof projectReferences>[4]>,
  connector: string,
  kind: "customer" | "offering",
  id: string,
) {
  const failed = () => new HTTPException(503, { message: "project_directory_unavailable" })
  const directory = external.env.PROJECT_REFERENCE_DIRECTORY
  if (!directory || !z.uuid().lowercase().safeParse(connector).success) {
    throw failed()
  }
  const registered = await new RequireOutboundConnector(c)
    .execute({ id: connector, guards: external.guards })
    .catch(() => null)
  if (!registered) {
    throw failed()
  }
  const input = {
    connector_id: connector,
    kind,
    id,
    account_id: external.accountId,
    request_id: external.requestId,
  }
  const responseSchema = z.strictObject({
    connector_id: z.literal(connector),
    kind: z.literal(kind),
    id: z.literal(id),
    account_id: z.literal(external.accountId),
    request_id: z.literal(external.requestId),
    active: z.boolean(),
    allowed: z.boolean(),
    record_revision: z.number().int().positive(),
  })
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(failed())
      }, 3000)
    })
    const lookup = async () => {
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
        throw failed()
      }
      return responseSchema.parse(await response.json())
    }
    const result = await Promise.race([lookup(), timeout]).catch(() => null)
    if (!result) {
      throw failed()
    }
    if (!result.active || !result.allowed) {
      throw new HTTPException(409, { message: "client_project_reference_unavailable" })
    }
    return {
      guard: registered.guard,
      source: {
        kind: "external" as const,
        connector_id: connector,
        connector_revision: registered.revision,
        record_revision: result.record_revision,
      },
    }
  } finally {
    clearTimeout(timer)
  }
}
