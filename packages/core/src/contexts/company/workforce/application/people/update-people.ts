import { PersonChangeEntity } from "@/contexts/company/workforce/domain/entities/person-change.entity"
import type { PersonChangeRepository } from "@/contexts/company/workforce/infrastructure/repositories/person-change.repository"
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
  repository: Pick<PersonChangeRepository, "save">
}>

/** 人物情報を更新する。 */
export class UpdatePeople {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(change: Omit<CompanyChangeInput, "actorAccountId">): Promise<Result> {
    const aggregate = PersonChangeEntity.plan("update", this.c.actor, change)
    if (aggregate === "forbidden") return { kind: "forbidden" }
    if (aggregate instanceof Error) return { kind: "invalid", error: aggregate }
    try {
      return await this.c.repository.save(aggregate)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
