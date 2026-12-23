/** 期間が日付の順に隙間なく続き、最後の期間だけが終了日を省け、終わり方が最後の終了日と対応するか。 */
function isWellFormedDepartment(
  this: void,
  value: {
    id: string
    periods: ReadonlyArray<{
      starts_on: string
      ends_on: string | null
      parent_id: string | null
    }>
    ending: { type: "closed" } | { type: "merged"; into_id: string } | null
  },
) {
  const periods = value.periods
  const ending = value.ending
  const last = periods.at(-1)
  return (
    last !== undefined &&
    periods.every(
      (period, index) =>
        (period.ends_on === null
          ? index === periods.length - 1
          : period.starts_on < period.ends_on) &&
        (index === 0 || periods[index - 1]!.ends_on === period.starts_on) &&
        period.parent_id !== value.id,
    ) &&
    (ending === null) === (last.ends_on === null) &&
    (ending?.type !== "merged" || ending.into_id !== value.id)
  )
}

export const departmentRules = Object.freeze({ isWellFormedDepartment })
