import { setCompanyExecution } from "@tests/company/company-execution.test-support"
import { Hono } from "hono"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { GET as GET_DEFINITIONS, POST as POST_DEFINITIONS } from "@/routes/company.definitions"
import { POST as POST_PROFILE } from "@/routes/company.profile"
import { POST as POST_ORGANIZATION_CHANGE } from "@/routes/company.organization-changes"
import { CompanyHTTPException } from "@/api/http/company/errors"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** Companyの公開routeへActorを合成し、両製品で同じHTTP契約を検証する。 */
export function createCompanyPlaceHttpTestClient(
  database: D1Database,
  actor = CompanyActorValue.restore({
    accountId: "5b3d7ccc-33e7-4afb-935e-d89535c31674",
    employeeId: null,
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities: ["company:read", "company:write"],
    permissions: ["org:write"],
  }),
) {
  const app = new Hono<CompanyHttpEnvironment>()
    .use("*", async (context, next) => {
      setCompanyExecution(context, database, () => new Date("2030-06-01T00:00:00Z"))
      context.set("companyActor", actor)
      await next()
    })
    .onError((error, context) => {
      if (!(error instanceof CompanyHTTPException)) {
        throw error
      }
      return context.json({ code: error.code }, error.status)
    })
    .get("/company/definitions", ...GET_DEFINITIONS)
    .post("/company/definitions", ...POST_DEFINITIONS)
    .post("/company/profile", ...POST_PROFILE)
    .post("/company/organization-changes", ...POST_ORGANIZATION_CHANGE)
  return (props: {
    path: string
    resources?: ReadonlyArray<CompanyResourceDraft>
    revision?: number
    commandId?: string
    organizationId?: string
  }) =>
    app.request(
      props.path,
      {
        method: props.resources === undefined ? "GET" : "POST",
        headers: {
          "content-type": "application/json",
          "x-company-organization-id": props.organizationId ?? CompanyOrganizationIdValue.DEFAULT,
          "if-match": `"${props.revision ?? 0}"`,
          "idempotency-key": props.commandId ?? `http:${props.revision ?? 0}`,
        },
        body:
          props.resources === undefined
            ? undefined
            : JSON.stringify({ reason: "Confirm place history", resources: props.resources }),
      },
      { DB: database, COMPANY_TIME_ZONE: "UTC" },
    )
}
