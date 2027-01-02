---
name: 手元のセッションでは見分けられないこと
slug: session-limit
kind: 方針
status: 持たない
basis: 採用した判断
decided: 2026-12-31
keep: 仕組み
common: はい
truth: 基盤
stopped_by: 無い
source_doc: features/system/ai-authority
---

# 手元のセッションでは見分けられないこと

## 理由

範囲の選択ではなく、今の認証の限界。手元の道具が本人のセッションを使うと、要求だけでは人の操作と区別できない。人に限る操作は、経路で分けられる範囲で守る。

## 見直す条件

手元の道具にも専用の資格を必ず求める形にしたとき。

## 根拠

- [[features/system/ai-authority]]
