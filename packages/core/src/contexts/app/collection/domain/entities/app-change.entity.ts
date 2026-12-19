import type {
  AppCommand,
  AppActor,
} from "@open-base/core/app/collection/domain/definitions/command.definition"
import type {
  AppDefinition,
  RecordValues,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"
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
export class AppChangeEntity {
  private constructor(
    readonly command: AppCommand,
    readonly actor: AppActor,
    readonly sequence: number,
    readonly definition: AppDefinition,
    readonly row: AppRow | null,
    readonly now: number,
  ) {
    Object.freeze(this)
  }
  static plan(command: AppCommand, actor: AppActor, current: AppSnapshot, now: number) {
    const sequence = current.sequence + 1
    if ((command.effectiveAt ?? now) > now || !Number.isSafeInteger(sequence)) return "invalid"
    if (command.action === "draft") {
      if (!actor.canDesign) return "forbidden"
      if (command.definition.id !== command.appId) return "invalid"
      if (command.expectedVersion !== current.latest) return "conflict"
      return new AppChangeEntity(command, actor, sequence, command.definition, null, now)
    }
    const definition = current.definition
    if (!definition || definition.id !== command.appId) return "conflict"
    if (command.action === "publish") {
      if (command.migration && (!actor.canManage || !actor.canWrite || !actor.canDesign))
        return "forbidden"
      if (
        command.migration &&
        (!current.published || command.migration.expectedSequence !== current.sequence)
      )
        return "conflict"
      if (!actor.canPublish) return "forbidden"
      if (
        command.version !== current.latest ||
        command.version <= current.published ||
        command.expectedPublishedVersion !== current.published
      )
        return "conflict"
      return new AppChangeEntity(command, actor, sequence, definition, null, now)
    }
    if (!actor.canWrite) return "forbidden"
    if (command.version !== current.published) return "conflict"
    const collection = definition.collections.find((c) => c.id === command.collectionId)
    if (!collection) return "invalid"
    const previous = current.row
    if (
      !actor.canManage &&
      (collection.access !== "self" ||
        !actor.employeeId ||
        (command.action !== "create" &&
          (command.action !== "close" || previous?.owner !== actor.employeeId)))
    )
      return "forbidden"
    if (
      command.action === "create"
        ? previous !== null
        : !previous || previous.revision !== command.revision || previous.state !== "active"
    )
      return "conflict"
    if (command.action === "create" && Object.values(command.values).includes(null))
      return "invalid"
    if (command.action === "correct" && previous) {
      if (!Object.keys(command.values).length) return "invalid"
      for (const [key, value] of Object.entries(command.values)) {
        if (value === null && !Object.hasOwn(previous.values, key)) return "invalid"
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
    if (!record) return "invalid"
    const row: AppRow = Object.freeze({
      collectionId: collection.id,
      recordId: command.recordId,
      revision: (previous?.revision ?? 0) + 1,
      state: command.action === "close" ? "closed" : command.action === "void" ? "void" : "active",
      values: record.values,
      owner: record.owner,
    })
    return new AppChangeEntity(command, actor, sequence, definition, row, now)
  }
}
