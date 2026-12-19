import { OrganizationChangeEntity } from "@/contexts/company/organization/domain/entities/organization-change.entity"
import type { OrganizationChangeRepository } from "@/contexts/company/organization/infrastructure/repositories/organization-change.repository"
import { type CompanyChangeInput } from "@/contexts/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/kernel/domain/errors"
import type { CompanyActorValue } from "@/contexts/company/workforce/domain/values/company-actor.value"
import type { CompanyResourceWriteResult } from "@/contexts/company/revision/interface/ports/company-resources"

type Result =
  | CompanyResourceWriteResult
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>

type Context = Readonly<{
  actor: CompanyActorValue
  repository: Pick<OrganizationChangeRepository, "save">
}>

/** 組織変更を適用する。 */
export class ApplyOrganizationChange {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(change: Omit<CompanyChangeInput, "actorAccountId">): Promise<Result> {
    const aggregate = OrganizationChangeEntity.apply(this.c.actor, change)
    if (aggregate === "forbidden") return { kind: "forbidden" }
    if (aggregate instanceof Error) return { kind: "invalid", error: aggregate }
    try {
      return await this.c.repository.save(aggregate)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
