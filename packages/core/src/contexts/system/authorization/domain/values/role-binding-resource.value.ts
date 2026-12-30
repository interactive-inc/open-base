import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"
import { z } from "zod"

const schema = z
  .object({
    type: permissionKeySchema,
    id: z.string().min(1).max(255),
  })
  .strict()

type Props = Readonly<{ type: string; id: string }>

/** 権限の範囲を絞る対象。種類と識別子はどちらも利用側の業務が決め、Systemは意味を知らない。 */
export class RoleBindingResourceValue {
  readonly type
  readonly id

  constructor(props: Props) {
    this.type = props.type
    this.id = props.id
    Object.freeze(this)
  }

  /** 保存する対象と、認可を求める要求の対象は、形を確かめてから組み立てる。 */
  static create(input: unknown): RoleBindingResourceValue | Error {
    const parsed = schema.safeParse(input)

    return parsed.success ? new RoleBindingResourceValue(parsed.data) : parsed.error
  }

  /** 種類と識別子を衝突しない一つの文字列にする。範囲ごとの権限の表を引く鍵に使う。 */
  static scopeKeyFor(resource: Props): string {
    return JSON.stringify([resource.type, resource.id])
  }

  get scopeKey(): string {
    return RoleBindingResourceValue.scopeKeyFor(this)
  }

  /** 大文字小文字も含めて完全に一致する対象か。 */
  equals(other: Props): boolean {
    return this.type === other.type && this.id === other.id
  }
}
