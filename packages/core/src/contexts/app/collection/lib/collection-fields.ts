import { z } from "zod"

export type CollectionDefinition = z.infer<typeof collectionDefinition>
export type RecordValues = z.infer<typeof recordValues>
export type AppDefinition = z.infer<typeof appDefinition>

const appKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,47}$/)
  .refine((key) => !Object.hasOwn(Object.prototype, key))

const applicationId = z.union([appKey, z.enum(["ext:customer", "ext:offering"])])

const label = z.string().trim().min(1).max(100)

const field = z
  .strictObject({
    id: appKey,
    label: label,
    kind: z.enum(["text", "number", "boolean", "datetime", "choice", "date", "employee", "record"]),
    required: z.boolean(),
    choices: z.array(label).min(1).max(50).optional(),
    visibility: z.enum(["members", "owner", "managers"]),
    target: appKey.optional(),
    many: z.boolean().default(false),
    unique: z.enum(["none", "permanent", "active"]).default("none"),
  })
  .refine(
    (f) =>
      (f.kind === "choice"
        ? f.choices !== undefined && new Set(f.choices).size === f.choices.length
        : f.choices === undefined) &&
      (f.kind === "record") === (f.target !== undefined) &&
      (!f.many || ((f.kind === "employee" || f.kind === "record") && f.unique === "none")) &&
      (f.unique === "none" || f.required),
  )

const collectionDefinition = z
  .strictObject({
    id: appKey,
    label: label,
    fields: z.array(field).min(1).max(48),
    access: z.enum(["managers", "members", "self"]),
    ownerField: appKey.optional(),
  })
  .refine((d) => {
    const owner = d.fields.find((f) => f.id === d.ownerField)
    return (
      new Set(d.fields.map((f) => f.id)).size === d.fields.length &&
      d.fields.every((f) => f.target !== d.id) &&
      (d.access === "self"
        ? owner?.kind === "employee" &&
          owner.required &&
          !owner.many &&
          owner.visibility !== "members"
        : !d.ownerField) &&
      d.fields.every((f) => f.visibility !== "owner" || d.access === "self")
    )
  })

const referenceId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/)

const recordValues = z.record(
  appKey,
  z.union([
    z.string().max(4000),
    z.null(),
    z.number(),
    z.boolean(),
    z.array(referenceId).min(1).max(32),
  ]),
)

const appDefinition = z
  .strictObject({
    id: applicationId,
    label: label,
    collections: z.array(collectionDefinition).min(1).max(24),
  })
  .refine((app) => {
    if (app.id.startsWith("ext:")) {
      const only = app.collections[0]
      if (app.collections.length !== 1 || !only || only.id !== "fields" || only.access === "self") {
        return false
      }
    }
    const collections = new Map(app.collections.map((c) => [c.id, c]))
    if (collections.size !== app.collections.length) {
      return false
    }
    const visiting = new Set<string>()
    const depths = new Map<string, number>()
    function depth(id: string): number {
      const cached = depths.get(id)
      if (cached !== undefined) {
        return cached
      }
      const collection = collections.get(id)
      if (!collection || visiting.has(id)) {
        return Infinity
      }
      visiting.add(id)
      let longest = 0
      for (const field of collection.fields) {
        if (!field.target) {
          continue
        }
        const target = collections.get(field.target)
        if (
          !target ||
          (collection.access !== "managers" &&
            field.visibility !== "managers" &&
            target.access !== "members")
        ) {
          return Infinity
        }
        longest = Math.max(longest, 1 + depth(field.target))
      }
      visiting.delete(id)
      depths.set(id, longest)
      return longest
    }
    return app.collections.every((c) => depth(c.id) <= 3)
  })

export const collectionRules = Object.freeze({
  appKey,
  applicationId,
  collectionDefinition,
  referenceId,
  recordValues,
  appDefinition,
})
