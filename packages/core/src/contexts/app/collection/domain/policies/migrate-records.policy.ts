import type {
  AppDefinition,
  RecordValues,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"
import type { AppMigration } from "@open-base/core/app/collection/domain/definitions/command.definition"
import type { AppRow } from "@open-base/core/app/collection/domain/entities/app-change.entity"
import { RecordEntity } from "@open-base/core/app/collection/domain/entities/record.entity"

export function migrateRecords(
  previous: AppDefinition,
  next: AppDefinition,
  plan: AppMigration,
  rows: readonly AppRow[],
) {
  const retired = new Set(plan.retire?.map((f) => f.collectionId + "." + f.field))
  for (const collection of previous.collections) {
    const target = next.collections.find((c) => c.id === collection.id)
    if (
      !target ||
      (!plan.confirmAccessChange &&
        (target.access !== collection.access || target.ownerField !== collection.ownerField))
    )
      return null
    for (const field of collection.fields) {
      const after = target.fields.find((f) => f.id === field.id)
      if (!after) {
        if (!retired.delete(collection.id + "." + field.id)) return null
      } else if (!plan.confirmAccessChange && after.visibility !== field.visibility) return null
    }
  }
  if (retired.size) return null
  for (const [id, defaults] of Object.entries(plan.defaults ?? {})) {
    const target = next.collections.find((c) => c.id === id)
    if (
      !target ||
      Object.values(defaults).includes(null) ||
      Object.keys(defaults).some((key) => !target.fields.some((f) => f.id === key))
    )
      return null
  }
  const overrides = new Map(plan.overrides?.map((o) => [o.collectionId + "/" + o.recordId, o]))
  if (overrides.size !== (plan.overrides?.length ?? 0)) return null
  const converted: AppRow[] = []
  for (const row of rows) {
    const collection = next.collections.find((c) => c.id === row.collectionId)
    const source = previous.collections.find((c) => c.id === row.collectionId)
    if (!collection || !source || !Number.isSafeInteger(row.revision + 1)) return null
    const key = row.collectionId + "/" + row.recordId
    const patch = overrides.get(key)
    if (patch && patch.revision !== row.revision) return null
    if (
      patch &&
      Object.entries(patch.values).some(
        ([id, value]) => value === null && !Object.hasOwn(row.values, id),
      )
    )
      return null
    overrides.delete(key)
    const values: RecordValues = { ...plan.defaults?.[collection.id] }
    for (const field of collection.fields) {
      const value = row.values[field.id]
      if (value === undefined) continue
      const prior = source.fields.find((f) => f.id === field.id)
      if (
        (prior?.target !== field.target ||
          prior?.kind !== field.kind ||
          prior.many !== field.many) &&
        patch?.values[field.id] === undefined
      )
        return null
      values[field.id] = value
    }
    const record = RecordEntity.create({
      definition: collection,
      manager: true,
      employeeId: null,
      values: { ...values, ...patch?.values },
    })
    if (!record || (!plan.confirmAccessChange && record.owner !== row.owner)) return null
    converted.push({
      ...row,
      revision: row.revision + 1,
      owner: record.owner,
      values: record.values,
    })
  }
  return overrides.size ? null : converted
}
