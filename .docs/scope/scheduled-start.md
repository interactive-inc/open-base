---
name: 決まった時刻に動く処理
slug: scheduled-start
kind: 方針
status: 持たない
basis: 採用した判断
decided: 2026-12-31
source_doc: decisions/019-no-one-time-migration-or-unused-foundation
---

# 決まった時刻に動く処理

## 理由

いつ何を動かすかは配備と運用で変わる。基盤は、何度呼んでも同じ結果になる操作を持ち、起動は導入先が行う。基盤自身の保守に要る定期処理は例外とする。

## 見直す条件

基盤の中だけで完結し、全ての会社で同じ時刻でよい処理が出たとき。

## 根拠

- [[decisions/019-no-one-time-migration-or-unused-foundation]]
