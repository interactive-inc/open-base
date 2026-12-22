import { HTTPException } from "hono/http-exception"

export function resolutionFailure(result: string): never {
  if (result === "company_officer_unavailable") throw new HTTPException(503, { message: result })
  const status = result.endsWith("_not_found")
    ? 404
    : result === "resolution_human_decision_required"
      ? 403
      : 409
  throw new HTTPException(status, { message: result })
}
