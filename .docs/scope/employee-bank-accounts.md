---
name: 従業員に払う口座
slug: employee-bank-accounts
kind: データ
status: 持たない
basis: 保守者の委任によりClaudeが決定
decided: 2027-01-02
keep: 事実
common: はい
truth: 外
stopped_by: 正本はどこか
universal: 3
use: 2
value: 2
replaceable: 4
leak: 4
risk: 高
audit: 4
upkeep: 1
source: 2
source_doc: features/external/bank-accounts
---

# 従業員に払う口座

## 理由

給与と精算の振込は外の製品が行い、正本の口座もそこにある。基盤の中に、照らす相手も読む場面も無いので、写しを持たない。

## 見直す条件

立替の精算の振込先を、基盤で選ぶ場面が出たとき。

## 根拠

- [[features/external/bank-accounts]]
