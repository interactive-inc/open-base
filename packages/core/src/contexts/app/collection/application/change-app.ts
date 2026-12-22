import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import type {
  AppRepository,
  AppWriteAccess,
} from "@open-base/core/app/collection/infrastructure/repositories/app.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { AppChangeEntity } from "@open-base/core/app/collection/domain/entities/app-change.entity"

type Deps = Readonly<{
  appRepository: AppRepository
}>

type Values = Record<string, string | number | boolean | null | string[]>
type Target = Readonly<{ version: number; collectionId: string; recordId: string }>
type Props = Readonly<
  Readonly<{
    appId: string
    commandId: string
    reason: string
    effectiveAt?: number
    access: AppWriteAccess
    now: number
  }> &
    (
      | {
          action: "draft"
          expectedVersion: number
          definition: { id: string; label: string; collections: readonly unknown[] }
        }
      | {
          action: "publish"
          version: number
          expectedPublishedVersion: number
          migration?: {
            expectedSequence: number
            defaults?: Record<string, Values>
            overrides?: {
              collectionId: string
              recordId: string
              revision: number
              values: Values
            }[]
            retire?: { collectionId: string; field: string }[]
            confirmAccessChange?: boolean
          }
        }
      | (Target & { action: "create"; values: Values })
      | (Target & { action: "correct"; revision: number; values: Values })
      | (Target & { action: "close" | "void"; revision: number })
    )
>

export class ChangeApp {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}
  async execute(props: Props) {
    const command = AppChangeEntity.prepare(omitKeys(props, ["access", "now"]), props.access.actor)

    if (command instanceof ApplicationError) {
      return command
    }

    const identity = [
      props.access.actor.organizationId,
      props.access.actor.channel,
      props.access.actor.grant?.id ?? null,
      props.access.actor.accountId,
      props.access.actor.principalId,
      props.access.actor.credentialId,
      props.access.actor.employeeId,
      props.access.actor.canManage,
    ]

    // 既存の冪等キーと照合できるよう、変更前と同じ順序で入力を組み立てる。
    const input = {
      appId: command.appId,
      commandId: command.commandId,
      reason: command.reason,
      effectiveAt: command.effectiveAt,
      ...command.operation,
    }

    const payload =
      "values" in input
        ? {
            ...input,
            values: Object.entries(input.values).sort((left, right) =>
              left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0,
            ),
          }
        : input

    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([identity, payload])),
    )

    const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")

    const change = AppChangeEntity.plan(
      command,
      props.access.actor,
      await this.deps.appRepository.load(props.access, command),
      props.now,
    )

    if (change instanceof ForbiddenError) {
      return change
    }

    const replay = await this.deps.appRepository.receipt(
      props.access,
      { appId: command.appId, commandId: command.commandId, action: command.operation.action },
      fingerprint,
    )

    if (replay) {
      return replay
    }

    if (change instanceof ApplicationError) {
      return change
    }

    return this.deps.appRepository.save(props.access, change, fingerprint)
  }
}
