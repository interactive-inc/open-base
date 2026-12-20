# 社内告知

会社から従業員へのお知らせの版、掲載した日に固定した対象者、対象者の確認、未確認の人に知らせた記録を所有する。個人あての業務の通知と社外への公表は持たない。

## 版と記録

- `announcement_revisions` に告知の版を追記する。下書き（drafted、revised）、掲載（published）、掲載した後の訂正（amended）、取り下げ（withdrawn）を `change` で区別する。理由は省け、書いたときは版に残す。更新はtriggerが拒否する。
- 掲載すると、掲載した日を開始日（`published_on`）にし、その日の対象者（`recipients`）と確認の対象になる本文の版（`content_revision`）を版に固定する。後の版で対象、対象者、確認の要否、開始日を変える書き込みはtriggerも拒否する。
- 掲載した後の訂正は題名、本文、終了日だけを変える。題名か本文を変えると `content_revision` がその版になり、確認をやり直してもらう。終了日だけの訂正は確認の版を変えない。
- `announcement_acknowledgments` は対象者が本文の版を確認した記録。追記だけで、同じ人が同じ版を二度は記録しない。最新の版が掲載中で確認が要り、その人が対象者で、本文の版が最新のときだけtriggerが受け付ける。掲載の期間の判定は会社の暦日を束縛した検査を同じバッチに並べて行う。
- `announcement_reminders` は未確認の人に知らせた記録。知らせた相手と本文の版と、書いたときは理由を残す。
- 告知は全ての版ごと消せる（`.docs/decisions/013-low-value-records-are-loose.md`）。読んだ最新の版を前提にし、確認と知らせた記録を同じバッチで先に消して、消したことを監査に残す。権限は告知の管理（`announcement:write`）。

## 他のcontextとの連携

業務context同士は直接依存せず、SystemとCompanyへの依存も合成側（`apps/web/src/api/http/prepare-announcement-actor.ts`）が持つ。applicationは `AnnouncementPreparation` と `ReminderPreparation` で受け取る。

- 対象者は `apps/web/src/api/http/prepare-announcement-audience.ts` が、Companyの `open-company-employee-directory` で掲載する日の在籍と主務の組織を、`open-company-account-employee-links-read` でアカウントとの対応を読み、`domain/policies/select-announcement-recipients.policy.ts` が選ぶ。読んだ後にCompanyが変われば、主体の準備で作った検査が保存のバッチを取り消す。
- 通知は `apps/web/src/api/http/prepare-announcement-notifications.ts` が、Systemの `prepare-system-notification-publication-batch` で題名だけの通知を作り、版や記録の追記と同じバッチに並べる。公開の鍵で同じ版の通知を一度にする。

## 閲覧の範囲

`announcement:write` を持つ人はすべての告知と版、対象者ごとの確認を読む。それ以外は自分が対象者の掲載中の告知の最新版だけを読み、対象の指定、対象者の一覧、記録の項目を返さない。対象者でない人の確認は、告知が無いときと同じ404にする。

## 検証

版の遷移、対象者の選び方、確認と未確認の判定は `domain` の隣の単体試験、確認の順序と同じバッチに並べる文は `application` の型付きの偽物で、Companyからの対象者の解決は `apps/web/src/api/http/prepare-announcement-audience.d1.test.ts`、保存、権限、閲覧の範囲、通知、trigger は `apps/web/src/routes/knowledge.announcements.d1.test.ts` でローカルD1に対して確かめる。
