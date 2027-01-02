---
name: 添付
slug: attachment
kind: 汎用
contexts: system/attachment
status: 目標
---

# 添付

ファイルの本体と、証拠として消してはいけない指定を持つ。

- 決める人: 付ける業務。
- 一緒に守ること: 本体の内容と要約の値が一致する。保全した添付は消せない。
- 外へ渡すもの: 添付の識別子と、内容の要約の値。
- この境界の言葉: 本体、付け先、保全。意味は[[glossary|用語集]]の「添付」にある。

## 機能

- [[features/system/audit|監査と証跡]]（必須）

## 今のコード

集約は `system/attachment` に分かれている。

- 直接使う境界: [[boundaries/access|認証と権限]]、[[boundaries/approval|承認]]、[[boundaries/audit|監査]]。
- 直接使われる境界: 全ての境界から使ってよい。今は14の境界が使う。

## 直すこと

- 添付が、認証と権限の保存の文を直接借りている。公開の操作に替える。
