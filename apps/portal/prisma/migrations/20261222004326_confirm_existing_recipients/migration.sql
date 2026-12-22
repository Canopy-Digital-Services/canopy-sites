-- The addresses forms already send to have been getting mail, so they need no
-- link: from here on only a new address confirms itself.
INSERT INTO "notify_addresses" ("id", "accountId", "email", "confirmedAt")
SELECT gen_random_uuid()::text, "accountId", "email", CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT f."accountId", lower(trim(e)) AS "email"
  FROM "forms" f, unnest(f."notifyEmails") AS e
  WHERE trim(e) <> ''
) AS recipients
ON CONFLICT DO NOTHING;
