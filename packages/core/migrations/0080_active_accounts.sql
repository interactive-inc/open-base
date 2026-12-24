-- 今も有効なアカウントを一つのviewから読めるようにする。kind は主体の種類で、主体の無いアカウントは null になる。
-- created_at はアカウントと主体のうち後に作られた時刻で、判断より前からいる人かを確かめるのに使う。別のアカウントの表を持つ
-- 導入先は、同じ名前と列のviewを自分の表の上に作れば、承認の表をそのまま使える。
CREATE VIEW system_active_accounts AS
SELECT
  account.id AS account_id,
  principal.kind AS kind,
  max(account.created_at, coalesce(principal.created_at, account.created_at)) AS created_at
FROM system_accounts AS account
LEFT JOIN system_principals AS principal ON principal.account_id = account.id
WHERE account.status = 'active' AND account.closed_at IS NULL;
--> statement-breakpoint
-- 判断の候補と判断する人が、今も有効な人であることを、同じviewから確かめる。断る条件は変わらない。
DROP TRIGGER system_decision_candidate_requires_human;
--> statement-breakpoint
CREATE TRIGGER system_decision_candidate_requires_human
BEFORE INSERT ON system_decision_task_candidates
WHEN NOT EXISTS (
  SELECT 1 FROM system_active_accounts
  WHERE account_id = NEW.candidate_account_id AND kind = 'human' AND created_at <= NEW.resolved_at
)
BEGIN
  SELECT RAISE(ABORT, 'system_decision_candidate_requires_human');
END;
--> statement-breakpoint
DROP TRIGGER system_attestation_requires_human;
--> statement-breakpoint
CREATE TRIGGER system_attestation_requires_human
BEFORE INSERT ON system_human_attestations
WHEN NOT EXISTS (
  SELECT 1 FROM system_active_accounts
  WHERE account_id = NEW.actor_account_id AND kind = 'human' AND created_at <= NEW.decided_at
) OR NOT EXISTS (
  SELECT 1 FROM system_active_accounts
  WHERE account_id = NEW.represented_account_id AND kind = 'human' AND created_at <= NEW.decided_at
)
BEGIN
  SELECT RAISE(ABORT, 'system_attestation_requires_human');
END;
