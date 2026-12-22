import { type LifecycleVersionMutation } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { type PersonnelActionProjection } from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { employmentChanges } from "@open-base/core/database/statements/company/employment/employment-changes"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { assignmentChanges } from "@open-base/core/database/statements/company/organization/assignment-changes"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"

function mutationStatements(
  db: D1Database,
  mutation: LifecycleVersionMutation,
  context: {
    businessDate: string
    newEmploymentType: PersonnelActionProjection["newEmploymentType"]
    publicAssignmentPeriodIds: ReadonlySet<string>
    projectedEmploymentIds: ReadonlySet<string>
    /** 訂正で元の発令を戻している段階か。 */
    restoring: boolean
  },
): ReadonlyArray<D1PreparedStatement> {
  switch (mutation.periodType) {
    case "employment": {
      const period = mutation.after
      // 公開した雇用は投影が期間と雇用の表を書く。公開履歴へ未接続の雇用だけをここで書く。
      if (context.projectedEmploymentIds.has(period.employmentId)) {
        // 訂正は元の発令を戻してから置き換える。戻す段階で子の期間を開き直せるよう、雇用の表だけを
        // 一時的に戻す。期間の版と最終の値は、batch の最後に投影が書く。
        if (!context.restoring || mutation.before === null) {
          return []
        }
        return [
          toD1Statement(
            db,
            employmentChanges.endEmployment({
              employmentId: period.employmentId,
              endsOn: period.endsOn,
              isVoid: period.isVoid ? 1 : 0,
              updatedAt: period.recordedAt * 1_000,
            }),
          ),
        ]
      }
      return [
        toD1Statement(
          db,
          employmentChanges.appendEmploymentPeriod({
            periodId: period.periodId,
            revision: period.revision,
            employeeId: period.employeeId,
            startsOn: period.startsOn,
            endsOn: period.endsOn,
            isVoid: period.isVoid ? 1 : 0,
            recordedByActionId: period.recordedByActionId,
            recordedAt: period.recordedAt,
          }),
        ),
        ...(mutation.before === null
          ? [
              toD1Statement(
                db,
                employmentChanges.registerEmployment({
                  employmentId: period.employmentId,
                  employeeId: period.employeeId,
                  startsOn: period.startsOn,
                  endsOn: period.endsOn,
                  isVoid: period.isVoid ? 1 : 0,
                  recordedAt: period.recordedAt * 1_000,
                  employmentType: context.newEmploymentType,
                }),
              ),
            ]
          : []),
        toD1Statement(
          db,
          employmentChanges.endEmployment({
            employmentId: period.employmentId,
            endsOn: period.endsOn,
            isVoid: period.isVoid ? 1 : 0,
            updatedAt: period.recordedAt * 1_000,
          }),
        ),
      ]
    }
    case "status": {
      const period = mutation.after
      if (context.projectedEmploymentIds.has(period.employmentPeriodId)) {
        return []
      }
      return [
        toD1Statement(
          db,
          lifecycleChanges.appendEmployeeStatus({
            periodId: period.periodId,
            revision: period.revision,
            employmentPeriodId: period.employmentPeriodId,
            employeeId: period.employeeId,
            status: period.status,
            startsOn: period.startsOn,
            endsOn: period.endsOn,
            isVoid: period.isVoid ? 1 : 0,
            recordedByActionId: period.recordedByActionId,
            recordedAt: period.recordedAt,
          }),
        ),
        toD1Statement(
          db,
          employmentChanges.changeEmploymentStatus({
            employmentId: period.employmentPeriodId,
            status: period.status === "active" ? "ACTIVE" : "ON_LEAVE",
            updatedAt: period.recordedAt * 1_000,
            isVoid: period.isVoid ? 1 : 0,
            startsOn: period.startsOn,
            businessDate: context.businessDate,
            endsOn: period.endsOn,
          }),
        ),
      ]
    }
    case "assignment": {
      const period = mutation.after
      return [
        toD1Statement(
          db,
          assignmentChanges.appendAssignmentPeriod({
            periodId: period.periodId,
            revision: period.revision,
            employmentId: period.employmentPeriodId,
            employeeId: period.employeeId,
            organizationUnitId: period.organizationUnitId,
            assignmentType: period.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT",
            positionTitle: period.positionTitle,
            managerEmployeeId: context.publicAssignmentPeriodIds.has(period.periodId)
              ? null
              : period.managerEmployeeId,
            startsOn: period.startsOn,
            endsOn: period.endsOn,
            isVoid: period.isVoid ? 1 : 0,
            recordedByActionId: period.recordedByActionId,
            recordedAt: period.recordedAt * 1_000,
          }),
        ),
      ]
    }
    case "responsibility": {
      const period = mutation.after
      return [
        toD1Statement(
          db,
          assignmentChanges.appendResponsibilityPeriod({
            periodId: period.periodId,
            revision: period.revision,
            employmentId: period.employmentId,
            employeeId: period.employeeId,
            organizationUnitId: period.organizationUnitId,
            startsOn: period.startsOn,
            endsOn: period.endsOn,
            isVoid: period.isVoid ? 1 : 0,
            recordedByActionId: period.recordedByActionId,
            recordedAt: period.recordedAt * 1_000,
            responsibilityType: workforceResponsibilityType.parseWorkforceResponsibilityType(
              period.responsibilityType,
            ),
          }),
        ),
      ]
    }
  }
}

function organizationMutations(
  mutations: ReadonlyArray<LifecycleVersionMutation>,
): ReadonlyArray<LifecycleVersionMutation> {
  return mutations.filter(
    (mutation) => mutation.periodType === "assignment" || mutation.periodType === "responsibility",
  )
}

function orderedMutations(
  mutations: ReadonlyArray<LifecycleVersionMutation>,
): ReadonlyArray<LifecycleVersionMutation> {
  const closingOrder = { responsibility: 0, assignment: 1, status: 2, employment: 3 } as const
  const openingOrder = { employment: 4, status: 5, assignment: 6, responsibility: 7 } as const
  const orderOf = (mutation: LifecycleVersionMutation): number => {
    const previous = mutation.before
    const next = mutation.after
    const closesPeriod =
      next.isVoid ||
      (previous !== null &&
        !previous.isVoid &&
        next.startsOn >= previous.startsOn &&
        next.endsOn !== null &&
        (previous.endsOn === null || next.endsOn <= previous.endsOn))
    return closesPeriod ? closingOrder[mutation.periodType] : openingOrder[mutation.periodType]
  }

  const compare = (left: LifecycleVersionMutation, right: LifecycleVersionMutation): number => {
    const typeOrder = orderOf(left) - orderOf(right)
    if (typeOrder !== 0) {
      return typeOrder
    }

    // 訂正では競合する新旧期間を一つのoperation内で差し替える。
    // DBの各statementでも不変条件を保てるよう、無効化、既存期間更新、新規期間の順にする。
    // 退職時は配属・責務を先に閉じてから雇用を閉じ、採用時は雇用を先に開く。
    const phase = (mutation: LifecycleVersionMutation): number => {
      if (mutation.after.isVoid) {
        return 0
      }
      if (mutation.before !== null) {
        return 1
      }
      return 2
    }
    const phaseOrder = phase(left) - phase(right)
    if (phaseOrder !== 0) {
      return phaseOrder
    }

    return 0
  }
  // 同じ期間の次版を候補に出す前に前版を保存する。訂正による再開と再終了でも順序を逆転させない。
  const groups = new Map<string, LifecycleVersionMutation[]>()
  for (const mutation of mutations) {
    const key = `${mutation.periodType}:${mutation.after.periodId}`
    const versions = groups.get(key) ?? []
    versions.push(mutation)
    groups.set(key, versions)
  }
  for (const versions of groups.values()) {
    versions.sort((left, right) => left.after.revision - right.after.revision)
  }
  const ordered: LifecycleVersionMutation[] = []
  while (groups.size > 0) {
    const next = [...groups.entries()].toSorted((left, right) => {
      const a = left[1][0]
      const b = right[1][0]
      return a === undefined || b === undefined ? 0 : compare(a, b)
    })[0]
    if (next === undefined) {
      break
    }
    const mutation = next[1].shift()
    if (mutation !== undefined) {
      ordered.push(mutation)
    }
    if (next[1].length === 0) {
      groups.delete(next[0])
    }
  }
  return ordered
}

export const personnelPeriodStatements = Object.freeze({
  mutationStatements,
  organizationMutations,
  orderedMutations,
})
