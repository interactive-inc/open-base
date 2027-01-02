import { describe, expect, test } from "vitest"
import {
  collectScopeViolations,
  inspectAnswers,
  inspectEntry,
  inspectExclusions,
  inspectScores,
} from "./check-scope"

const scored = (tier: string, universal: number) => ({
  path: "example.md",
  text: `tier: ${tier}\nuniversal: ${universal}\nuse: 3\nvalue: 3\nreplaceable: 1\nleak: 1\naudit: 1\nupkeep: 1\nsource: 1\n`,
})

describe("範囲の判断", () => {
  test("全ての機能文書が判断に結び付いている", () => {
    expect(collectScopeViolations()).toEqual([])
  })

  test("理由の無い対象外と、無い判断を指す対象外を失敗にする", () => {
    const text = [
      "## できること",
      "- 記録する。",
      "## 対象外",
      "- 送る。",
      "- 払う。理由は[[scope/gone|無い]]。",
      "- 決める。理由は[[scope/known|ある]]。",
    ].join("\n")

    expect(inspectExclusions({ path: "example.md", text }, new Set(["known"]))).toEqual([
      "example.md: 理由の無い項目です: - 送る。",
      "example.md: gone という判断はありません",
    ])
  })

  test("点数と合わない区分、範囲の外の点数を失敗にする", () => {
    expect(inspectScores(scored("必須", 3))).toEqual([])
    expect(inspectScores(scored("必須", 2))).toEqual(["example.md: 点数から決まる区分は任意です"])
    expect(inspectScores(scored("必須", 5))).toHaveLength(1)
  })

  test("提案に決めた日を書いた判断と、見直す条件の無い判断を失敗にする", () => {
    const text =
      "status: 候補\nbasis: 提案\ndecided: 2027-01-02\nstopped_by: 無い\nrecommend: 入れる\n\n## 理由\n\n要る。\n"

    expect(inspectEntry({ path: "example.md", text })).toEqual([
      "example.md: 提案は未定、決定は日付を decided に書きます",
      "example.md: 理由と見直す条件を書きます",
    ])
  })

  test("問いで止まった候補と、答えの無い文書を失敗にする", () => {
    const text =
      "status: 候補\nbasis: 提案\ndecided: 未定\nkeep: 事実\ncommon: はい\nstopped_by: 残すか\nrecommend: 入れる\n\n## 理由\n\n要る。\n\n## 見直す条件\n\n無い。\n"

    expect(inspectEntry({ path: "example.md", text })).toEqual([
      "example.md: 止まった問いが無いか、候補なのに止まっています",
    ])
    expect(inspectAnswers({ path: "example.md", text })).toEqual([
      "example.md: 四つの問いの答えがありません: truth",
    ])
  })
})
