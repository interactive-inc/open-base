import type { CollectionDefinition } from "@open-base/core/app/collection/lib/collection-fields"
import type { AppRow } from "@open-base/core/app/collection/domain/entities/app-change.entity"

export class EmployeeReferencesService {
  collect(collection: CollectionDefinition, row: AppRow) {
    const ids = new Set<string>()

    for (const field of collection.fields) {
      if (field.kind !== "employee") {
        continue
      }

      const value = row.values[field.id]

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
}
