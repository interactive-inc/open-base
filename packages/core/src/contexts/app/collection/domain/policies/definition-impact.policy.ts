import type { AppDefinition } from "@open-base/core/app/collection/domain/definitions/collection.definition"
import { compatibleDefinition } from "@open-base/core/app/collection/domain/policies/compatible-definition.policy"

export function definitionImpact(previous: AppDefinition | null, next: AppDefinition) {
  const collections = []
  let accessChanged = false
  const ids = new Set([...(previous?.collections ?? []), ...next.collections].map((c) => c.id))
  for (const collectionId of ids) {
    const before = previous?.collections.find((c) => c.id === collectionId)
    const after = next.collections.find((c) => c.id === collectionId)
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
      const a = before.fields.find((f) => f.id === fieldId)
      const b = after.fields.find((f) => f.id === fieldId)
      if (a && b && a.visibility !== b.visibility) accessChanged = true
      if (JSON.stringify(a) !== JSON.stringify(b))
        changes.push({ fieldId, before: a ?? null, after: b ?? null })
    }
    const attrs = ({ label, access, ownerField }: typeof before) => ({
      label,
      access,
      ownerField: ownerField ?? null,
    })
    if (before.access !== after.access || before.ownerField !== after.ownerField)
      accessChanged = true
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
  const migrationRequired = !!previous && !compatibleDefinition(previous, next)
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
