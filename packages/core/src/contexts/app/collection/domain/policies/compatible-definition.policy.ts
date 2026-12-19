import type { AppDefinition } from "@open-base/core/app/collection/domain/definitions/collection.definition"

export function compatibleDefinition(previous: AppDefinition, next: AppDefinition) {
  return previous.collections.every((before) => {
    const after = next.collections.find((c) => c.id === before.id)
    if (!after || before.access !== after.access || before.ownerField !== after.ownerField)
      return false
    return (
      before.fields.every((old) => {
        const field = after.fields.find((f) => f.id === old.id)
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
