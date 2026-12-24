import { InvalidWorkforceIdError } from "@open-base/core/company/kernel/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { PersonnelActionId } from "@open-base/core/company/kernel/domain/values/personnel-action-id.value"
import type { SystemAccountId } from "@open-base/core/company/kernel/domain/values/system-account-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"

type WorkforceIds = Readonly<{
  employee: EmployeeId
  employment: EmploymentId
  organization_unit: OrganizationUnitId
  period: WorkforcePeriodId
  personnel_action: PersonnelActionId
  system_account: SystemAccountId
}>

type Props<TKind extends keyof WorkforceIds> = Readonly<{ id: WorkforceIds[TKind] }>

/** Companyが扱うID。保存先や外から来た文字列は、ここで形を確かめてから種類ごとのIDにする。 */
export class WorkforceIdValue<TKind extends keyof WorkforceIds> {
  /** 中身は解釈しない。台帳を別の基盤から移した記録のIDも受けるので、UUIDには限らない。 */
  private static readonly PATTERN = /^\S{1,128}$/

  readonly id: Props<TKind>["id"]

  private constructor(props: Props<TKind>) {
    this.id = props.id
    Object.freeze(this)
  }

  /** 空白を含まない128文字以内のIDとして復元する。形が違えば例外にする。 */
  static restore<TKind extends keyof WorkforceIds>(
    kind: TKind,
    value: string,
  ): WorkforceIds[TKind] {
    if (!WorkforceIdValue.PATTERN.test(value)) {
      throw new InvalidWorkforceIdError(kind)
    }

    return new WorkforceIdValue<TKind>({ id: value as WorkforceIds[TKind] }).id
  }
}
