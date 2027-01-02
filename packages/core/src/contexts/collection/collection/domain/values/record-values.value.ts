import { z } from "zod"
import { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"

const reference = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/)

const schema = z.record(
  z.string().refine((value) => CollectionDefinitionValue.isKey(value)),
  z.union([
    z.string().max(4000),
    z.null(),
    z.number(),
    z.boolean(),
    z.array(reference).min(1).max(32).readonly(),
  ]),
)

type Fields = z.output<typeof schema>

type Props = Readonly<{ fields: Fields }>

/** 記録の項目ごとの値。null は、値を消したことを表す。項目の種類との照合は、定義を知る記録が行う。 */
export class RecordValuesValue {
  readonly fields: Readonly<Fields>

  private constructor(props: Props) {
    this.fields = Object.freeze(props.fields)
    Object.freeze(this)
  }

  static parse(input: unknown): RecordValuesValue | null {
    const parsed = schema.safeParse(input)

    return parsed.success ? new RecordValuesValue({ fields: parsed.data }) : null
  }

  /** 保存した値を読み戻す。読めない値は保存の壊れとして止める。 */
  static restore(json: string): RecordValuesValue {
    return new RecordValuesValue({ fields: schema.parse(JSON.parse(json)) })
  }

  /** 何も入っていない値。項目を順に足す起点にする。 */
  static empty(): RecordValuesValue {
    return new RecordValuesValue({ fields: {} })
  }

  /** 記録の識別子に使える文字列か。 */
  static isReference(this: void, value: string): boolean {
    return reference.safeParse(value).success
  }

  get isEmpty(): boolean {
    return Object.keys(this.fields).length === 0
  }

  /** 値を消す指定を含むか。初めて入れる値では使えない。 */
  get hasCleared(): boolean {
    return Object.values(this.fields).includes(null)
  }

  has(key: string): boolean {
    return Object.hasOwn(this.fields, key)
  }

  /** 元の値に無い項目を消そうとしているか。 */
  clearsMissingIn(previous: RecordValuesValue): boolean {
    return Object.entries(this.fields).some((entry) => entry[1] === null && !previous.has(entry[0]))
  }

  /** 定義に無い項目を含むか。 */
  exceeds(definition: CollectionDefinitionValue): boolean {
    return Object.keys(this.fields).some((key) => definition.findField(key) === undefined)
  }

  /** 指定した項目だけを置き換え、残りは引き継ぐ。 */
  mergedWith(patch: RecordValuesValue | undefined): RecordValuesValue {
    return new RecordValuesValue({ fields: { ...this.fields, ...patch?.fields } })
  }

  withField(key: string, value: Fields[string]): RecordValuesValue {
    return new RecordValuesValue({ fields: { ...this.fields, [key]: value } })
  }
}
