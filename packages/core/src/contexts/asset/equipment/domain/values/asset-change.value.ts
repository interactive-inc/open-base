import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  tag: string
  kind: "equipment" | "facility"
  name: string
  location: string | null
  action: "repair" | "register" | "return" | "amend" | "inspect" | "lend" | "restore" | "retire"
  holder_id: string | null
  due_on: string | null
  inspection?:
    | { on: string; result: "present" | "damaged" | "missing"; note: string | null }
    | undefined
  reason?: string | undefined
}>

/** 利用者が送る備品か施設の一つの版。登録、変更、点検、貸与、返却、修理、復帰、廃棄を `action` で区別する。 */
export class AssetChangeValue {
  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    tag: z.string().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),
    kind: z.enum(["equipment", "facility"]),
    name: z.string().trim().min(1).max(200),
    /** 置き場所。決まっていないか、分からなければ null。 */
    location: z.string().trim().min(1).max(200).nullable(),
    action: z.enum([
      "register",
      "amend",
      "inspect",
      "lend",
      "return",
      "repair",
      "restore",
      "retire",
    ]),
    holder_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    /** 返す日。貸し出していないか、返す日を決めずに貸し出すなら null。 */
    due_on: z.iso.date().nullable(),
    /** 点検で確かめた日と結果。`present` は現物があった、`damaged` は壊れていた、`missing` は無かった。 */
    inspection: z
      .strictObject({
        on: z.iso.date(),
        result: z.enum(["present", "damaged", "missing"]),
        note: z.string().trim().min(1).nullable(),
      })
      .optional(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })

  readonly id
  readonly expected_revision
  readonly tag
  readonly kind
  readonly name
  readonly location
  readonly action
  readonly holder_id
  readonly due_on
  readonly inspection?
  readonly reason?

  constructor(props: Props) {
    const change = AssetChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.tag = change.tag
    this.kind = change.kind
    this.name = change.name
    this.location = change.location
    this.action = change.action
    this.holder_id = change.holder_id
    this.due_on = change.due_on
    this.inspection = change.inspection
    this.reason = change.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 施設を予約できなくする版か。終わっていない予約が無いことを確かめる。 */
  get closesFacility() {
    return this.kind === "facility" && (this.action === "repair" || this.action === "retire")
  }

  /** 点検で確かめた日が、渡した日より後か。 */
  isInspectedAfter(day: string) {
    return this.inspection !== undefined && this.inspection.on > day
  }

  /** 名前と置き場所が同じか。変更のほかの版は、これらを変えられない。 */
  hasSameDescription(other: AssetChangeValue) {
    return this.name === other.name && this.location === other.location
  }

  /** 貸し出した相手と返す日が同じか。 */
  hasSameHolder(other: AssetChangeValue) {
    return this.holder_id === other.holder_id && this.due_on === other.due_on
  }

  /**
   * 点検だけが、確かめた日と結果を持つか。結果を残す前に保存した点検はこれを持たないので、読み直しにも使うコンストラクタ
   * では確かめない。
   */
  static isConsistent(this: void, change: Pick<Props, "action" | "inspection">) {
    return (change.action === "inspect") === (change.inspection !== undefined)
  }
}
