import { type OrgAssignmentPeriod } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"

type Props = {
  assignment: OrgAssignmentPeriod
  startsOn: string
  endsOn: string | null
}

/** 所属を維持したまま、指定した雇用の空白に限って上長の指定を外す。 */
export function splitAssignmentManagerPeriod(props: Props): ReadonlyArray<OrgAssignmentPeriod> {
  const startsOn =
    props.assignment.startsOn > props.startsOn ? props.assignment.startsOn : props.startsOn
  const endsOn =
    props.endsOn === null ||
    (props.assignment.endsOn !== null && props.assignment.endsOn < props.endsOn)
      ? props.assignment.endsOn
      : props.endsOn

  if (endsOn !== null && startsOn >= endsOn) {
    return []
  }

  const periods: OrgAssignmentPeriod[] = []
  if (props.assignment.startsOn < startsOn) {
    periods.push({ ...props.assignment, endsOn: startsOn })
  }
  periods.push({ ...props.assignment, startsOn, endsOn, managerEmployeeId: null })
  if (endsOn !== null && (props.assignment.endsOn === null || endsOn < props.assignment.endsOn)) {
    periods.push({ ...props.assignment, startsOn: endsOn })
  }
  return periods
}
