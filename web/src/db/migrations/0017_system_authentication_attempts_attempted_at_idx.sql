-- ログインの試行の記録を、試行の時刻だけで古い順に少しずつ消すための索引。
-- 今の索引は識別子と時刻、接続元と時刻の 2 つで、識別子も接続元も変えた試行の古い行を時刻で探すと表全体を読んでいた。
-- 索引を足すだけで、行は変えない。既にある DB では何もしない。
CREATE INDEX IF NOT EXISTS system_authentication_attempts_attempted_at_idx
  ON system_authentication_attempts (attempted_at);
