---
name: 不正アクセスの分析、通知、遮断
slug: security-monitoring
kind: 方針
status: 持たない
basis: 保守者の委任によりClaudeが決定
decided: 2027-01-03
keep: 合わない
common: はい
truth: 外
stopped_by: 残すか
source_doc: decisions/044-product-independent-interfaces
---

# 不正アクセスの分析、通知、遮断

## 理由

基盤は組み込んで使うので、全ての入口を見ていない。認証、通信、端末のログを一か所で見られるのは、アプリを動かす導入先だけ。何を異常とするか、誰に知らせるか、何を止めるかも、利用者の数と使う製品で変わる。

基盤は材料までを受け持つ。拒否と失敗の記録、消せない監査、試行の回数の制限、アカウントとセッションの停止を持つ。

## 見直す条件

導入先が異常を調べるときに、基盤の記録だけでは足りないとき。足りない記録を候補にする。

## 根拠

- [[decisions/044-product-independent-interfaces]]
