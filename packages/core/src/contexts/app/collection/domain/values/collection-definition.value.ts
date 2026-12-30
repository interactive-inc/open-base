import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const key = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,47}$/)
  .refine((value) => !Object.hasOwn(Object.prototype, value))

const label = z.string().trim().min(1).max(100)

const fieldSchema = z
  .strictObject({
    id: key,
    label,
    kind: z.enum(["text", "number", "boolean", "datetime", "choice", "date", "employee", "record"]),
    required: z.boolean(),
    choices: z.array(label).min(1).max(50).optional(),
    visibility: z.enum(["members", "owner", "managers"]),
    target: key.optional(),
    many: z.boolean().default(false),
    unique: z.enum(["none", "permanent", "active"]).default("none"),
  })
  .refine((field) => CollectionDefinitionValue.isConsistentField(field))

const schema = z
  .strictObject({
    id: key,
    label,
    fields: z.array(fieldSchema).min(1).max(48),
    access: z.enum(["managers", "members", "self"]),
    ownerField: key.optional(),
  })
  .refine((definition) => CollectionDefinitionValue.isConsistent(definition))

type Kind = "text" | "number" | "boolean" | "datetime" | "choice" | "date" | "employee" | "record"

type Uniqueness = "none" | "permanent" | "active"

type Field = z.output<typeof fieldSchema>

type Props = z.output<typeof schema>

/** 記録の入れ物一つの定義。どの項目を持ち、誰が読み書きできるかを決める。 */
export class CollectionDefinitionValue {
  readonly id

  readonly label

  readonly fields: readonly Readonly<Field>[]

  readonly access

  readonly ownerField

  private constructor(props: Props) {
    this.id = props.id
    this.label = props.label
    this.fields = Object.freeze(props.fields.map((field) => Object.freeze(field)))
    this.access = props.access
    this.ownerField = props.ownerField
    Object.freeze(this)
  }

  /** 定義の形と約束事を満たさなければ null を返す。 */
  static parse(input: unknown): CollectionDefinitionValue | null {
    const parsed = schema.safeParse(input)

    return parsed.success ? new CollectionDefinitionValue(parsed.data) : null
  }

  /** 入れ物や項目の識別子に使える文字列か。オブジェクトが元から持つ名前は、値と取り違えるため使わせない。 */
  static isKey(this: void, value: string): boolean {
    return key.safeParse(value).success
  }

  /** 選択肢、参照先、重複の禁止が、項目の種類と合っているか。 */
  static isConsistentField(
    this: void,
    field: Readonly<{
      kind: Kind
      required: boolean
      choices?: readonly string[] | undefined
      target?: string | undefined
      many: boolean
      unique: Uniqueness
    }>,
  ): boolean {
    const fitsChoices =
      field.kind === "choice"
        ? field.choices !== undefined && new Set(field.choices).size === field.choices.length
        : field.choices === undefined

    return (
      fitsChoices &&
      (field.kind === "record") === (field.target !== undefined) &&
      (!field.many ||
        ((field.kind === "employee" || field.kind === "record") && field.unique === "none")) &&
      (field.unique === "none" || field.required)
    )
  }

  /** 項目が重ならず自分を参照せず、本人の記録を扱う入れ物だけが持ち主の項目を持つか。 */
  static isConsistent(
    this: void,
    definition: Readonly<{
      id: string
      access: "managers" | "members" | "self"
      ownerField?: string | undefined
      fields: readonly Readonly<{
        id: string
        kind: Kind
        required: boolean
        visibility: "members" | "owner" | "managers"
        target?: string | undefined
        many: boolean
      }>[]
    }>,
  ): boolean {
    const owner = definition.fields.find((field) => field.id === definition.ownerField)

    const fitsOwner =
      definition.access === "self"
        ? owner?.kind === "employee" &&
          owner.required &&
          !owner.many &&
          owner.visibility !== "members"
        : !definition.ownerField

    return (
      hasUniqueKeys(definition.fields, (field) => field.id) &&
      definition.fields.every((field) => field.target !== definition.id) &&
      fitsOwner &&
      definition.fields.every(
        (field) => field.visibility !== "owner" || definition.access === "self",
      )
    )
  }

  findField(id: string): Readonly<Field> | undefined {
    return this.fields.find((field) => field.id === id)
  }
}
