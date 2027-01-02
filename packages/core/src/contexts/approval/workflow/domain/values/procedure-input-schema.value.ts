import { InvalidProcedurePayloadError } from "@open-base/core/approval/workflow/domain/errors"

type JsonObject = Record<string, unknown>

type FormFieldDefinition = {
  id: string
  type: "text" | "textarea" | "number" | "date" | "select"
  required: boolean
  options: ReadonlyArray<string> | null
}

type Props = Readonly<{ fields: ReadonlyArray<FormFieldDefinition> }>

/**
 * 手続きの入力schema。申請の本文を受け取る信頼境界になる。
 * `fields` を並べた形式だけを受け付ける。
 */
export class ProcedureInputSchemaValue {
  readonly fields: ReadonlyArray<FormFieldDefinition>

  private constructor(props: Props) {
    this.fields = Object.freeze([...props.fields])
    Object.freeze(this)
  }

  static create(schema: unknown): ProcedureInputSchemaValue | InvalidProcedurePayloadError {
    if (!ProcedureInputSchemaValue.isJsonObject(schema) || !("fields" in schema)) {
      return ProcedureInputSchemaValue.invalid("template schema must contain fields")
    }

    const fields = ProcedureInputSchemaValue.parseFormFields(schema.fields)

    return fields instanceof Error ? fields : new ProcedureInputSchemaValue({ fields })
  }

  /** 必須、型、選択肢を確かめ、入力の無い項目を除いて保存する値へそろえる。 */
  normalize(payload: unknown): JsonObject | InvalidProcedurePayloadError {
    if (!ProcedureInputSchemaValue.isJsonObject(payload)) {
      return ProcedureInputSchemaValue.invalid("payload must be an object")
    }

    const fieldIds = new Set(this.fields.map((field) => field.id))
    const unknownField = Object.keys(payload).find((key) => fieldIds.has(key) === false)

    if (unknownField !== undefined) {
      return ProcedureInputSchemaValue.invalid(`payload contains unknown field: ${unknownField}`)
    }

    const normalized: JsonObject = {}

    for (const field of this.fields) {
      const present = Object.hasOwn(payload, field.id)
      const value = payload[field.id]

      if (present === false || value === undefined || value === null || value === "") {
        if (field.required) {
          return ProcedureInputSchemaValue.invalid(`payload is missing required field: ${field.id}`)
        }

        continue
      }

      if (field.type === "number") {
        if (typeof value !== "number" || Number.isFinite(value) === false) {
          return ProcedureInputSchemaValue.invalid(`payload field has wrong type: ${field.id}`)
        }
      } else if (typeof value !== "string") {
        return ProcedureInputSchemaValue.invalid(`payload field has wrong type: ${field.id}`)
      }

      if (field.type === "date" && ProcedureInputSchemaValue.isIsoDate(value) === false) {
        return ProcedureInputSchemaValue.invalid(`payload field is not a valid date: ${field.id}`)
      }

      if (
        field.type === "select" &&
        (typeof value !== "string" ||
          field.options === null ||
          field.options.includes(value) === false)
      ) {
        return ProcedureInputSchemaValue.invalid(
          `payload field is not an allowed option: ${field.id}`,
        )
      }

      normalized[field.id] = value
    }

    return normalized
  }

  private static parseFormFields(
    value: unknown,
  ): ReadonlyArray<FormFieldDefinition> | InvalidProcedurePayloadError {
    if (Array.isArray(value) === false) {
      return ProcedureInputSchemaValue.invalid("template fields must be an array")
    }

    const fields: Array<FormFieldDefinition> = []
    const ids = new Set<string>()

    for (const candidate of value) {
      if (
        ProcedureInputSchemaValue.isJsonObject(candidate) === false ||
        typeof candidate.id !== "string" ||
        candidate.id.length === 0 ||
        ProcedureInputSchemaValue.isFormFieldType(candidate.type) === false ||
        typeof candidate.required !== "boolean" ||
        (candidate.options !== null &&
          candidate.options !== undefined &&
          (Array.isArray(candidate.options) === false ||
            candidate.options.some((option) => typeof option !== "string")))
      ) {
        return ProcedureInputSchemaValue.invalid("template contains an invalid field definition")
      }

      if (ids.has(candidate.id)) {
        return ProcedureInputSchemaValue.invalid("template contains duplicate field ids")
      }

      ids.add(candidate.id)

      fields.push({
        id: candidate.id,
        type: candidate.type,
        required: candidate.required,
        options: Array.isArray(candidate.options) ? candidate.options : null,
      })
    }

    return fields
  }

  private static isFormFieldType(value: unknown): value is FormFieldDefinition["type"] {
    return (
      value === "text" ||
      value === "textarea" ||
      value === "number" ||
      value === "date" ||
      value === "select"
    )
  }

  private static isJsonObject(value: unknown): value is JsonObject {
    return typeof value === "object" && value !== null && Array.isArray(value) === false
  }

  private static isIsoDate(value: unknown): value is string {
    if (typeof value !== "string" || /^\d{4}-\d{2}-\d{2}$/.test(value) === false) {
      return false
    }

    const parts = value.split("-").map(Number)
    const year = parts[0]
    const month = parts[1]
    const day = parts[2]
    const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 0))

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() + 1 === month &&
      date.getUTCDate() === day
    )
  }

  private static invalid(message: string): InvalidProcedurePayloadError {
    return new InvalidProcedurePayloadError(message)
  }
}
