import { EmploymentChangeEntity } from "@/contexts/company/employment/domain/entities/employment-change.entity"
import type { EmploymentChangeRepository } from "@/contexts/company/employment/infrastructure/repositories/employment-change.repository"
import { type CompanyChangeInput } from "@/contexts/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@/contexts/company/kernel/domain/errors"
import type { EmploymentActor } from "@/contexts/company/employment/interface/ports/employment-actor"
import type { CompanyResourceWriteResult } from "@/contexts/company/revision/interface/ports/company-resources"

type Result =
  | CompanyResourceWriteResult
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>

type Context = Readonly<{
  actor: EmploymentActor
  repository: Pick<EmploymentChangeRepository, "save">
}>

/** 雇用契約を削除する。 */
export class DeleteEmployments {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(change: Omit<CompanyChangeInput, "actorAccountId">): Promise<Result> {
    const aggregate = EmploymentChangeEntity.plan("delete", this.c.actor, change)
    if (aggregate === "forbidden") return { kind: "forbidden" }
    if (aggregate instanceof Error) return { kind: "invalid", error: aggregate }
    try {
      return await this.c.repository.save(aggregate)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
