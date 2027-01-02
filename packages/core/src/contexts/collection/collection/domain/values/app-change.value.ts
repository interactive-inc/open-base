import { z } from "zod"
import { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import { AppMigrationValue } from "@open-base/core/collection/collection/domain/values/app-migration.value"
import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"
import { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"
import { RecordValuesValue } from "@open-base/core/collection/collection/domain/values/record-values.value"

const version = z.int().positive()

const reference = z.string().refine((value) => RecordValuesValue.isReference(value))

const common = {
  appId: z.string().refine((value) => AppDefinitionValue.isApplicationId(value)),
  commandId: reference,
  reason: z.string().trim().min(1).max(1000),
  effectiveAt: z.int().nonnegative().optional(),
}

const target = {
  ...common,
  version,
  collectionId: z.string().refine((value) => CollectionDefinitionValue.isKey(value)),
  recordId: reference,
}

const definition = z.unknown().transform((input, context) => {
  const parsed = AppDefinitionValue.parse(input)

  if (parsed === null) {
    context.addIssue({ code: "custom", message: "invalid definition" })

    return z.NEVER
  }

  return parsed
})

const migration = z.unknown().transform((input, context) => {
  if (input === undefined) {
    return undefined
  }

  const parsed = AppMigrationValue.parse(input)

  if (parsed === null) {
    context.addIssue({ code: "custom", message: "invalid migration" })

    return z.NEVER
  }

  return parsed
})

const values = z.unknown().transform((input, context) => {
  const parsed = RecordValuesValue.parse(input)

  if (parsed === null) {
    context.addIssue({ code: "custom", message: "invalid values" })

    return z.NEVER
  }

  return parsed
})

const schema = z.discriminatedUnion("action", [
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
  z.strictObject({ ...target, action: z.literal("create"), values }),
  z.strictObject({ ...target, action: z.literal("correct"), revision: version, values }),
  z.strictObject({ ...target, action: z.enum(["close", "void"]), revision: version }),
])

type Target = { version: number; collectionId: string; recordId: string }
type Props = z.output<typeof schema>

type Operation =
  | { action: "draft"; expectedVersion: number; definition: AppDefinitionValue }
  | {
      action: "publish"
      version: number
      migration?: AppMigrationValue | undefined
      expectedPublishedVersion: number
    }
  | (Target & { action: "create"; values: RecordValuesValue })
  | (Target & { action: "correct"; revision: number; values: RecordValuesValue })
  | (Target & { action: "close" | "void"; revision: number })

/** アプリへの一つの操作。定義の提案、版の公開、記録の作成・訂正・終了・取消のどれかになる。 */
export class AppChangeValue {
  readonly appId
  readonly commandId
  readonly reason
  readonly effectiveAt
  readonly operation: Readonly<Operation>

  private constructor(props: Props) {
    this.appId = props.appId
    this.commandId = props.commandId
    this.reason = props.reason
    this.effectiveAt = props.effectiveAt

    if (props.action === "draft") {
      this.operation = Object.freeze({
        action: props.action,
        expectedVersion: props.expectedVersion,
        definition: props.definition,
      })
    } else if (props.action === "publish") {
      this.operation = Object.freeze({
        action: props.action,
        version: props.version,
        migration: props.migration,
        expectedPublishedVersion: props.expectedPublishedVersion,
      })
    } else {
      const target = {
        version: props.version,
        collectionId: props.collectionId,
        recordId: props.recordId,
      }

      if (props.action === "create") {
        this.operation = Object.freeze({ ...target, action: props.action, values: props.values })
      } else if (props.action === "correct") {
        this.operation = Object.freeze({
          ...target,
          action: props.action,
          revision: props.revision,
          values: props.values,
        })
      } else {
        this.operation = Object.freeze({
          ...target,
          action: props.action,
          revision: props.revision,
        })
      }
    }

    Object.freeze(this)
  }

  /** 形を満たさない操作には null を返す。 */
  static parse(input: unknown): AppChangeValue | null {
    const parsed = schema.safeParse(input)

    return parsed.success ? new AppChangeValue(parsed.data) : null
  }

  /** 操作の種類に要る権限を、主体が持っているか。 */
  isPermittedTo(actor: AppActor): boolean {
    if (this.operation.action === "draft") {
      return actor.canDesign
    }

    return this.operation.action === "publish" ? actor.canPublish : actor.canWrite
  }

  /**
   * 冪等キーの照合に使う素の入力。保存した照合の値を変えないよう、項目の順番を固定する。
   * 記録の値は、送る順番が違っても同じ操作とみなせるよう、項目の名前の順に並べる。
   */
  toRecord() {
    const common = {
      appId: this.appId,
      commandId: this.commandId,
      reason: this.reason,
      effectiveAt: this.effectiveAt,
    }

    if (this.operation.action === "publish") {
      return {
        ...common,
        ...this.operation,
        migration: this.operation.migration?.toRecord(),
      }
    }

    if (this.operation.action === "create" || this.operation.action === "correct") {
      return {
        ...common,
        ...this.operation,
        values: Object.entries(this.operation.values.fields).sort((left, right) =>
          left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0,
        ),
      }
    }

    return { ...common, ...this.operation }
  }
}
