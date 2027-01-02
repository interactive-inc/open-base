---
name: 依頼と実行
slug: work
kind: 支援
contexts: work/task, work/routine
status: 目標
---

# 依頼と実行

人やAIへの頼みごとと、繰り返す業務の実行を持つ。

- 決める人: 頼む人と、引き受けた人。
- 一緒に守ること: 成果は、承認するまで完了にならない。
- 外へ渡すもの: 依頼の状態と、実行の記録。定型業務の担当の最終応答と訂正後の件数。作業の実行枠を取得、延長、解除できる条件。
- この境界の言葉: 依頼、成果の承認、実行の記録。意味は[[glossary|用語集]]の「依頼と実行」にある。

## 機能

- [[tasks|作業依頼]]（必須）
- [[work-execution|AI業務実行台帳]]（任意）

## コード

集約は `work/task`、`work/routine`。

- 直接使う境界: [[boundaries/access|認証と権限]]、[[boundaries/approval|承認]]、[[boundaries/attachment|添付]]。
- 直接使われる境界: 無い。
