import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { AppChangeEntity } from "@open-base/core/collection/collection/domain/entities/app-change.entity"
import { RecordEntity } from "@open-base/core/collection/collection/domain/entities/record.entity"
import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"
import type { AppChangeValue } from "@open-base/core/collection/collection/domain/values/app-change.value"
import type { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import type { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"

type Props = Readonly<{
  sequence: number
  latest: number
  published: number
  definition: AppDefinitionValue | null
  record: RecordEntity | null
}>

/**
 * 操作を受ける時点のアプリ。履歴の番号、提案と公開の最新の版、操作に使う版の定義、操作する記録を持つ。
 * まだ無いアプリは、番号が全て0で定義を持たない。
 */
export class AppEntity {
  readonly sequence

  readonly latest

  readonly published

  readonly definition

  readonly record

  constructor(props: Props) {
    this.sequence = props.sequence
    this.latest = props.latest
    this.published = props.published
    this.definition = props.definition
    this.record = props.record
    Object.freeze(this)
  }

  /** 操作を今の状態に当てはめる。権限と版の食い違いは、理由を分けて断る。 */
  change(
    request: AppChangeValue,
    actor: AppActor,
    now: number,
  ): AppChangeEntity | ApplicationError {
    const command = request.operation

    const change = {
      actor,
      sequence: this.sequence + 1,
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

    if ((request.effectiveAt ?? now) > now || !Number.isSafeInteger(change.sequence)) {
      return new UnprocessableError("invalid")
    }

    if (command.action === "draft") {
      if (!actor.canDesign) {
        return new ForbiddenError("forbidden")
      }

      if (command.definition.id !== request.appId) {
        return new UnprocessableError("invalid")
      }

      if (command.expectedVersion !== this.latest) {
        return new ConflictError("conflict")
      }

      return new AppChangeEntity({ ...change, definition: command.definition, record: null })
    }

    if (!this.definition || this.definition.id !== request.appId) {
      return new ConflictError("conflict")
    }

    if (command.action === "publish") {
      if (command.migration && (!actor.canManage || !actor.canWrite || !actor.canDesign)) {
        return new ForbiddenError("forbidden")
      }

      if (
        command.migration &&
        (!this.published || command.migration.expectedSequence !== this.sequence)
      ) {
        return new ConflictError("conflict")
      }

      if (!actor.canPublish) {
        return new ForbiddenError("forbidden")
      }

      if (
        command.version !== this.latest ||
        command.version <= this.published ||
        command.expectedPublishedVersion !== this.published
      ) {
        return new ConflictError("conflict")
      }

      return new AppChangeEntity({ ...change, definition: this.definition, record: null })
    }

    if (!actor.canWrite) {
      return new ForbiddenError("forbidden")
    }

    if (command.version !== this.published) {
      return new ConflictError("conflict")
    }

    const collection = this.definition.findCollection(command.collectionId)

    if (!collection) {
      return new UnprocessableError("invalid")
    }

    if (
      !actor.canManage &&
      (collection.access !== "self" ||
        !actor.employeeId ||
        (command.action !== "create" &&
          (command.action !== "close" || this.record?.owner !== actor.employeeId)))
    ) {
      return new ForbiddenError("forbidden")
    }

    if (
      command.action === "create"
        ? this.record !== null
        : !this.record ||
          this.record.revision !== command.revision ||
          this.record.state !== "active"
    ) {
      return new ConflictError("conflict")
    }

    if (command.action === "create" && command.values.hasCleared) {
      return new UnprocessableError("invalid")
    }

    const record = this.revise(command, collection, actor)

    if (!record) {
      return new UnprocessableError("invalid")
    }

    return new AppChangeEntity({ ...change, definition: this.definition, record })
  }

  private revise(
    command: Extract<AppChangeValue["operation"], { recordId: string }>,
    definition: CollectionDefinitionValue,
    actor: AppActor,
  ): RecordEntity | null {
    if (command.action === "create") {
      return RecordEntity.create({
        definition,
        recordId: command.recordId,
        values: command.values,
        employeeId: actor.employeeId,
        manager: actor.canManage,
      })
    }

    if (this.record === null) {
      return null
    }

    if (command.action === "correct") {
      return this.record.correct({
        definition,
        values: command.values,
        employeeId: actor.employeeId,
        manager: actor.canManage,
      })
    }

    return this.record.end(command.action === "close" ? "closed" : "void")
  }
}
