import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RequireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { RequireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import type { ShareholderLinkReferences } from "@open-base/core/governance/shareholder/application/record-shareholder-link"
import { NotFoundError } from "@open-base/core/lib/errors"

export class ShareholderSubject {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {}
  get decidedByHuman() {
    return this.c.var.resolveOperationPrincipal() === "human"
  }
  readonly checkSubject: ShareholderLinkReferences<D1PreparedStatement>["checkSubject"] = async (
    subject,
  ) => {
    const c = this.c
    const actor = this.actor
    const feature = subject.type === "person" ? "person" : "organization"
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })
    if (disabled.includes(feature) || !actor.permissionKeys.has(feature + ":read")) {
      throw new HTTPException(403, { message: feature + "_reference_forbidden" })
    }
    if (subject.type === "person") {
      const people = new IsKnownPerson(withRevisionAccess(this.c, this.actor))
      if (!(await people.execute({ id: subject.person_id }))) {
        return new NotFoundError("person_not_found")
      }
      const guard = new RequireKnownPerson(c)
      return [guard.execute({ id: subject.person_id })]
    }
    const organizations = new IsKnownOrganization(withRevisionAccess(this.c, this.actor))
    if (!(await organizations.execute({ id: subject.organization_id }))) {
      return new NotFoundError("organization_not_found")
    }
    const guard = new RequireKnownOrganization(c)
    return [guard.execute({ id: subject.organization_id })]
  }
}
