import { z } from "zod"

const schema = z
  .strictObject({
    connector_id: z.uuid(),
    connector_revision: z.number().int().positive(),
    record_revision: z.number().int().positive(),
  })
  .nullable()

type Props = Readonly<{
  /** 外部台帳で確かめたときの接続先と記録の版。このアプリの台帳なら null。 */
  external: Readonly<{
    connector_id: string
    connector_revision: number
    record_revision: number
  }> | null
}>

/** 案件が指す顧客や商品を確かめた台帳。このアプリの台帳か、登録した接続先の外部台帳のどちらか。 */
export class ProjectReferenceSourceValue {
  readonly external

  constructor(props: Props) {
    this.external = schema.parse(props.external)
    Object.freeze(this)
  }

  get isLocal() {
    return this.external === null
  }
}
