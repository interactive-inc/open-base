---
name: 従業員に払う口座
slug: employee-bank-accounts
kind: データ
status: 候補
basis: 提案
decided: 未定
universal: 3
use: 2
value: 2
replaceable: 4
leak: 4
risk: 高
audit: 4
upkeep: 1
source: 2
recommend: 入れない
source_doc: features/external/bank-accounts
---

# 従業員に払う口座

## 理由

給与と精算の振込は外の製品が行い、そこに口座がある。基盤に写しても、読む場面が無いまま漏えいの影響が増える。

## 見直す条件

立替の精算の振込先を、基盤で選ぶ場面が出たとき。

## 根拠

- [[features/external/bank-accounts]]
