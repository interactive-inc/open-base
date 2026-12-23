/** 期間の前後がそろっているか。端が null なら確かめない。 */
function isOrderedRelationship(
  this: void,
  value: { starts_on: string | null; ends_on: string | null },
) {
  return !value.starts_on || !value.ends_on || value.starts_on <= value.ends_on
}

/** 同じ役割の期間が重ならないか。 */
function hasSeparateRelationships(
  this: void,
  items: ReadonlyArray<{ role: string; starts_on: string | null; ends_on: string | null }>,
) {
  return items.every((a, i) =>
    items
      .slice(i + 1)
      .every(
        (b) =>
          a.role !== b.role ||
          (a.ends_on !== null && b.starts_on !== null && a.ends_on < b.starts_on) ||
          (b.ends_on !== null && a.starts_on !== null && b.ends_on < a.starts_on),
      ),
  )
}

/** 区分を明示したときは、法人・団体なら組織を、個人なら人物を指す。 */
function isSubjectOfPartyType(
  this: void,
  value: {
    party_type?: "organization" | "individual" | undefined
    subject: { type: "organization" | "person" }
  },
) {
  return (
    value.party_type === undefined ||
    (value.party_type === "individual") === (value.subject.type === "person")
  )
}

export const customerRules = Object.freeze({
  isOrderedRelationship,
  hasSeparateRelationships,
  isSubjectOfPartyType,
})
