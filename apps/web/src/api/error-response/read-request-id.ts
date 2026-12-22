import type { Context, Env } from "hono"

/** この要求の番号。応答の `X-Request-ID` と監査に残す番号と同じ。要求の文脈を作る前の失敗には無い。 */
export function readRequestId<E extends Env>(context: Context<E>): string | undefined {
  const variables: unknown = context.var
  if (!variables || typeof variables !== "object" || !("auditContext" in variables)) {
    return undefined
  }
  const audit = variables.auditContext
  return audit &&
    typeof audit === "object" &&
    "requestId" in audit &&
    typeof audit.requestId === "string"
    ? audit.requestId
    : undefined
}
