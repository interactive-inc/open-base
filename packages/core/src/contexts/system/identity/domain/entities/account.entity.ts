import { AccountLifecycleService } from "@open-base/core/system/identity/domain/services/account-lifecycle.service"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { InvalidAccountError } from "@open-base/core/system/identity/domain/errors"
import { z } from "zod"

const lifecycle = new AccountLifecycleService()

const propsSchema = z
  .object({
    id: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
    /**
     * 認証できるか。suspended は管理上の停止、locked は認証上の保護を表す。Accountの不可逆な終了は
     * statusと直交する `closedAt` で表し、通常の状態遷移から再開できないようにする。
     */
    status: z.enum(["active", "suspended", "locked"]),
    tokenVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    closedAt: z.date().nullable().default(null),
    createdAt: z.date(),
    updatedAt: z.date(),
    /** 主キーを UUID へ移す前の値。Entity の同一性には使わない */
    legacyId: z.string().nullable().optional(),
  })
  .strict()

type Props = z.output<typeof propsSchema>

/**
 * Systemの認証主体。人物・従業員・組織・credential・表示profileは所有しない。
 */
export class AccountEntity {
  readonly id: AccountIdValue["value"]
  readonly status: Props["status"]
  readonly tokenVersion: number
  readonly #closedAtEpochMilliseconds: number | null
  readonly #createdAtEpochMilliseconds: number
  readonly #updatedAtEpochMilliseconds: number

  private constructor(props: Props) {
    this.id = props.id
    this.status = props.status
    this.tokenVersion = props.tokenVersion
    this.#closedAtEpochMilliseconds = props.closedAt?.getTime() ?? null
    this.#createdAtEpochMilliseconds = props.createdAt.getTime()
    this.#updatedAtEpochMilliseconds = props.updatedAt.getTime()
    Object.freeze(this)
  }

  static create(input: unknown): AccountEntity | InvalidAccountError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidAccountError("invalid_shape", parsed.error)
    }

    const rejected = lifecycle.rejection(parsed.data)

    if (rejected !== null) {
      return new InvalidAccountError(rejected)
    }

    return new AccountEntity(parsed.data)
  }

  get createdAt(): Date {
    return new Date(this.#createdAtEpochMilliseconds)
  }

  get closedAt(): Date | null {
    return this.#closedAtEpochMilliseconds === null
      ? null
      : new Date(this.#closedAtEpochMilliseconds)
  }

  get updatedAt(): Date {
    return new Date(this.#updatedAtEpochMilliseconds)
  }

  /** 指定した状態へ移す。停止中のAccountは、認証上の保護を指定しても停止のまま残す。 */
  changeStatus(status: Props["status"], at: Date): AccountEntity | InvalidAccountError {
    if (status === "active") {
      return this.activate(at)
    }

    return status === "suspended" ? this.suspend(at) : this.lock(at)
  }

  activate(at: Date): AccountEntity | InvalidAccountError {
    return this.withStatus("active", at)
  }

  suspend(at: Date): AccountEntity | InvalidAccountError {
    return this.withStatus("suspended", at)
  }

  lock(at: Date): AccountEntity | InvalidAccountError {
    return this.withStatus("locked", at)
  }

  private withStatus(change: Props["status"], at: Date): AccountEntity | InvalidAccountError {
    const decision = lifecycle.decide({
      status: this.status,
      tokenVersion: this.tokenVersion,
      closed: this.#closedAtEpochMilliseconds !== null,
      updatedAtMs: this.#updatedAtEpochMilliseconds,
      change,
      at,
    })

    if (decision === "unchanged") {
      return this
    }

    if (typeof decision === "string") {
      return new InvalidAccountError(decision)
    }

    return AccountEntity.create({
      id: this.id,
      createdAt: this.createdAt,
      closedAt: this.closedAt,
      ...decision,
      updatedAt: at,
    })
  }
}
