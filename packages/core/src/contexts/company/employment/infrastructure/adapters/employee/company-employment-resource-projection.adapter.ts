import type { Context } from "@open-base/core/lib/database/execution-context"
import { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { employments } from "@open-base/core/database/schema/company/employment/employment"
import { employmentPeriodVersions } from "@open-base/core/database/schema/company/employment/employment-periods"
import { sql } from "drizzle-orm"
import { workforceChanges } from "@open-base/core/database/statements/company/workforce/workforce-changes"
import { lifecycleChanges } from "@open-base/core/database/statements/company/personnel/lifecycle-changes"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import {
  CompanyEmploymentResourceHistoryAdapter,
  type CompanyEmploymentResourceHistoryEntry,
} from "@open-base/core/company/employment/infrastructure/adapters/employee/company-employment-resource-history.adapter"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { z } from "zod"
import { companyId } from "@open-base/core/company/kernel/lib/company-id"

const date = z.string().refine(CalendarDateValue.isValid)
const periodRow = z.object({
  period_id: z.string(),
  revision: z.number().int().positive(),
  employee_id: z.string(),
  starts_on: date,
  ends_on: date.nullable(),
  is_void: z.number().int().min(0).max(1),
})
const statusRow = periodRow.extend({ status: z.enum(["active", "leave"]) })
const bindingRow = z.object({
  organization_id: z.string(),
  resource_revision: z.number().int(),
  lifecycle_revision: z.number().int(),
  last_action_id: z.string().nullable(),
})
type StatusRow = z.infer<typeof statusRow>

type Props = Readonly<{
  resource: ResourceRevisionValue
  stagedHistory: ReadonlyArray<ResourceRevisionValue>
  change: CompanyChangeValue
  fingerprint: string
  revisionOffset: number
  /**
   * 人事発令が原因の変更で、発令の行と改訂番号を呼び出し側が書く場合に渡す。
   * 渡された場合は発令を合成せず、この発令を期間の記録元にする。在籍状態の列は、
   * 発令の基準日を含む期間があるときだけ更新する。
   */
  recordedBy?: Readonly<{ actionId: string; businessDate: string }>
}>

/** 雇用resourceの変更を、所有者とEmployee revisionを固定して期間履歴へ反映する。 */
export class CompanyEmploymentResourceProjectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(props: Props): Promise<ReadonlyArray<D1PreparedStatement> | Error> {
    const resource = props.resource
    const firstStaged = props.stagedHistory[0]
    if (firstStaged === undefined || props.stagedHistory.at(-1) !== resource)
      return new CompanyResourceValidationError("invalid_resource")
    const history = await new CompanyEmploymentResourceHistoryAdapter(this.c).read(resource)
    if (history instanceof Error) return history
    // 今回の版が訂正する版は、保存済みの履歴と同じく訂正元として渡す。渡さないと、発効日を直した訂正の
    // 訂正元が有効な履歴に残り、正本の時点参照と違う期間を投影する。
    const stagedCorrections = new Map(
      props.change.corrections
        .filter((correction) => correction.type === resource.type && correction.id === resource.id)
        .map((correction) => [correction.revision, correction.correctsRevision]),
    )
    const timeline = CompanyEmploymentResourceTimelineValue.create([
      ...history,
      ...props.stagedHistory.map(
        (staged): CompanyEmploymentResourceHistoryEntry => ({
          organizationId: staged.organizationId,
          type: staged.type,
          id: staged.id,
          revision: staged.revision,
          state: staged.state,
          effectiveFrom: staged.effectiveFrom,
          effectiveTo: staged.effectiveTo,
          attributes: staged.attributes,
          correctsRevision: stagedCorrections.get(staged.revision) ?? null,
        }),
      ),
    ])
    if (timeline instanceof Error) return timeline
    const snapshot = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT organization_id, resource_revision, lifecycle_revision, last_action_id
        FROM company_workforce_resource_bindings WHERE resource_type = 'employment' AND resource_id = ${resource.id}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ${timeline.employeeId}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT period_id, revision, employee_id, starts_on, ends_on, is_void
        FROM ${employmentPeriodVersions} WHERE period_id = ${resource.id} ORDER BY revision DESC LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT period_id, revision, employee_id, status, starts_on, ends_on, is_void
        FROM company_employee_status_period_versions AS period WHERE employment_period_id = ${resource.id}
          AND NOT EXISTS (SELECT 1 FROM company_employee_status_period_versions AS newer
            WHERE newer.period_id = period.period_id AND newer.revision > period.revision)`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT organization_id, resource_revision, lifecycle_revision, last_action_id
        FROM company_workforce_resource_bindings WHERE resource_type = 'employee' AND resource_id = ${timeline.employeeId}`,
      ),
    ])
    if (snapshot.length !== 5 || snapshot.some((part) => !part.success))
      return new Error("failed to read workforce projection snapshot")
    const binding = bindingRow.nullable().safeParse(snapshot[0]?.results[0] ?? null)
    const revision = z
      .object({ revision: z.number().int().nonnegative() })
      .nullable()
      .safeParse(snapshot[1]?.results[0] ?? null)
    const previous = periodRow.nullable().safeParse(snapshot[2]?.results[0] ?? null)
    const statuses = z.array(statusRow).safeParse(snapshot[3]?.results)
    const employeeBinding = bindingRow.nullable().safeParse(snapshot[4]?.results[0] ?? null)
    if (
      !binding.success ||
      !revision.success ||
      !previous.success ||
      !statuses.success ||
      !employeeBinding.success
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }
    const baseRevision = revision.data?.revision ?? 0
    const declaredEmployee = props.change.resources.some(
      (candidate) =>
        candidate.type === "employee" &&
        candidate.id === timeline.employeeId &&
        candidate.organizationId === resource.organizationId &&
        candidate.revision === 1,
    )
    if (
      (employeeBinding.data === null && !declaredEmployee) ||
      (employeeBinding.data !== null &&
        (employeeBinding.data.organization_id !== resource.organizationId ||
          employeeBinding.data.lifecycle_revision !== baseRevision))
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }
    if (
      (binding.data === null && (firstStaged.revision !== 1 || previous.data !== null)) ||
      (binding.data !== null &&
        (binding.data.organization_id !== resource.organizationId ||
          binding.data.resource_revision !== firstStaged.revision - 1 ||
          binding.data.lifecycle_revision !== baseRevision ||
          previous.data === null))
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }
    if (
      statuses.data.some((status) => status.employee_id !== timeline.employeeId) ||
      (previous.data !== null && previous.data.employee_id !== timeline.employeeId)
    )
      return new CompanyResourceValidationError("invalid_resource")
    const startsOn = timeline.startsOn ?? previous.data?.starts_on
    if (startsOn === undefined || startsOn === null)
      return new CompanyResourceValidationError("invalid_period")
    if (previous.data !== null && startsOn !== previous.data.starts_on) {
      const previousStart = history
        .toReversed()
        .find(
          (entry) => entry.state === "active" && entry.effectiveFrom === previous.data?.starts_on,
        )
      if (
        previousStart === undefined ||
        !props.change.corrections.some(
          (correction) =>
            correction.type === "employment" &&
            correction.id === resource.id &&
            correction.correctsRevision === previousStart.revision &&
            props.stagedHistory.some((entry) => entry.revision === correction.revision),
        )
      ) {
        return new CompanyResourceValidationError("unlinked_start_correction")
      }
    }
    const isVoid = timeline.periods.length === 0
    const endsOn = isVoid ? (previous.data?.ends_on ?? null) : timeline.endsOn
    // 人事発令は雇用が複数でも改訂番号を1回だけ進めるので、雇用ごとのずれを足さない。
    const expectedRevision =
      baseRevision + (props.recordedBy === undefined ? props.revisionOffset : 0)
    const actionId = props.recordedBy?.actionId ?? this.c.var.uuid()
    const recordedAt = Math.floor(props.change.recordedAt / 1000)
    const summary = CanonicalSystemJsonValue.create({
      kind: "employment_revised",
      eventOn: resource.effectiveFrom,
      employeeId: timeline.employeeId,
      status:
        resource.state === "void" || resource.readText("status") === "TERMINATED"
          ? "retired"
          : resource.readText("status") === "ON_LEAVE"
            ? "leave"
            : "active",
      resourceId: resource.id,
      resourceRevision: resource.revision,
      resource: resource.attributes,
      reason: props.change.reason,
    })
    if (summary instanceof Error) return summary
    const actionKind = "employment_revised"
    const statements: D1PreparedStatement[] = []
    if (props.recordedBy === undefined) {
      if (revision.data === null && props.revisionOffset === 0) {
        statements.push(
          toD1Statement(
            this.c.env.DB,
            lifecycleChanges.initializeBootstrapRevision({
              employeeId: timeline.employeeId,
              updatedAt: recordedAt,
            }),
          ),
        )
      }
      statements.push(
        toD1Statement(
          this.c.env.DB,
          lifecycleChanges.advanceEmploymentRevision({
            updatedAt: recordedAt,
            employeeId: timeline.employeeId,
            expectedRevision,
          }),
        ),
      )
      statements.push(abortWhenPreviousStatementChangedNoRows(this.c.env.DB))
      statements.push(
        toD1Statement(
          this.c.env.DB,
          lifecycleChanges.recordEmploymentAction({
            actionId,
            employeeId: timeline.employeeId,
            kind: actionKind,
            eventOn: resource.effectiveFrom,
            recordedAt,
            recordedByAccountId: props.change.actorAccountId,
            correctsActionId: null,
            operationId: `resource:${props.fingerprint}:${props.change.resources.indexOf(resource)}`,
            payloadFingerprint: props.fingerprint,
            summaryJson: summary.toString(),
          }),
        ),
      )
    }
    const businessDate = props.recordedBy?.businessDate
    const statusPeriod =
      businessDate === undefined
        ? timeline.periods.at(-1)
        : timeline.periods.find((period) => new HalfOpenPeriod(period).containsDate(businessDate))
    // 基準日を含む期間が無い発令は、新しい雇用を在籍で作り、既存の雇用の状態は変えない。
    const status =
      isVoid || endsOn !== null
        ? "TERMINATED"
        : statusPeriod === undefined
          ? binding.data === null
            ? // 新しい雇用は、基準日より後に始まる場合も最初の期間の状態で作る。
              timeline.periods.at(-1)?.status === "leave"
              ? "ON_LEAVE"
              : "ACTIVE"
            : businessDate === undefined
              ? "ACTIVE"
              : null
          : statusPeriod.status === "leave"
            ? "ON_LEAVE"
            : "ACTIVE"
    if (binding.data === null) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${employments}
        (id, employee_id, contract_name, employment_type, hire_date, status, termination_date, created_at, updated_at)
        SELECT ${resource.id}, ${timeline.employeeId}, coalesce(${resource.readNullableText("officialName") ?? null}, employee.official_name), ${timeline.employmentType}, ${startsOn}, ${status},
          CASE WHEN ${endsOn} IS NULL THEN NULL ELSE date(${endsOn}, '-1 day') END, ${props.change.recordedAt}, ${props.change.recordedAt}
        FROM company_employees AS employee WHERE employee.id = ${timeline.employeeId}`,
        ),
      )
    } else {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE ${employments} SET
        contract_name = coalesce(${resource.readNullableText("officialName") ?? null}, contract_name), employment_type = ${timeline.employmentType},
        hire_date = CASE WHEN ${
          // 人事発令は既存の雇用の開始日を変えない。開始日の訂正は公開履歴の訂正として扱う。
          props.recordedBy === undefined ? 0 : 1
        } = 1 THEN hire_date ELSE ${startsOn} END,
        status = coalesce(${status}, status),
        termination_date = CASE WHEN ${isVoid ? 1 : 0} = 1 THEN termination_date WHEN ${endsOn} IS NULL THEN NULL ELSE date(${endsOn}, '-1 day') END,
        updated_at = max(updated_at, ${props.change.recordedAt}) WHERE id = ${resource.id} AND employee_id = ${timeline.employeeId}`,
        ),
      )
    }
    statements.push(abortWhenPreviousStatementChangedNoRows(this.c.env.DB))
    // 人事発令は変わった期間だけを版として残す。値が同じ版を原記録へ重ねない。
    const employmentPeriodUnchanged =
      props.recordedBy !== undefined &&
      previous.data !== null &&
      previous.data.starts_on === startsOn &&
      previous.data.ends_on === endsOn &&
      previous.data.is_void === (isVoid ? 1 : 0)
    if (!employmentPeriodUnchanged) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${employmentPeriodVersions}
        (period_id, revision, employee_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (${resource.id}, ${(previous.data?.revision ?? 0) + 1}, ${timeline.employeeId}, ${startsOn}, ${endsOn}, ${isVoid ? 1 : 0}, ${actionId}, ${recordedAt})`,
        ),
      )
    }
    const statusStatements = await this.statusStatements({
      timeline,
      previous: statuses.data,
      actionId,
      recordedAt,
      skipUnchanged: props.recordedBy !== undefined,
    })
    if (statusStatements instanceof Error) return statusStatements
    statements.push(...statusStatements)
    // 人事発令は公開履歴を書いた後に同じbindingを自分で進める。版を参照するので先には書けない。
    if (props.recordedBy === undefined) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          workforceChanges.bindEmployment({
            resourceId: resource.id,
            organizationId: resource.organizationId,
            employeeId: timeline.employeeId,
            resourceRevision: resource.revision,
            lifecycleRevision: expectedRevision + 1,
            lastActionId: actionId,
          }),
        ),
      )
    }
    return statements
  }

  private async statusStatements(
    props: Readonly<{
      timeline: CompanyEmploymentResourceTimelineValue
      previous: ReadonlyArray<StatusRow>
      actionId: string
      recordedAt: number
      skipUnchanged: boolean
    }>,
  ): Promise<ReadonlyArray<D1PreparedStatement> | Error> {
    const periods = new Map<string, CompanyEmploymentResourceTimelineValue["periods"][number]>()
    for (const period of props.timeline.periods) {
      const key = CanonicalSystemJsonValue.create([
        props.timeline.organizationId,
        props.timeline.employmentId,
        period.startsOn,
      ])
      if (key instanceof Error) return key
      const digest = await ProposalDigestValue.create(key)
      if (digest instanceof Error) return digest
      periods.set(companyId.generateCompanyId("resource-status", digest.toString()), period)
    }
    const previousById = new Map(props.previous.map((period) => [period.period_id, period]))
    const statements: D1PreparedStatement[] = []
    for (const periodId of new Set([...previousById.keys(), ...periods.keys()])) {
      const previous = previousById.get(periodId)
      const current = periods.get(periodId)
      if (current === undefined && (previous === undefined || previous.is_void === 1)) continue
      const startsOn = current?.startsOn ?? previous?.starts_on
      const status = current?.status ?? previous?.status
      if (startsOn === undefined || status === undefined)
        return new CompanyResourceValidationError("invalid_resource")
      const endsOn = current === undefined ? (previous?.ends_on ?? null) : current.endsOn
      if (
        props.skipUnchanged &&
        previous !== undefined &&
        current !== undefined &&
        previous.is_void === 0 &&
        previous.status === status &&
        previous.starts_on === startsOn &&
        previous.ends_on === endsOn
      )
        continue
      statements.push(
        toD1Statement(
          this.c.env.DB,
          lifecycleChanges.appendEmployeeStatus({
            periodId,
            revision: (previous?.revision ?? 0) + 1,
            employmentPeriodId: props.timeline.employmentId,
            employeeId: props.timeline.employeeId,
            status,
            startsOn,
            endsOn,
            isVoid: current === undefined ? 1 : 0,
            recordedByActionId: props.actionId,
            recordedAt: props.recordedAt,
          }),
        ),
      )
    }
    return statements
  }
}
