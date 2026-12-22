import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  kind: "skill" | "qualification" | "training"
  action: "record" | "amend" | "withdraw" | "enroll" | "complete"
  on: string
  expires_on: string | null
  evidence: string | null
  level: number | null
  reason?: string | undefined
}>

export class DevelopmentChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly kind
  readonly action
  readonly on
  readonly expires_on
  readonly evidence
  readonly level
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = DevelopmentChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.kind = value.kind
    this.action = value.action
    this.on = value.on
    this.expires_on = value.expires_on
    this.evidence = value.evidence
    this.level = value.level

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  private static readonly label = z.string().trim().min(1).max(200)

  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(500).optional(),
      name: DevelopmentChangeValue.label,
      kind: z.enum(["skill", "qualification", "training"]),
      action: z.enum(["record", "enroll", "complete", "amend", "withdraw"]),
      on: z.iso.date(),
      expires_on: z.iso.date().nullable(),
      evidence: DevelopmentChangeValue.label.nullable(),
      level: z.number().int().min(1).max(5).nullable(),
    })
    .refine(
      (c) =>
        (!c.expires_on || c.on < c.expires_on) &&
        (c.kind === "qualification" || !c.expires_on) &&
        (c.kind === "skill") === (c.level !== null) &&
        (c.kind !== "qualification" || !!c.evidence),
    )
}
