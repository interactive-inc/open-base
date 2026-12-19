import { z } from "zod"
import {
  appDefinition,
  appKey,
  applicationId,
  recordValues,
  referenceId,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"

const version = z.int().positive()
const common = {
  appId: applicationId,
  commandId: referenceId,
  reason: z.string().trim().min(1).max(1000),
  effectiveAt: z.int().nonnegative().optional(),
}
const target = { ...common, version, collectionId: appKey, recordId: referenceId }
const migration = z.strictObject({
  expectedSequence: version,
  defaults: z.record(appKey, recordValues).optional(),
  overrides: z
    .array(
      z.strictObject({
        collectionId: appKey,
        recordId: referenceId,
        revision: version,
        values: recordValues,
      }),
    )
    .max(500)
    .optional(),
  retire: z
    .array(z.strictObject({ collectionId: appKey, field: appKey }))
    .max(500)
    .optional(),
  confirmAccessChange: z.boolean().optional(),
})
export type AppMigration = z.infer<typeof migration>
export const appCommand = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("draft"),
    expectedVersion: z.int().nonnegative(),
    definition: appDefinition,
  }),
  z.strictObject({
    ...common,
    action: z.literal("publish"),
    version,
    migration: migration.optional(),
    expectedPublishedVersion: z.int().nonnegative(),
  }),
  z.strictObject({ ...target, action: z.literal("create"), values: recordValues }),
  z.strictObject({
    ...target,
    action: z.literal("correct"),
    revision: version,
    values: recordValues,
  }),
  z.strictObject({ ...target, action: z.enum(["close", "void"]), revision: version }),
])
export type AppCommand = z.infer<typeof appCommand>
export type AppActor = Readonly<{
  organizationId: string
  accountId: string
  channel: string
  grant?: Readonly<{
    id: string
    mode: string
    sponsorId: string
    expiresAt: number
    version: number
  }>
  employeeId: string | null
  principalId: string | null
  credentialId: string | null
  canDesign: boolean
  canPublish: boolean
  canManage: boolean
  canWrite: boolean
}>
