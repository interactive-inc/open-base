import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Props = Readonly<{
  name: string
  kana?: string | null | undefined
  aliases?: string[] | undefined
  links: { kind: string; id: string }[]
  reason?: string | undefined
}>

/**
 * 外部リンクで人物を探し、無ければ作る登録。渡した外部リンクのどれかを最新の版に持つ人物があれば、足りない外部リンクと、
 * 渡した氏名を含む別名を足す。氏名、読み、状態は変えない。照合は外部リンクの種類と ID の完全一致だけで、氏名の一致では
 * 照合しない。メールアドレスは種類 `email` の外部リンクとして明示的に渡したときだけ照合に使い、連絡先の記録とは
 * 突き合わせない。
 */
export class PersonRegistrationValue {
  readonly name: string
  readonly kana: string | null
  readonly aliases: string[]
  readonly links: { kind: string; id: string }[]
  readonly reason: string | undefined

  constructor(props: Props) {
    this.name = props.name.trim()
    this.kana = props.kana?.trim() ?? null
    this.aliases = (props.aliases ?? []).map((alias) => alias.trim())

    this.links = props.links.map((link) => ({
      kind: link.kind,
      id: link.kind === "email" ? link.id.trim().toLowerCase() : link.id.trim(),
    }))

    this.reason = props.reason?.trim()
    Object.freeze(this)
  }

  /** 依頼の要約。受付に残し、同じ冪等キーの再送が同じ依頼かを照合する。項目の並びを変えると保存済みの要約と合わなくなる。 */
  digest() {
    return toSha256Hex(JSON.stringify(this))
  }
}
