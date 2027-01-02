import type { ApplicationError } from "@open-base/core/lib/errors"

type Notice = Readonly<{
  reporter: string
  feedbackId: string
  change: "replied" | "closed" | "reopened"
  version: string | number
}>

/**
 * 報告した人への通知を、報告の変更と同じバッチに並べる文にする。宛先の資格と届け方は導入先ごとに違うので、入口が渡す。
 * 知らせない導入先は空の配列を返す。
 */
export type PrepareFeedbackNotice = (
  notice: Notice,
) => Promise<ReadonlyArray<D1PreparedStatement> | ApplicationError>
