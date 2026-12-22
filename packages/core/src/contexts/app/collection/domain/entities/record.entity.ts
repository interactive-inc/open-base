import { z } from "zod"
import {
  type CollectionDefinition,
  type RecordValues,
  collectionRules,
} from "@open-base/core/app/collection/lib/collection-fields"

const scalar = {
  text: z.string().trim().min(1),
  number: z.number(),
  boolean: z.boolean(),
  date: z.iso.date(),
  datetime: z.iso.datetime(),
  choice: z.string(),
  employee: collectionRules.referenceId,
  record: collectionRules.referenceId,
}
type Input = {
  definition: CollectionDefinition
  values: unknown
  employeeId: string | null
  manager: boolean
}
type Props = Readonly<{ values: Readonly<RecordValues>; owner: string | null }>

export class RecordEntity {
  readonly values
  readonly owner

  private constructor(props: Props) {
    this.values = Object.freeze(props.values)
    this.owner = props.owner
    Object.freeze(this)
  }
  static create(props: Input) {
    const parsed = collectionRules.recordValues.safeParse(props.values)

    if (!parsed.success) {
      return null
    }

    const fields = parsed.data

    if (
      props.manager &&
      props.employeeId &&
      props.definition.ownerField &&
      !Object.hasOwn(fields, props.definition.ownerField)
    ) {
      fields[props.definition.ownerField] = props.employeeId
    }

    if (!props.manager) {
      if (
        !props.employeeId ||
        props.definition.access !== "self" ||
        !props.definition.ownerField ||
        Object.hasOwn(fields, props.definition.ownerField)
      ) {
        return null
      }

      fields[props.definition.ownerField] = props.employeeId
    }

    if (Object.keys(fields).some((key) => !props.definition.fields.some((f) => f.id === key))) {
      return null
    }

    for (const field of props.definition.fields) {
      const value = fields[field.id]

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

        Object.freeze(value)
      } else if (!scalar[field.kind].safeParse(value).success) {
        return null
      }
    }

    const owner = props.definition.ownerField ? fields[props.definition.ownerField] : null

    if (owner !== null && typeof owner !== "string") {
      return null
    }

    return new RecordEntity({ values: fields, owner })
  }
}
