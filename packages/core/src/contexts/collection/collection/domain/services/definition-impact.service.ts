import type { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"

export class DefinitionImpactService {
  assess(previous: AppDefinitionValue | null, next: AppDefinitionValue) {
    const collections = []
    let accessChanged = false
    const ids = new Set([...(previous?.collections ?? []), ...next.collections].map((c) => c.id))

    for (const collectionId of ids) {
      const before = previous?.findCollection(collectionId)
      const after = next.findCollection(collectionId)

      if (!after || !before) {
        collections.push({
          collectionId,
          change: after ? "added" : "unsupported_removal",
          access: after?.access ?? before?.access,
        })

        continue
      }

      const changes = []
      const fields = new Set([...before.fields, ...after.fields].map((f) => f.id))

      for (const fieldId of fields) {
        const a = before.findField(fieldId)
        const b = after.findField(fieldId)

        if (a && b && a.visibility !== b.visibility) {
          accessChanged = true
        }

        if (JSON.stringify(a) !== JSON.stringify(b)) {
          changes.push({ fieldId, before: a ?? null, after: b ?? null })
        }
      }

      const attrs = (item: typeof before) => ({
        label: item.label,
        access: item.access,
        ownerField: item.ownerField ?? null,
      })

      if (before.access !== after.access || before.ownerField !== after.ownerField) {
        accessChanged = true
      }

      const orderChanged =
        before.fields.map((f) => f.id).join(",") !== after.fields.map((f) => f.id).join(",")

      if (
        changes.length ||
        orderChanged ||
        JSON.stringify(attrs(before)) !== JSON.stringify(attrs(after))
      ) {
        collections.push({
          collectionId,
          change: "modified",
          before: attrs(before),
          after: attrs(after),
          fields: changes,
          orderChanged,
        })
      }
    }

    const migrationRequired = !!previous && !this.isCompatible(previous, next)

    return {
      requiredPermissions: migrationRequired
        ? ["collection:publish", "collection:design", "collection:manage", "collection:write"]
        : ["collection:publish"],
      labelChanged: !!previous && previous.label !== next.label,
      migrationRequired,
      accessChanged,
      collections,
      supported: collections.every((c) => c.change !== "unsupported_removal"),
    }
  }

  isCompatible(previous: AppDefinitionValue, next: AppDefinitionValue) {
    return previous.collections.every((before) => {
      const after = next.findCollection(before.id)

      if (!after || before.access !== after.access || before.ownerField !== after.ownerField) {
        return false
      }

      return (
        before.fields.every((old) => {
          const field = after.findField(old.id)

          return (
            field &&
            field.kind === old.kind &&
            (!old.choices || old.choices.every((choice) => field.choices?.includes(choice))) &&
            field.many === old.many &&
            field.target === old.target &&
            field.unique === old.unique &&
            field.visibility === old.visibility &&
            (!field.required || old.required)
          )
        }) && after.fields.every((f) => !f.required || before.fields.some((old) => old.id === f.id))
      )
    })
  }
}
