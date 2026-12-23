/** 終了日が開始日より後で、終わり方が終了日と対応し、異動先が自分でないか。 */
function isWellFormedAffiliation(
  this: void,
  value: {
    id: string
    starts_on: string
    ends_on: string | null
    ending: { type: "left" } | { type: "transferred"; next_id: string } | { type: "unknown" } | null
  },
) {
  return (
    (value.ends_on === null || value.starts_on < value.ends_on) &&
    (value.ending === null) === (value.ends_on === null) &&
    (value.ending?.type !== "transferred" || value.ending.next_id !== value.id)
  )
}

export const affiliationRules = Object.freeze({ isWellFormedAffiliation })
