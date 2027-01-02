import { expect, test } from "vitest"
import { AppChangeValue } from "@open-base/core/collection/collection/domain/values/app-change.value"

const common = { appId: "library", commandId: "command-1", reason: "Record" }

test("冪等キーの照合に使う入力は、送る順番によらず同じ文字列になる", () => {
  const target = { version: 1, collectionId: "loans", recordId: "l1", action: "create" }

  const first = AppChangeValue.parse({ values: { n: 3, b: ["b1"] }, ...common, ...target })

  const second = AppChangeValue.parse({ ...target, ...common, values: { b: ["b1"], n: 3 } })

  expect(JSON.stringify(first?.toRecord())).toBe(
    '{"appId":"library","commandId":"command-1","reason":"Record","version":1,"collectionId":"loans","recordId":"l1","action":"create","values":[["b",["b1"]],["n",3]]}',
  )
  expect(JSON.stringify(second?.toRecord())).toBe(JSON.stringify(first?.toRecord()))
})

test("移行の手順は、保存済みの照合の値と同じ順番で並べる", () => {
  const change = AppChangeValue.parse({
    ...common,
    action: "publish",
    version: 2,
    expectedPublishedVersion: 1,
    migration: {
      confirmAccessChange: true,
      overrides: [{ values: { k: 1 }, revision: 2, recordId: "l1", collectionId: "loans" }],
      defaults: { loans: { k: 9 } },
      expectedSequence: 8,
    },
  })

  expect(JSON.stringify(change?.toRecord())).toBe(
    '{"appId":"library","commandId":"command-1","reason":"Record","action":"publish","version":2,"migration":{"expectedSequence":8,"defaults":{"loans":{"k":9}},"overrides":[{"collectionId":"loans","recordId":"l1","revision":2,"values":{"k":1}}],"confirmAccessChange":true},"expectedPublishedVersion":1}',
  )
})
