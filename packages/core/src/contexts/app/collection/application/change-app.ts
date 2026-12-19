import { AppChangeEntity } from "@open-base/core/app/collection/domain/entities/app-change.entity"
import {
  appCommand,
  type AppActor,
} from "@open-base/core/app/collection/domain/definitions/command.definition"
import type { AppRepository } from "@open-base/core/app/collection/infrastructure/repositories/app.repository"

type Context = Readonly<{
  actor: AppActor
  now: number
  repository: Pick<AppRepository, "load" | "receipt" | "save">
}>
export class ChangeApp {
  constructor(private readonly c: Context) {}
  async execute(input: unknown) {
    const parsed = appCommand.safeParse(input)
    if (!parsed.success) return "invalid" as const
    const command = parsed.data
    const { actor, repository, now } = this.c
    if (
      !(command.action === "draft"
        ? actor.canDesign
        : command.action === "publish"
          ? actor.canPublish
          : actor.canWrite)
    )
      return "forbidden" as const
    const identity = [
      actor.organizationId,
      actor.channel,
      actor.grant?.id ?? null,
      actor.accountId,
      actor.principalId,
      actor.credentialId,
      actor.employeeId,
      actor.canManage,
    ]
    const payload =
      "values" in command
        ? {
            ...command,
            values: Object.entries(command.values).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
          }
        : command
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([identity, payload])),
    )
    const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")
    const change = AppChangeEntity.plan(command, actor, await repository.load(command), now)
    if (change === "forbidden") return change
    const replay = await repository.receipt(command, fingerprint)
    if (replay) return replay
    if (typeof change === "string") return change
    return repository.save(change, fingerprint)
  }
}
