import { z } from "zod"

const targetSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(1).max(2147483647),
})

/** 最新版が一致するときだけ削除できる台帳の識別子と版の組。 */
export class RevisionToDelete {
  readonly id: string
  readonly expected_revision: number

  constructor(input: Readonly<{ id: string; expected_revision: number }>) {
    const target = targetSchema.parse(input)

    this.id = target.id
    this.expected_revision = target.expected_revision
    Object.freeze(this)
  }
}
