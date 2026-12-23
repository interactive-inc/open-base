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
  /** 永続化した ID は UUID（小文字、version 1〜8、RFC 9562 の variant）に限る。 */
  private static readonly PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

  /** UUIDへ移す前のIDも含む形。会社の資源の識別子がこの形を許す。 */
  private static readonly OPAQUE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/

  readonly id: Props<TKind>["id"]

  private constructor(props: Props<TKind>) {
    this.id = props.id
    Object.freeze(this)
  }

  /** UUIDのIDを復元する。形が違えば例外にする。 */
  static restore<TKind extends keyof WorkforceIds>(
    kind: TKind,
    value: string,
  ): WorkforceIds[TKind] {
    if (!WorkforceIdValue.PATTERN.test(value)) {
      throw new InvalidWorkforceIdError(kind)
    }

    return new WorkforceIdValue<TKind>({ id: value as WorkforceIds[TKind] }).id
  }

  /** UUIDへ移す前の値も受け取り、中身を解釈しないIDとして復元する。形が違えば例外にする。 */
  static restoreOpaque<TKind extends keyof WorkforceIds>(
    kind: TKind,
    value: string,
  ): WorkforceIds[TKind] {
    if (!WorkforceIdValue.OPAQUE_PATTERN.test(value)) {
      throw new InvalidWorkforceIdError(kind)
    }

    return new WorkforceIdValue<TKind>({ id: value as WorkforceIds[TKind] }).id
  }
}
