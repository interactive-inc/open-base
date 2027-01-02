---
name: 送金と引き落とし
slug: money-transfer
kind: データ
status: 持たない
basis: 採用した判断
decided: 2026-12-31
universal: 4
use: 3
value: 3
replaceable: 4
leak: 4
risk: 重大
audit: 4
upkeep: 3
source: 4
source_doc: decisions/002-accounting-in-scope
---

# 送金と引き落とし

## 理由

お金を動かすのは銀行との連携で、データベースと業務の決まりの外にある。払う根拠と払った事実は持つ。

銀行の製品で必ず行えるので、基盤が持たなくても仕事は止まらない。誤って送ったお金は取り消しの記録では戻らない。

## 見直す条件

範囲に外部との連携を含めると決めたとき。

## 根拠

- [[decisions/002-accounting-in-scope]]
