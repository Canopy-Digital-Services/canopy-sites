-- The bell now counts unread submissions (status NEW, not spam) in place of
-- the counter on a NEW_SUBMISSION notification row. Opening a submission
-- never marked it read before, so many old submissions are still NEW that
-- nobody thinks of as unread. Keep the bell showing what it showed: for each
-- form, the newest submissions its counter still held stay NEW, and every
-- older NEW one becomes READ. Then the counter rows go; nothing reads them.
WITH ranked AS (
  SELECT
    s.id,
    row_number() OVER (PARTITION BY s."formId" ORDER BY s."createdAt" DESC) AS rn,
    COALESCE(n.count, 0) AS keep
  FROM "submissions" s
  JOIN "forms" f ON f.id = s."formId"
  LEFT JOIN "notifications" n
    ON n."formId" = s."formId"
   AND n."accountId" = f."accountId"
   AND n.type = 'NEW_SUBMISSION'
  WHERE s.status = 'NEW' AND NOT s."isSpam"
)
UPDATE "submissions" AS s
SET status = 'READ'
FROM ranked
WHERE s.id = ranked.id AND ranked.rn > ranked.keep;

DELETE FROM "notifications" WHERE type = 'NEW_SUBMISSION';
