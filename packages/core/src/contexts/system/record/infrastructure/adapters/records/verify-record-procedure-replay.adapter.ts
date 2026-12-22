import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  assertions: ReadonlyArray<D1PreparedStatement>
}>

/** 再送を受理する直前に、現在の資格と判断対象の検査をまとめて実行する。 */
export class VerifyRecordProcedureReplayAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<true | Error> {
    if (props.assertions.length === 0) {
      return new Error("record procedure replay requires current assertions")
    }

    try {
      const verified = await this.c.env.DB.batch([...props.assertions])

      if (
        verified.length !== props.assertions.length ||
        verified.some((result) => !result.success)
      ) {
        return new Error("record procedure replay assertions failed")
      }

      return true
    } catch (cause) {
      return new Error("record procedure replay assertions failed", { cause })
    }
  }
}
