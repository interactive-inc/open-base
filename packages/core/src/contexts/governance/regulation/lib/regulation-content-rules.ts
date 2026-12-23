/** 一つの版の中で成り立つ規則を確かめるときに見る、規程か協定の内容。 */
type RegulationContent = Readonly<{
  kind: string
  effective_from: string
  effective_until: string | null
  limits: ReadonlyArray<Readonly<{ key: string }>>
  documents: ReadonlyArray<Readonly<{ attachment_id: string }>>
  renewal: object | null
}>

/** 協定の種類か。上限の値と更新の担当者は協定だけが持つ。 */
const isAgreementKind = (kind: string) => kind === "overtime_agreement" || kind === "agreement"

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `RegulationEntity` が持つ。 */
function isWellFormed(value: RegulationContent) {
  const keys = value.limits.map((limit) => limit.key)
  const documents = value.documents.map((document) => document.attachment_id)
  const agreement = isAgreementKind(value.kind)

  return (
    (value.effective_until === null || value.effective_from <= value.effective_until) &&
    (value.kind !== "overtime_agreement" || value.effective_until !== null) &&
    (agreement || value.limits.length === 0) &&
    (value.renewal === null || (agreement && value.effective_until !== null)) &&
    new Set(keys).size === keys.length &&
    new Set(documents).size === documents.length
  )
}
export const regulationContentRules = Object.freeze({ isAgreementKind, isWellFormed })
