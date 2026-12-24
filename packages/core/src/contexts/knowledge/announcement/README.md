# 社内告知

会社から従業員へのお知らせの版、掲載した日に固定した対象者、対象者の確認、未確認の人に知らせた記録を所有する。個人あての業務の通知と社外への公表は持たない。

## 版と記録

- `announcement_revisions` に告知の版を追記する。下書き（drafted、revised）、掲載（published）、掲載した後の訂正（amended）、取り下げ（withdrawn）を `change` で区別する。理由は省け、書いたときは版に残す。更新はtriggerが拒否する。
- 掲載すると、掲載した日を開始日（`published_on`）にし、その日の対象者（`recipients`）と確認の対象になる本文の版（`content_revision`）を版に固定する。後の版で対象、対象者、確認の要否、開始日を変える書き込みはtriggerも拒否する。
- 掲載した後の訂正は題名、本文、終了日だけを変える。題名か本文を変えると `content_revision` がその版になり、確認をやり直してもらう。終了日だけの訂正は確認の版を変えない。
- `announcement_acknowledgments` は対象者が本文の版を確認した記録。追記だけで、同じ人が同じ版を二度は記録しない。最新の版が掲載中で確認が要り、その人が対象者で、本文の版が最新のときだけtriggerが受け付ける。掲載の期間の判定は会社の暦日を束縛した検査を同じバッチに並べて行う。
- `announcement_reminders` は未確認の人に知らせた記録。知らせた相手と本文の版と、書いたときは理由を残す。
- 告知は全ての版ごと消せる（`.docs/decisions/013-low-value-records-are-loose.md`）。読んだ最新の版を前提にし、確認と知らせた記録を同じバッチで先に消す。ログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。権限は告知の管理（`announcement:write`）。

## 他のcontextとの連携

Companyの公開操作から候補者を読み、Systemに通知を依頼する。通知先は告知の版と確認済みの記録から決める。

- 対象者は `infrastructure/adapters/announcement-audience.adapter.ts` が、Companyの `company-employee-directory` で掲載する日の在籍と主務の組織を、`read-company-account-employee-links` でアカウントとの対応を読み、`domain/services/select-announcement-recipients.service.ts` が選ぶ。読んだ後にCompanyが変われば、主体の準備で作った検査が保存のバッチを取り消す。
- 通知は `infrastructure/adapters/announcement-notification.adapter.ts` が、Systemの `prepare-system-notification` で題名だけの通知を作り、告知と督促のリポジトリが版や記録の追記と同じバッチに並べる。公開の鍵は、掲載と訂正では告知、版、保存の要求の鍵、督促では督促の識別子で決める。消した告知と同じ識別子で掲載し直しても、対象者に届く。

## 閲覧の範囲

`announcement:write` を持つ人はすべての告知と版、対象者ごとの確認を読む。それ以外は自分が対象者の掲載中の告知の最新版だけを読み、対象の指定、対象者の一覧、記録の項目を返さない。対象者でない人の確認は、告知が無いときと同じ404にする。

## 検証

版の遷移、対象者の選び方、確認と未確認の判定は `domain` の隣の単体試験、確認の順序は `application` の型付きの偽物で、Companyからの対象者の解決は `apps/web/src/api/http/knowledge/announcement-audience-directory.d1.test.ts`、保存、権限、閲覧の範囲、通知、trigger は `apps/web/src/routes/knowledge.announcements.d1.test.ts` でローカルD1に対して確かめる。
