import { OfficerChangeEntity } from "@open-base/core/company/officer/domain/entities/officer-change.entity"
import type { OfficerChangeRepository } from "@open-base/core/company/officer/infrastructure/repositories/officer-change.repository"
import type { CompanyChangeInput } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/interface/ports/company-resources"

type Result =
  | CompanyResourceWriteResult
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>

type Context = Readonly<{
  actor: CompanyActorValue
  repository: Pick<OfficerChangeRepository, "save">
}>

/**
 * 誤って登録した役員等の任期を取り消す版を記録する。権限と任期の規則を保存の前に確かめ、会社版の競合、同じ冪等キーの再送、
 * 参照先の不在は保存する側の結果をそのまま返す。
 */
export class DeleteOfficerTerms {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(change: Omit<CompanyChangeInput, "actorAccountId">): Promise<Result> {
    const aggregate = OfficerChangeEntity.plan("void", this.c.actor, change)
    if (aggregate === "forbidden") return { kind: "forbidden" }
    if (aggregate instanceof Error) return { kind: "invalid", error: aggregate }
    try {
      return await this.c.repository.save(aggregate)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
