import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  person_id: string
  organization_id: string
  department_id: string | null
  department_name?: string | null | undefined
  title: string | null
  starts_on: string | null
  ends_on: string | null
  ending: { type: "left" } | { type: "transferred"; next_id: string } | { type: "unknown" } | null
  status: "voided" | "active"
  reason?: string | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    person_id: id,
    organization_id: id,
    department_id: id.nullable(),
    department_name: z.string().trim().min(1).nullable().optional(),
    title: z.string().trim().min(1).max(200).nullable(),
    starts_on: date.nullable(),
    ends_on: date.nullable(),
    ending: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("left") }),
        z.strictObject({ type: z.literal("transferred"), next_id: id }),
        z.strictObject({ type: z.literal("unknown") }),
      ])
      .nullable(),
    status: z.enum(["active", "voided"]),
    reason,
  })
  .refine(
    (affiliation) => AffiliationChangeValue.isWellFormed(affiliation),
    "invalid affiliation period",
  )
  .refine(
    (affiliation) => AffiliationChangeValue.hasOneDepartment(affiliation),
    "department_name requires a null department_id",
  )

/**
 * 社外の人物が、社外の組織の、任意の部署に、任意の役職でいた期間。期間は開始日を含み終了日を含まない。開始日が分からな
 * ければ null にし、推測の日を入れない。部署を指す所属は、部署の期間と比べるので開始日が要る。部署を登録していなければ、
 * 名刺などの部署の名前（department_name）をそのまま残せる。名前を省いた版は前の版の名前を引き継ぎ、null で外す。兼任は
 * 別の所属として持つ。人物、組織、部署は最初の版から変えず、異動は次の所属を足して終了日と終わり方で記録する。終わり方は、
 * 退任や退職（left）、同じ人物の同じ組織の次の所属への異動（transferred）、確かめていない終了（unknown）。もう終わったことだけが
 * 分かり、日が分からなければ、終わり方だけを入れて終了日を null にする。続いている所属は、どちらも null にする。誤って記録
 * した所属は取消（voided）にし、版を足さない。自社が把握した情報で、社内の所属とは別に持つ。
 */
export class AffiliationChangeValue {
  readonly id
  readonly expected_revision
  readonly person_id
  readonly organization_id
  readonly department_id
  readonly department_name
  readonly title
  readonly starts_on
  readonly ends_on
  readonly ending
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.person_id = value.person_id
    this.organization_id = value.organization_id
    this.department_id = value.department_id
    this.department_name = value.department_name
    this.title = value.title
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.ending = value.ending
    this.status = value.status
    this.reason = value.reason

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: AffiliationChangeValue) {
    return sameJson(this, other)
  }

  /** 部署の名前を省いた版に、前の版の名前を引き継ぐ。部署を指す版は名前を持てないので引き継がない。 */
  carriedFrom(previous: AffiliationChangeValue) {
    return new AffiliationChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      person_id: this.person_id,
      organization_id: this.organization_id,
      department_id: this.department_id,
      department_name:
        this.department_name === undefined && this.department_id === null
          ? previous.department_name
          : this.department_name,
      title: this.title,
      starts_on: this.starts_on,
      ends_on: this.ends_on,
      ending: this.ending,
      status: this.status,
      reason: this.reason,
    })
  }

  /** 部署の名前は、登録した部署を指さないときだけ持つ。指すときの名前は、部署の記録が持つ。 */
  static hasOneDepartment(
    this: void,
    affiliation: { department_id: string | null; department_name?: string | null | undefined },
  ) {
    return affiliation.department_id === null || !affiliation.department_name
  }

  /**
   * 終了日が開始日より後で、部署を指すなら開始日があり、終了日があれば終わり方もあるか。終了日が分からない終わりは、退職と
   * 不明だけに許す。異動は、次の所属が始まる日と比べるので終了日が要り、自分を指さない。
   */
  static isWellFormed(
    this: void,
    affiliation: {
      id: string
      department_id: string | null
      starts_on: string | null
      ends_on: string | null
      ending: Props["ending"]
    },
  ) {
    return (
      (affiliation.starts_on === null ||
        affiliation.ends_on === null ||
        affiliation.starts_on < affiliation.ends_on) &&
      (affiliation.starts_on !== null || affiliation.department_id === null) &&
      (affiliation.ends_on === null || affiliation.ending !== null) &&
      (affiliation.ending?.type !== "transferred" ||
        (affiliation.ends_on !== null && affiliation.ending.next_id !== affiliation.id))
    )
  }
}
