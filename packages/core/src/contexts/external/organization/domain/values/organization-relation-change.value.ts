import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  from_organization_id: string
  to_organization_id: string
  kind: "member_of" | "parent_of" | "branch_of"
  starts_on: string | null
  ends_on: string | null
  note: string | null
}>

const id = z.uuid().lowercase()

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    from_organization_id: id,
    to_organization_id: id,
    kind: z.enum(["member_of", "parent_of", "branch_of"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
    note: z.string().trim().min(1).nullable(),
  })
  .refine(
    (relation) => OrganizationRelationChangeValue.isWellFormed(relation),
    "invalid organization relation",
  )

/**
 * 組織どうしの関係に足す一つの版。`from` の組織が、`to` の団体の会員（`member_of`）、別の法人である `to` の親会社
 * （`parent_of`）、同じ法人である `to` の支店（`branch_of`）のどれかであることを表す。期間は始まりの日を含み終わりの日を含まない。始まりの日が分からなければ null にし、推測の
 * 日を入れない。続いている関係の終わりの日も null にする。
 */
export class OrganizationRelationChangeValue {
  readonly id
  readonly expected_revision
  readonly from_organization_id
  readonly to_organization_id
  readonly kind
  readonly starts_on
  readonly ends_on
  readonly note

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.from_organization_id = value.from_organization_id
    this.to_organization_id = value.to_organization_id
    this.kind = value.kind
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.note = value.note
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: OrganizationRelationChangeValue) {
    return sameJson(this, other)
  }

  /** 別々の二つの組織を結び、終わりの日が始まりの日より後か。 */
  static isWellFormed(
    this: void,
    relation: Pick<Props, "from_organization_id" | "to_organization_id" | "starts_on" | "ends_on">,
  ) {
    return (
      relation.from_organization_id !== relation.to_organization_id &&
      (relation.starts_on === null ||
        relation.ends_on === null ||
        relation.starts_on < relation.ends_on)
    )
  }
}
