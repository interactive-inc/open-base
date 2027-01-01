# 規程と労使協定

就業規則などの社内規程と、時間外・休日労働の協定などの労使協定の版、周知や届出などの手続きの記録、従業員の確認を所有する。規程の内容の審査、手続きが法令に足りるかの判定、届出そのものは持たない。

## 版と記録

- `regulation_revisions` に規程の版を追記する。下書き（drafted）、承認を受けた確定（established）、一度も確定していない規程の取消（cancelled）を `change` で区別し、状態（`status`）、最後の下書きを記録した人（`drafted_by`）、確定の版の通し番号（`version`）、最後に確定した版（`established`）をドメインが導いて版に持つ。
- 種類は就業規則（`work_rules`）、その他の規程（`rule`）、時間外・休日労働の協定（`overtime_agreement`）、その他の協定（`agreement`）で、最初の版から変えない。上限の値（`limits`）と更新の担当者（`renewal`）は協定だけが持ち、時間外・休日労働の協定は終了日を必須にする。
- 確定は直前の下書きの版の内容を変えない。改定は確定した規程に改定の要点（`amendment_summary`）を持つ下書きを足し、施行日を前の確定の版の施行日より後にする。確定するまで前の確定の版が `established` に残る。
- 原本は前の版に無いものだけを、Systemの添付の内容のハッシュと名前で確かめて版の追記と同じバッチで紐付ける。同じ添付を別の内容で指す版は拒否する。
- `regulation_events` は手続きの記録。周知（notified、方法、日付、任意の対象者）と届出（filed）は確定の版に、意見の聴取（consulted）は下書きの版にも記録できる。更新の担当者に知らせた記録（reminded）は最後に確定した協定の版の担当者あてで、終了日の `notice_days` 日前から終了日までだけ足せる。誤った記録は取消（retracted）を理由とともに足し、元の記録は消さない。
- 届出と意見の聴取の原本も、手続きの記録と同じバッチで添付に結ぶ。規程の参照権限でのみ読め、周知の対象に入れない。
- `regulation_acknowledgments` は従業員が確定の版を確認した記録。取り消していない周知の記録がある確定の版だけを、同じ人が同じ版を一度だけ記録する。
- 種類の固定、下書きからの確定と取消、`established` の引き継ぎ、施行日の順序、上限の値と原本の重複、手続きの記録が指せる版、確認が指せる版は、ドメインとtriggerの両方で確かめる。三つの表の更新と削除もtriggerが拒否する。

## 有効な版

`interface/queries/read-effective-regulations` が、ある日に有効な確定の版を規程ごとに一つ選ぶ。有効な版が複数あれば施行日の最も遅い版を当て、その日までの取り消していない周知の記録が無ければ前の版に戻さず `withheld` に分けて渡さない。`SelectEffectiveRegulationsService` の `selectEffectiveRegulations` が適用する版を選ぶ。他のcontextは結果の規程の識別子、版、通し番号を自分の記録に残す。

## 承認

`RegulationEntity` の `approvalPayload` が申請の本文を作り、ユースケースがSystemの `ApprovedSubmission` で、下書きの版を記録した人以外の承認を保存の前に確かめる。確かめられなければ `regulation_approval_unavailable`、合わなければ `regulation_approval_invalid` で断る。手続きの値は `REGULATION_APPROVAL_PROCEDURE` をルートが渡す。

## 他のcontextとの連携

規程のユースケースは、更新の担当者の在籍と承認を、CompanyとSystemの公開クラスを直接呼んで保存の前に確かめる。原本の照合は `RegulationAttachmentAdapter`、更新の通知の宛先と内容は `RegulationRenewalAdapter` が作り、それぞれの文は保存するRepositoryの中でだけ使う。

- 更新の担当者の在籍はCompanyの `company-employee-directory`、アカウントとの対応は `read-company-account-employee-links` で今日の状態を読む。
- 原本はSystemの `system-attachment-evidence` で照合し、紐付ける文を版の追記と同じバッチに並べる。開く時は `interface/queries/read-regulation-document` が、読んでよい版か（`regulation:read` の無い人には `RegulationEntity` の `isNoticed`）と、版が指す原本かを確かめ、Systemの `read-linked-attachment` が監査を残してから返す。
- 担当者への通知はSystemの `prepare-system-notification` で題名だけを送り、手続きの記録と同じバッチに並べる。通知の題名は制御文字を受け付けないので、規程の題名の改行やタブは空白に替える。
- 社内告知は使わない。周知の方法と日付はこのcontextが記録する。

## 検証

版の遷移と承認、手続きの記録の可否、有効な版の選び方は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、権限、承認、周知の無い版の扱い、手続きの記録、通知、確認、原本、triggerは `apps/web/src/routes/governance.regulations.d1.test.ts` でローカルD1に対して確かめる。
