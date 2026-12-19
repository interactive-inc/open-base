import { DefinitionChangeEntity } from "@/contexts/company/workforce/domain/entities/definition-change.entity"
import type { DefinitionChangeRepository } from "@/contexts/company/workforce/infrastructure/repositories/definition-change.repository"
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
  repository: Pick<DefinitionChangeRepository, "save">
}>

/** 拠点・職場・職位・等級・責務・合議体の定義を更新する。 */
export class UpdateCompanyDefinitions {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(change: Omit<CompanyChangeInput, "actorAccountId">): Promise<Result> {
    const aggregate = DefinitionChangeEntity.plan("update", this.c.actor, change)
    if (aggregate === "forbidden") return { kind: "forbidden" }
    if (aggregate instanceof Error) return { kind: "invalid", error: aggregate }
    try {
      return await this.c.repository.save(aggregate)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
