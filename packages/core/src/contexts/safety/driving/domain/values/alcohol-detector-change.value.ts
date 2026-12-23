import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  label: string
  home_base: string
  status: "in_use" | "retired"
  reason: string | null
}>

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

const schema = z.strictObject({
  id,
  expected_revision: revision,
  label: text(100),
  home_base: text(200),
  status: z.enum(["in_use", "retired"]),
  reason: text(1000).nullable(),
})

/**
 * アルコール検知器の版。管理のための名前と置き場所を持ち、製造者や型式は導入先が `label` に書く。使わなくなった
 * 検知器は `retired` の版で残し、それより後の版を足さない。
 */
export class AlcoholDetectorChangeValue {
  readonly id
  readonly expected_revision
  readonly label
  readonly home_base
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.label = value.label
    this.home_base = value.home_base
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
