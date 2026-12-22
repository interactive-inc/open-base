import { HTTPException } from "hono/http-exception"

export function shareholderFailure(result: string): never {
  const status = result.endsWith("_not_found")
    ? 404
    : result === "shareholder_human_decision_required"
      ? 403
      : 409
  throw new HTTPException(status, { message: result })
}
