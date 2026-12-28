import { InvalidApplicationError } from "@open-base/core/system/authorization/domain/errors"
import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"
import { z } from "zod"

const permissionSchema = z
  .object({
    key: permissionKeySchema,
    description: z.string().trim().min(1).max(200),
    retired: z.boolean(),
  })
  .strict()

const propsSchema = z
  .object({
    id: z.uuid().lowercase(),
    key: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/u),
    name: z.string().trim().min(1).max(100),
    permissions: z.array(permissionSchema).max(500),
    revision: z.number().int().min(1),
    createdAt: z.date(),
    updatedAt: z.date(),
  })
  .strict()

type Props = z.output<typeof propsSchema>

type Revision = Readonly<{
  name: string
  permissions: ReadonlyArray<Readonly<{ key: string; description: string }>>
  at: Date
}>

/**
 * 別に配備したアプリと、そのアプリが使う権限の名前。権限の意味はアプリが決め、ここでは解釈しない。
 * 権限の名前は `app:<アプリのkey>:` で始める。業務の権限はこの形を使わないので、名前が重ならない。
 */
export class ApplicationEntity {
  readonly id: string
  readonly key: string
  readonly name: string
  readonly permissions: ReadonlyArray<Props["permissions"][number]>
  readonly revision: number
  readonly #createdAtEpochMilliseconds: number
  readonly #updatedAtEpochMilliseconds: number

  private constructor(props: Props) {
    this.id = props.id
    this.key = props.key
    this.name = props.name

    this.permissions = Object.freeze(
      [...props.permissions].sort((left, right) => (left.key < right.key ? -1 : 1)),
    )

    this.revision = props.revision
    this.#createdAtEpochMilliseconds = props.createdAt.getTime()
    this.#updatedAtEpochMilliseconds = props.updatedAt.getTime()
    Object.freeze(this)
  }

  static create(input: unknown): ApplicationEntity | InvalidApplicationError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidApplicationError("invalid_shape", parsed.error)
    }

    if (parsed.data.updatedAt.getTime() < parsed.data.createdAt.getTime()) {
      return new InvalidApplicationError("update_before_creation")
    }

    const keys = parsed.data.permissions.map((permission) => permission.key)

    if (new Set(keys).size !== keys.length) {
      return new InvalidApplicationError("duplicate_permissions")
    }

    if (keys.some((key) => !key.startsWith(`app:${parsed.data.key}:`))) {
      return new InvalidApplicationError("foreign_permission")
    }

    return new ApplicationEntity(parsed.data)
  }

  get createdAt(): Date {
    return new Date(this.#createdAtEpochMilliseconds)
  }

  get updatedAt(): Date {
    return new Date(this.#updatedAtEpochMilliseconds)
  }

  /** 渡さなかった権限は、ロールが指していることがあるので消さず、新しく付けられない状態にする。 */
  revise(revision: Revision): ApplicationEntity | InvalidApplicationError {
    if (revision.at.getTime() < this.#updatedAtEpochMilliseconds) {
      return new InvalidApplicationError("update_before_last_update")
    }

    const kept = new Set(revision.permissions.map((permission) => permission.key))

    return ApplicationEntity.create({
      id: this.id,
      key: this.key,
      name: revision.name,
      permissions: [
        ...revision.permissions.map((permission) => ({ ...permission, retired: false })),
        ...this.permissions
          .filter((permission) => !kept.has(permission.key))
          .map((permission) => ({ ...permission, retired: true })),
      ],
      revision: this.revision + 1,
      createdAt: this.createdAt,
      updatedAt: revision.at,
    })
  }
}
