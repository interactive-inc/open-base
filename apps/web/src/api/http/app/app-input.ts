import { z } from "zod"
import { appKeySchema } from "@/api/http/app/app-key.schema"
import { applicationIdSchema } from "@/api/http/app/application-id.schema"
import { recordIdSchema } from "@/api/http/app/record-id.schema"
import { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"

const label = z.string().trim().min(1).max(100)

const field = z
  .strictObject({
    id: appKeySchema,
    label,
    kind: z.enum(["text", "number", "boolean", "datetime", "choice", "date", "employee", "record"]),
    required: z.boolean(),
    choices: z.array(label).min(1).max(50).optional(),
    visibility: z.enum(["members", "owner", "managers"]),
    target: appKeySchema.optional(),
    many: z.boolean().default(false),
    unique: z.enum(["none", "permanent", "active"]).default("none"),
  })
  .refine(CollectionDefinitionValue.isConsistentField)

const collection = z
  .strictObject({
    id: appKeySchema,
    label,
    fields: z.array(field).min(1).max(48),
    access: z.enum(["managers", "members", "self"]),
    ownerField: appKeySchema.optional(),
  })
  .refine(CollectionDefinitionValue.isConsistent)

const definition = z
  .strictObject({
    id: applicationIdSchema,
    label,
    collections: z.array(collection).min(1).max(24),
  })
  .refine(AppDefinitionValue.isConsistent)

/** 項目ごとの値。null は値を消すことを表す。 */
const recordValues = z.record(
  appKeySchema,
  z.union([
    z.string().max(4000),
    z.null(),
    z.number(),
    z.boolean(),
    z.array(recordIdSchema).min(1).max(32),
  ]),
)

const version = z.int().positive()

const common = {
  appId: applicationIdSchema,
  commandId: recordIdSchema,
  reason: z.string().trim().min(1).max(1000),
  effectiveAt: z.int().nonnegative().optional(),
}

const target = {
  ...common,
  version,
  collectionId: appKeySchema,
  recordId: recordIdSchema,
}

const migration = z.strictObject({
  expectedSequence: version,
  defaults: z.record(appKeySchema, recordValues).optional(),
  overrides: z
    .array(
      z.strictObject({
        collectionId: appKeySchema,
        recordId: recordIdSchema,
        revision: version,
        values: recordValues,
      }),
    )
    .max(500)
    .optional(),
  retire: z
    .array(
      z.strictObject({
        collectionId: appKeySchema,
        field: appKeySchema,
      }),
    )
    .max(500)
    .optional(),
  confirmAccessChange: z.boolean().optional(),
})

/** アプリの定義の提案と公開、記録の作成・訂正・終了・取消の依頼。 */
export const appInputSchema = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("draft"),
    expectedVersion: z.int().nonnegative(),
    definition,
  }),
  z.strictObject({
    ...common,
    action: z.literal("publish"),
    version,
    migration: migration.optional(),
    expectedPublishedVersion: z.int().nonnegative(),
  }),
  z.strictObject({
    ...target,
    action: z.literal("create"),
    values: recordValues,
  }),
  z.strictObject({
    ...target,
    action: z.literal("correct"),
    revision: version,
    values: recordValues,
  }),
  z.strictObject({
    ...target,
    action: z.enum(["close", "void"]),
    revision: version,
  }),
])
