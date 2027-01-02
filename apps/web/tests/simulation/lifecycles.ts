import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const columns = { 制作: 4, 卸: 5, 保守: 6 } as const

/**
 * 筋書きを始める月。権限の期限は実時計とも比べられるので、会社の時計は実時計より先に置く。この月が近づいたら先へ延ばす。
 */
export const START = "2030-04"

/** 文書の表から、その会社が通ると書いた段階を読む。文書と筋書きが別々に古くならないようにする。 */
export function documentedStages(company: keyof typeof columns) {
  const source = readFileSync(
    resolve(import.meta.dirname, "../../../../.docs/lifecycles.md"),
    "utf8",
  )

  return source
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .filter((cells) => cells[columns[company]] === "○")
    .map((cells) => cells[1]!.replaceAll("`", ""))
    .toSorted()
}
