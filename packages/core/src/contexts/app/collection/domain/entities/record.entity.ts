import { z } from "zod"
import {
  type CollectionDefinition,
  type RecordValues,
  referenceId,
  recordValues,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"

const scalar = {
  text: z.string().trim().min(1),
  number: z.number(),
  boolean: z.boolean(),
  date: z.iso.date(),
  datetime: z.iso.datetime(),
  choice: z.string(),
  employee: referenceId,
  record: referenceId,
}
type Props = {
  definition: CollectionDefinition
  values: unknown
  employeeId: string | null
  manager: boolean
}
export class RecordEntity {
  private constructor(
    readonly values: Readonly<RecordValues>,
    readonly owner: string | null,
  ) {
    Object.freeze(values)
    Object.freeze(this)
  }
  static create({ definition, values, employeeId, manager }: Props) {
    const parsed = recordValues.safeParse(values)
    if (!parsed.success) return null
    const fields = parsed.data
    if (
      manager &&
      employeeId &&
      definition.ownerField &&
      !Object.hasOwn(fields, definition.ownerField)
    )
      fields[definition.ownerField] = employeeId
    if (!manager) {
      if (
        !employeeId ||
        definition.access !== "self" ||
        !definition.ownerField ||
        Object.hasOwn(fields, definition.ownerField)
      )
        return null
      fields[definition.ownerField] = employeeId
    }
    if (Object.keys(fields).some((key) => !definition.fields.some((f) => f.id === key))) return null
    for (const field of definition.fields) {
      const value = fields[field.id]
      if (value === undefined && !field.required) continue
      if (!manager && field.visibility === "managers") return null
      if (!field.required && (value === null || (field.kind === "text" && value === ""))) continue
      if (field.kind === "choice" && (typeof value !== "string" || !field.choices?.includes(value)))
        return null
      if (!manager && field.kind === "employee" && field.id !== definition.ownerField) return null
      if (field.many) {
        if (!Array.isArray(value) || new Set(value).size !== value.length) return null
        Object.freeze(value)
      } else if (!scalar[field.kind].safeParse(value).success) return null
    }
    const owner = definition.ownerField ? fields[definition.ownerField] : null
    if (owner !== null && typeof owner !== "string") return null
    return new RecordEntity(fields, owner)
  }
}
