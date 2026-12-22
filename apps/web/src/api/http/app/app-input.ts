import { z } from "zod"
import { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"

const version = z.int().positive()

const common = {
  appId: collectionRules.applicationId,
  commandId: collectionRules.referenceId,
  reason: z.string().trim().min(1).max(1000),
  effectiveAt: z.int().nonnegative().optional(),
}

const target = {
  ...common,
  version: version,
  collectionId: collectionRules.appKey,
  recordId: collectionRules.referenceId,
}

const migration = z.strictObject({
  expectedSequence: version,
  defaults: z.record(collectionRules.appKey, collectionRules.recordValues).optional(),
  overrides: z
    .array(
      z.strictObject({
        collectionId: collectionRules.appKey,
        recordId: collectionRules.referenceId,
        revision: version,
        values: collectionRules.recordValues,
      }),
    )
    .max(500)
    .optional(),
  retire: z
    .array(
      z.strictObject({
        collectionId: collectionRules.appKey,
        field: collectionRules.appKey,
      }),
    )
    .max(500)
    .optional(),
  confirmAccessChange: z.boolean().optional(),
})

export const appInputSchema = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("draft"),
    expectedVersion: z.int().nonnegative(),
    definition: collectionRules.appDefinition,
  }),
  z.strictObject({
    ...common,
    action: z.literal("publish"),
    version: version,
    migration: migration.optional(),
    expectedPublishedVersion: z.int().nonnegative(),
  }),
  z.strictObject({
    ...target,
    action: z.literal("create"),
    values: collectionRules.recordValues,
  }),
  z.strictObject({
    ...target,
    action: z.literal("correct"),
    revision: version,
    values: collectionRules.recordValues,
  }),
  z.strictObject({
    ...target,
    action: z.enum(["close", "void"]),
    revision: version,
  }),
])
