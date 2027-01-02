import { groupBy } from "@open-base/core/lib/utils"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { CompanyEmploymentResourceHistory } from "@open-base/core/company/employment/interface/queries/company-employment-resource-history"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"

/**
 * 会社の変更に含む雇用ごとに、人事発令の履歴へ一件を残し、従業員の版を進める。
 *
 * 発令の行は従業員の行を参照するので、呼び出し側は台帳の文の後に置く。
 */
export class CompanyEmploymentResourceProjection {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    change: CompanyChangeValue,
    fingerprint: string,
  ): Promise<ReadonlyArray<D1PreparedStatement> | Error> {
    // 従業員の行と発令の履歴は一つの会社だけを持ち、会社を分ける列を持たない。
    if (
      change.resources.some(
        (resource) =>
          (resource.type === "employee" || resource.type === "employment") &&
          resource.organizationId !== CompanyOrganizationIdValue.DEFAULT,
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const employments = groupBy(
      change.resources.filter((resource) => resource.type === "employment"),
      (resource) => resource.id,
    )

    if (employments.size === 0) {
      return []
    }

    const history = await new CompanyEmploymentResourceHistory(this.c).read({
      organizationId: change.organizationId,
      ids: [...employments.keys()],
    })

    if (history instanceof Error) {
      return history
    }

    const histories = groupBy(history, (entry) => entry.id)

    const statements: D1PreparedStatement[] = []

    for (const entry of employments) {
      const prepared = this.prepareEmployment(
        entry[1],
        histories.get(entry[0]) ?? [],
        change,
        fingerprint,
      )

      if (prepared instanceof Error) {
        return prepared
      }

      statements.push(...prepared)
    }

    return statements
  }

  /** 一つの雇用の版を並べ、連続した雇用と読めることを確かめてから記録する。 */
  private prepareEmployment(
    staged: ReadonlyArray<ResourceRevisionValue>,
    history: ReadonlyArray<CompanyResourceDraft & Readonly<{ correctsRevision: number | null }>>,
    change: CompanyChangeValue,
    fingerprint: string,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    const resource = staged.at(-1)

    if (resource === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    // 今回の版が訂正する版も、保存済みの履歴と同じく訂正元として渡す。渡さないと、発効日を直した訂正の
    // 訂正元が有効な履歴に残り、時点の読み取りと違う期間になる。
    const corrections = new Map(
      change.corrections
        .filter((correction) => correction.type === "employment" && correction.id === resource.id)
        .map((correction) => [correction.revision, correction.correctsRevision]),
    )

    const timeline = CompanyEmploymentResourceTimelineValue.create([
      ...history,
      ...staged.map((entry) => ({
        organizationId: entry.organizationId,
        type: entry.type,
        id: entry.id,
        revision: entry.revision,
        state: entry.state,
        effectiveFrom: entry.effectiveFrom,
        effectiveTo: entry.effectiveTo,
        attributes: entry.attributes,
        correctsRevision: corrections.get(entry.revision) ?? null,
      })),
    ])

    if (timeline instanceof Error) {
      return timeline
    }

    // 保存済みの版だけで期間を読めないときは、守る開始日が無い。
    const previous = CompanyEmploymentResourceTimelineValue.create(history)

    if (
      !(previous instanceof Error) &&
      previous.startsOn !== null &&
      timeline.startsOn !== null &&
      previous.startsOn !== timeline.startsOn &&
      !history.some(
        (entry) =>
          entry.state === "active" &&
          entry.effectiveFrom === previous.startsOn &&
          [...corrections.values()].includes(entry.revision),
      )
    ) {
      return new CompanyResourceValidationError("unlinked_start_correction")
    }

    return this.record(resource, timeline.employeeId, change, fingerprint)
  }

  private record(
    resource: ResourceRevisionValue,
    employeeId: string,
    change: CompanyChangeValue,
    fingerprint: string,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    const summary = CanonicalSystemJsonValue.create({
      kind: "employment_revised",
      eventOn: resource.effectiveFrom,
      employeeId,
      status:
        resource.state === "void" || resource.readText("status") === "TERMINATED"
          ? "retired"
          : resource.readText("status") === "ON_LEAVE"
            ? "leave"
            : "active",
      resourceId: resource.id,
      resourceRevision: resource.revision,
      resource: resource.attributes,
      reason: change.reason,
    })

    if (summary instanceof Error) {
      return summary
    }

    const recordedAt = Math.floor(change.recordedAt / 1000)

    return [
      toD1Statement(
        this.c.env.DB,
        lifecycleChanges.advanceFromCompanyChange({ employeeId, updatedAt: recordedAt }),
      ),
      toD1Statement(
        this.c.env.DB,
        lifecycleChanges.recordAction({
          actionId: this.c.var.uuid(),
          employeeId,
          kind: "employment_revised",
          eventOn: resource.effectiveFrom,
          recordedAt,
          recordedByAccountId: change.actorAccountId,
          requestedByEmployeeId: null,
          sourceType: "system",
          sourceApplicationId: null,
          correctsActionId: null,
          operationId: `resource:${fingerprint}:${change.resources.indexOf(resource)}`,
          payloadFingerprint: fingerprint,
          input: null,
          summaryJson: summary.toString(),
        }),
      ),
    ]
  }
}
