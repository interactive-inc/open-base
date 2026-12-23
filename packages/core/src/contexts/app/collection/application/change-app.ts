import { ApplicationError, ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import type { AppRepository } from "@open-base/core/app/collection/infrastructure/repositories/app.repository"
import type { AppWriteAccess } from "@open-base/core/app/collection/infrastructure/repositories/app-write-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { AppChangeValue } from "@open-base/core/app/collection/domain/values/app-change.value"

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
    const command = AppChangeValue.parse(omitKeys(props, ["access", "now"]))

    if (command === null) {
      return new UnprocessableError("invalid")
    }

    if (!command.isPermittedTo(props.access.actor)) {
      return new ForbiddenError("forbidden")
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

    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([identity, command.toRecord()])),
    )

    const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")

    const app = await this.deps.appRepository.load(props.access, command)

    const change = app.change(command, props.access.actor, props.now)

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
