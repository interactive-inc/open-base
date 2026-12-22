import { ConflictError, ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import { appChange } from "@open-base/core/app/collection/lib/app-constraints"
import {
  type AppMigration,
  type AppActor,
  AppChangeValue,
} from "@open-base/core/app/collection/domain/values/app-change.value"
import type {
  AppDefinition,
  RecordValues,
} from "@open-base/core/app/collection/lib/collection-fields"
import { RecordEntity } from "@open-base/core/app/collection/domain/entities/record.entity"

export type AppRow = Readonly<{
  collectionId: string
  recordId: string
  revision: number
  state: "active" | "closed" | "void"
  values: RecordValues
  owner: string | null
}>
export type AppSnapshot = Readonly<{
  sequence: number
  latest: number
  published: number
  definition: AppDefinition | null
  row: AppRow | null
}>
type Props = Readonly<{
  actor: AppActor
  sequence: number
  definition: AppDefinition
  row: AppRow | null
  now: number
  action: "draft" | "publish" | "create" | "correct" | "close" | "void"
  appId: string
  commandId: string
  reason: string
  effectiveAt: number | undefined
  version: number
  expectedPublishedVersion: number | null
  migration: AppMigration | null
}>

export class AppChangeEntity {
  readonly action
  readonly appId
  readonly commandId
  readonly reason
  readonly effectiveAt
  readonly version
  readonly expectedPublishedVersion
  readonly migration

  readonly actor
  readonly sequence
  readonly definition
  readonly row
  readonly now

  private constructor(props: Props) {
    this.actor = props.actor
    this.sequence = props.sequence
    this.definition = props.definition
    this.row = props.row
    this.now = props.now
    this.action = props.action
    this.appId = props.appId
    this.commandId = props.commandId
    this.reason = props.reason
    this.effectiveAt = props.effectiveAt
    this.version = props.version
    this.expectedPublishedVersion = props.expectedPublishedVersion
    this.migration = props.migration
    Object.freeze(this)
  }
  static prepare(input: unknown, actor: AppActor) {
    const parsed = appChange.safeParse(input)

    if (!parsed.success) {
      return new UnprocessableError("invalid")
    }

    const command = parsed.data

    const permitted =
      command.action === "draft"
        ? actor.canDesign
        : command.action === "publish"
          ? actor.canPublish
          : actor.canWrite

    return permitted ? new AppChangeValue(command) : new ForbiddenError("forbidden")
  }

  static plan(request: AppChangeValue, actor: AppActor, current: AppSnapshot, now: number) {
    const command = request.operation

    const change = {
      actor,
      sequence: current.sequence + 1,
      now,
      action: command.action,
      appId: request.appId,
      commandId: request.commandId,
      reason: request.reason,
      effectiveAt: request.effectiveAt,
      version: command.action === "draft" ? command.expectedVersion + 1 : command.version,
      expectedPublishedVersion:
        command.action === "publish" ? command.expectedPublishedVersion : null,
      migration: command.action === "publish" ? (command.migration ?? null) : null,
    }

    const sequence = change.sequence

    if ((request.effectiveAt ?? now) > now || !Number.isSafeInteger(sequence)) {
      return new UnprocessableError("invalid")
    }

    if (command.action === "draft") {
      if (!actor.canDesign) {
        return new ForbiddenError("forbidden")
      }

      if (command.definition.id !== request.appId) {
        return new UnprocessableError("invalid")
      }

      if (command.expectedVersion !== current.latest) {
        return new ConflictError("conflict")
      }

      return new AppChangeEntity({ ...change, definition: command.definition, row: null })
    }

    const definition = current.definition

    if (!definition || definition.id !== request.appId) {
      return new ConflictError("conflict")
    }

    if (command.action === "publish") {
      if (command.migration && (!actor.canManage || !actor.canWrite || !actor.canDesign)) {
        return new ForbiddenError("forbidden")
      }

      if (
        command.migration &&
        (!current.published || command.migration.expectedSequence !== current.sequence)
      ) {
        return new ConflictError("conflict")
      }

      if (!actor.canPublish) {
        return new ForbiddenError("forbidden")
      }

      if (
        command.version !== current.latest ||
        command.version <= current.published ||
        command.expectedPublishedVersion !== current.published
      ) {
        return new ConflictError("conflict")
      }

      return new AppChangeEntity({ ...change, definition, row: null })
    }

    if (!actor.canWrite) {
      return new ForbiddenError("forbidden")
    }

    if (command.version !== current.published) {
      return new ConflictError("conflict")
    }

    const collection = definition.collections.find((c) => c.id === command.collectionId)

    if (!collection) {
      return new UnprocessableError("invalid")
    }

    const previous = current.row

    if (
      !actor.canManage &&
      (collection.access !== "self" ||
        !actor.employeeId ||
        (command.action !== "create" &&
          (command.action !== "close" || previous?.owner !== actor.employeeId)))
    ) {
      return new ForbiddenError("forbidden")
    }

    if (
      command.action === "create"
        ? previous !== null
        : !previous || previous.revision !== command.revision || previous.state !== "active"
    ) {
      return new ConflictError("conflict")
    }

    if (command.action === "create" && Object.values(command.values).includes(null)) {
      return new UnprocessableError("invalid")
    }

    if (command.action === "correct" && previous) {
      if (!Object.keys(command.values).length) {
        return new UnprocessableError("invalid")
      }

      for (const entry of Object.entries(command.values)) {
        if (entry[1] === null && !Object.hasOwn(previous.values, entry[0])) {
          return new UnprocessableError("invalid")
        }
      }
    }

    const record =
      command.action === "create" || command.action === "correct"
        ? RecordEntity.create({
            definition: collection,
            values:
              command.action === "correct" && previous
                ? { ...previous.values, ...command.values }
                : command.values,
            employeeId: actor.employeeId,
            manager: actor.canManage,
          })
        : previous

    if (!record) {
      return new UnprocessableError("invalid")
    }

    const row: AppRow = Object.freeze({
      collectionId: collection.id,
      recordId: command.recordId,
      revision: (previous?.revision ?? 0) + 1,
      state: command.action === "close" ? "closed" : command.action === "void" ? "void" : "active",
      values: record.values,
      owner: record.owner,
    })

    return new AppChangeEntity({ ...change, definition, row })
  }
}
