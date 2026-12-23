import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import { InvalidOrganizationResponsibilityTypeError } from "@open-base/core/company/workforce/domain/errors"

type Props = Readonly<{ type: string }>

/** 保存した責任の種類。画面の表示名や、人事の発令の書き方を種類として受け取らない。 */
export class WorkforceResponsibilityTypeValue {
  readonly type: OrgResponsibilityTypeValue["type"]

  constructor(props: Props) {
    if (!OrgResponsibilityTypeValue.isValid(props.type)) {
      throw new InvalidOrganizationResponsibilityTypeError()
    }

    this.type = props.type
    Object.freeze(this)
  }

  /** 人事の発令は組織の単位の責任者を `department_manager` と書く。ほかの責任はそのまま受け取る。 */
  static fromPersonnelAction(
    type: LifecycleSchedule["responsibilities"][number]["responsibilityType"],
  ) {
    return new WorkforceResponsibilityTypeValue({
      type: type === "department_manager" ? "MANAGER" : type,
    })
  }
}
