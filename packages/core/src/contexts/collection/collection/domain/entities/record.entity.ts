import { z } from "zod"
import type { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"
import { RecordValuesValue } from "@open-base/core/collection/collection/domain/values/record-values.value"

const reference = z.string().refine((value) => RecordValuesValue.isReference(value))

/** 項目の種類ごとに入れられる一つの値。 */
const scalar = {
  text: z.string().trim().min(1),
  number: z.number(),
  boolean: z.boolean(),
  date: z.iso.date(),
  datetime: z.iso.datetime(),
  choice: z.string(),
  employee: reference,
  record: reference,
}

type Props = Readonly<{
  collectionId: string
  recordId: string
  revision: number
  state: "active" | "closed" | "void"
  values: RecordValuesValue
  owner: string | null
}>

type Entry = Readonly<{
  definition: CollectionDefinitionValue
  values: RecordValuesValue
  employeeId: string | null
  manager: boolean
}>

/** アプリの入れ物に入った一件の記録。値は定義に合わせて確かめ、変えるたびに版を進める。 */
export class RecordEntity {
  readonly collectionId

  readonly recordId

  readonly revision

  readonly state

  readonly values

  readonly owner

  constructor(props: Props) {
    this.collectionId = props.collectionId
    this.recordId = props.recordId
    this.revision = props.revision
    this.state = props.state
    this.values = props.values
    this.owner = props.owner
    Object.freeze(this)
  }

  /** 定義に合う値で最初の版を作る。合わなければ null を返す。 */
  static create(props: Entry & Readonly<{ recordId: string }>): RecordEntity | null {
    const settled = RecordEntity.settle(props)

    if (!settled) {
      return null
    }

    return new RecordEntity({
      collectionId: props.definition.id,
      recordId: props.recordId,
      revision: 1,
      state: "active",
      values: settled.values,
      owner: settled.owner,
    })
  }

  /** 指定した項目だけを直す。元に無い項目は消せない。 */
  correct(props: Entry): RecordEntity | null {
    if (props.values.isEmpty || props.values.clearsMissingIn(this.values)) {
      return null
    }

    const settled = RecordEntity.settle({
      definition: props.definition,
      values: this.values.mergedWith(props.values),
      employeeId: props.employeeId,
      manager: props.manager,
    })

    return settled && this.revise(settled.values, settled.owner, "active")
  }

  /** 値を残したまま、記録を終えるか取り消す。 */
  end(state: "closed" | "void"): RecordEntity {
    return this.revise(this.values, this.owner, state)
  }

  /** 新しい定義へ移す。種類や参照先が変わった項目は、置き換える値が無ければ移せない。 */
  convert(
    props: Readonly<{
      previous: CollectionDefinitionValue | undefined
      next: CollectionDefinitionValue | undefined
      defaults: RecordValuesValue | undefined
      override: RecordValuesValue | undefined
    }>,
  ): RecordEntity | null {
    if (!props.next || !props.previous || !Number.isSafeInteger(this.revision + 1)) {
      return null
    }

    if (props.override?.clearsMissingIn(this.values)) {
      return null
    }

    let values = RecordValuesValue.empty().mergedWith(props.defaults)

    for (const field of props.next.fields) {
      const value = this.values.fields[field.id]

      if (value === undefined) {
        continue
      }

      const prior = props.previous.findField(field.id)

      if (
        (prior?.target !== field.target ||
          prior?.kind !== field.kind ||
          prior.many !== field.many) &&
        props.override?.fields[field.id] === undefined
      ) {
        return null
      }

      values = values.withField(field.id, value)
    }

    const settled = RecordEntity.settle({
      definition: props.next,
      manager: true,
      employeeId: null,
      values: values.mergedWith(props.override),
    })

    return settled && this.revise(settled.values, settled.owner, this.state)
  }

  /** この記録が指す従業員。参照してよい人かを確かめるために使う。 */
  employeeIdsIn(definition: CollectionDefinitionValue): readonly string[] {
    const ids = new Set<string>()

    for (const field of definition.fields) {
      if (field.kind !== "employee") {
        continue
      }

      const value = this.values.fields[field.id]

      if (typeof value === "string") {
        ids.add(value)
      } else if (Array.isArray(value)) {
        for (const id of value) {
          ids.add(id)
        }
      }
    }

    return [...ids]
  }

  /**
   * 検索と重複の検査に使う行へ分ける。values は項目、値、数の値、重複を禁じる値の順、
   * employees と links は項目、並び順、参照先の順に並べる。
   */
  indexIn(definition: CollectionDefinitionValue) {
    const values = []

    const employees = []

    const links = []

    for (const field of definition.fields) {
      const value = this.values.fields[field.id]

      if (value === undefined) {
        continue
      }

      if (value === null) {
        values.push([field.id, "null", null, null])

        continue
      }

      const claim =
        field.unique === "permanent" || (field.unique === "active" && this.state === "active")
          ? JSON.stringify(value)
          : null

      values.push([
        field.id,
        JSON.stringify(value),
        typeof value === "number" ? value : null,
        claim,
      ])

      const list = Array.isArray(value) ? value : [value]

      for (const entry of list.entries()) {
        if (field.kind === "employee") {
          employees.push([field.id, entry[0], entry[1]])
        }

        if (field.kind === "record") {
          links.push([field.id, entry[0], field.target, entry[1]])
        }
      }
    }

    return { values, employees, links }
  }

  private revise(
    values: RecordValuesValue,
    owner: string | null,
    state: Props["state"],
  ): RecordEntity {
    return new RecordEntity({
      collectionId: this.collectionId,
      recordId: this.recordId,
      revision: this.revision + 1,
      state,
      values,
      owner,
    })
  }

  /** 値を定義と照らし、持ち主を決める。本人の操作では、持ち主を本人に固定して偽装を防ぐ。 */
  private static settle(
    props: Entry,
  ): Readonly<{ values: RecordValuesValue; owner: string | null }> | null {
    const values = RecordEntity.withOwner(props)

    if (!values || values.exceeds(props.definition)) {
      return null
    }

    for (const field of props.definition.fields) {
      const value = values.fields[field.id]

      if (value === undefined && !field.required) {
        continue
      }

      if (!props.manager && field.visibility === "managers") {
        return null
      }

      if (!field.required && (value === null || (field.kind === "text" && value === ""))) {
        continue
      }

      if (
        field.kind === "choice" &&
        (typeof value !== "string" || !field.choices?.includes(value))
      ) {
        return null
      }

      if (!props.manager && field.kind === "employee" && field.id !== props.definition.ownerField) {
        return null
      }

      if (field.many) {
        if (!Array.isArray(value) || new Set(value).size !== value.length) {
          return null
        }
      } else if (!scalar[field.kind].safeParse(value).success) {
        return null
      }
    }

    const owner = props.definition.ownerField ? values.fields[props.definition.ownerField] : null

    if (owner !== null && typeof owner !== "string") {
      return null
    }

    return { values, owner }
  }

  private static withOwner(props: Entry): RecordValuesValue | null {
    if (props.manager) {
      return props.employeeId &&
        props.definition.ownerField &&
        !props.values.has(props.definition.ownerField)
        ? props.values.withField(props.definition.ownerField, props.employeeId)
        : props.values
    }

    if (
      !props.employeeId ||
      props.definition.access !== "self" ||
      !props.definition.ownerField ||
      props.values.has(props.definition.ownerField)
    ) {
      return null
    }

    return props.values.withField(props.definition.ownerField, props.employeeId)
  }
}
