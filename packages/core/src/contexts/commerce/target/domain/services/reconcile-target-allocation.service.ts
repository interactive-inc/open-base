import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"

type Target = Readonly<{
  id: string
  revision: number
  status: string
  scope: { kind: string }
  starts_on: string
  ends_on: string
  amount_yen: number
}>

/** 同じ期間の同じ種類の配分先だけで、会社の目標との過不足を計算する。 */
export class ReconcileTargetAllocationService {
  reconcile(companyId: string, allocations: readonly string[], rows: readonly Target[]) {
    const byId = new Map(rows.map((row) => [row.id, row]))
    const company = byId.get(companyId)

    if (!company || allocations.some((id) => !byId.has(id))) {
      return new NotFoundError("target_not_found")
    }

    const members = allocations.map((id) => byId.get(id)!)
    const kind = members[0]?.scope.kind

    if (
      company.status !== "active" ||
      company.scope.kind !== "company" ||
      !kind ||
      kind === "company" ||
      new Set(allocations).size !== members.length ||
      members.some(
        (target) =>
          target.status !== "active" ||
          target.scope.kind !== kind ||
          target.starts_on !== company.starts_on ||
          target.ends_on !== company.ends_on,
      )
    ) {
      return new ConflictError("target_allocation_mismatch")
    }

    const total = members.reduce((sum, row) => sum + row.amount_yen, 0)

    if (!Number.isSafeInteger(total)) {
      return new ConflictError("target_amount_overflow")
    }

    const base = Math.floor(company.amount_yen / members.length)
    const remainder = company.amount_yen % members.length

    return {
      company: { id: company.id, revision: company.revision, amount_yen: company.amount_yen },
      allocated_yen: total,
      remaining_yen: company.amount_yen - total,
      allocations: members.map((member, index) => ({
        id: member.id,
        revision: member.revision,
        amount_yen: member.amount_yen,
        equal_share_yen: base + (index < remainder ? 1 : 0),
      })),
    }
  }
}
