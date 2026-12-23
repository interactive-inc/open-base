type Posting = Readonly<{
  stages: readonly string[]
  selectors: readonly string[]
  status: "open" | "closed"
  change: Readonly<{ type: "opened" | "revised" | "corrected" | "closed" | "reopened" }>
}>

const STATUS_BY_CHANGE: Readonly<Record<Posting["change"]["type"], readonly Posting["status"][]>> =
  {
    opened: ["open"],
    revised: ["open"],
    corrected: ["open", "closed"],
    closed: ["closed"],
    reopened: ["open"],
  }

/** 一つの版の中で成り立つ規則。段階と選考に関わる人は重ならず、状態は変更の種類に合う。 */
function isConsistentPosting(this: void, posting: Posting) {
  return (
    new Set(posting.stages).size === posting.stages.length &&
    new Set(posting.selectors).size === posting.selectors.length &&
    STATUS_BY_CHANGE[posting.change.type].includes(posting.status)
  )
}

export const postingRules = Object.freeze({ isConsistentPosting })
