---
name: 呼び出しと閲覧の監査を業務のデータベースから分けること
slug: audit-split
kind: データ
status: 候補
basis: 提案
decided: 未定
keep: 仕組み
common: はい
truth: 基盤
stopped_by: 無い
universal: 4
use: 2
value: 3
replaceable: 1
leak: 3
risk: 重大
audit: 4
upkeep: 3
source: 1
recommend: 大きさを見て決める
source_doc: decisions/010-audit-split
---

# 呼び出しと閲覧の監査を業務のデータベースから分けること

## 理由

閲覧の記録は利用の回数で増え、データベースの上限に先に届く可能性がある。大きさは測り始めたので、増え方を見てから決める。

## 見直す条件

警告の大きさに達したか、一年以内に達すると分かったとき。

## 根拠

- [[decisions/010-audit-split]]
