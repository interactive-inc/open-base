import { z } from "zod"

type Props = Readonly<{ type: string; id: string }>

const schema = z.strictObject({
  type: z.string().regex(/^[a-z_]+$/),
  id: z.uuid().lowercase(),
})

/**
 * ファイルが付いている記録。どの種類の記録に付けられるかは、記録の有無と権限を確かめる入口が決めるので、ここでは種類の文字の
 * 形だけを確かめる。
 */
export class FileLinkValue {
  readonly type
  readonly id

  constructor(props: Props) {
    const value = schema.parse(props)

    this.type = value.type
    this.id = value.id
    Object.freeze(this)
  }

  /** 同じ記録か。 */
  equals(other: FileLinkValue) {
    return this.type === other.type && this.id === other.id
  }
}
