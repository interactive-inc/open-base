import { z } from "zod"
import type { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"
import { RecordValuesValue } from "@open-base/core/collection/collection/domain/values/record-values.value"
import type { RecordEntity } from "@open-base/core/collection/collection/domain/entities/record.entity"

const key = z.string().refine((value) => CollectionDefinitionValue.isKey(value))

const version = z.int().positive()

const values = z.unknown().transform((input, context) => {
  const parsed = RecordValuesValue.parse(input)

  if (parsed === null) {
    context.addIssue({ code: "custom", message: "invalid values" })

    return z.NEVER
  }

  return parsed
})

const schema = z.strictObject({
  expectedSequence: version,
  defaults: z.record(key, values).optional(),
  overrides: z
    .array(
      z.strictObject({
        collectionId: key,
        recordId: z.string().refine((value) => RecordValuesValue.isReference(value)),
        revision: version,
        values,
      }),
    )
    .max(500)
    .optional(),
  retire: z
    .array(z.strictObject({ collectionId: key, field: key }))
    .max(500)
    .optional(),
  confirmAccessChange: z.boolean().optional(),
})

type Props = z.output<typeof schema>

/** 互換の無い版を公開するとき、保存済みの記録を新しい定義へ移す手順。一件でも移せなければ、全体を移さない。 */
export class AppMigrationValue {
  readonly expectedSequence

  readonly defaults

  readonly overrides
  readonly #byRecord

  readonly retire

  readonly confirmAccessChange

  private constructor(props: Props) {
    this.expectedSequence = props.expectedSequence
    this.defaults = props.defaults
    this.overrides = props.overrides

    this.#byRecord = new Map(
      props.overrides?.map((override) => [
        override.collectionId + "/" + override.recordId,
        override,
      ]),
    )

    this.retire = props.retire
    this.confirmAccessChange = props.confirmAccessChange
    Object.freeze(this)
  }

  static parse(input: unknown): AppMigrationValue | null {
    const parsed = schema.safeParse(input)

    return parsed.success ? new AppMigrationValue(parsed.data) : null
  }

  /** 一括変換と分割読み取りの共通処理。最後のページで個別指定の使い残しも検査する。 */
  convert(
    previous: AppDefinitionValue,
    next: AppDefinitionValue,
    records: readonly RecordEntity[],
    page?: { applied: Set<string>; last: boolean },
  ): readonly RecordEntity[] | null {
    if (
      this.#byRecord.size !== (this.overrides?.length ?? 0) ||
      !this.coversChanges(previous, next) ||
      !this.hasValidDefaults(next)
    ) {
      return null
    }

    const applied = page?.applied ?? new Set<string>()
    const converted: RecordEntity[] = []

    for (const record of records) {
      const key = record.collectionId + "/" + record.recordId
      const override = this.#byRecord.get(key)

      if (override) {
        if (override.revision !== record.revision || applied.has(key)) {
          return null
        }

        applied.add(key)
      }

      const moved = record.convert({
        previous: previous.findCollection(record.collectionId),
        next: next.findCollection(record.collectionId),
        defaults: this.defaults?.[record.collectionId],
        override: override?.values,
      })

      if (!moved || (!this.confirmAccessChange && moved.owner !== record.owner)) {
        return null
      }

      converted.push(moved)
    }

    if ((!page || page.last) && applied.size !== this.#byRecord.size) {
      return null
    }

    return converted
  }

  /** 冪等キーの照合に渡す素の値。項目の順番が変わると、再送を別の操作と取り違える。 */
  toRecord() {
    return {
      expectedSequence: this.expectedSequence,
      defaults:
        this.defaults &&
        Object.fromEntries(
          Object.entries(this.defaults).map((entry) => [entry[0], entry[1].fields]),
        ),
      overrides: this.overrides?.map((override) => ({
        collectionId: override.collectionId,
        recordId: override.recordId,
        revision: override.revision,
        values: override.values.fields,
      })),
      retire: this.retire,
      confirmAccessChange: this.confirmAccessChange,
    }
  }

  /** 消える項目を全て廃止と明記し、見える人の変更を確かめ終えているか。 */
  private coversChanges(previous: AppDefinitionValue, next: AppDefinitionValue): boolean {
    const retired = new Set(this.retire?.map((field) => field.collectionId + "." + field.field))

    if (retired.size !== (this.retire?.length ?? 0)) {
      return false
    }

    for (const collection of previous.collections) {
      const target = next.findCollection(collection.id)

      if (
        !target ||
        (!this.confirmAccessChange &&
          (target.access !== collection.access || target.ownerField !== collection.ownerField))
      ) {
        return false
      }

      for (const field of collection.fields) {
        const after = target.findField(field.id)

        if (!after) {
          if (!retired.delete(collection.id + "." + field.id)) {
            return false
          }
        } else if (!this.confirmAccessChange && after.visibility !== field.visibility) {
          return false
        }
      }
    }

    return retired.size === 0
  }

  private hasValidDefaults(next: AppDefinitionValue): boolean {
    return Object.entries(this.defaults ?? {}).every((entry) => {
      const target = next.findCollection(entry[0])

      return target !== undefined && !entry[1].hasCleared && !entry[1].exceeds(target)
    })
  }
}
