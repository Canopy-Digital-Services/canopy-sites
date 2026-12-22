-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "email" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "phone" TEXT;

-- CreateIndex
CREATE INDEX "submissions_formId_createdAt_idx" ON "submissions"("formId", "createdAt");

-- Fill in existing rows as src/lib/submission-contact.ts does for new ones:
-- the first answered question of each type, in the form's order.
UPDATE "submissions" s SET "email" = c.value
FROM (
  SELECT DISTINCT ON (s.id) s.id, lower(btrim(s.data ->> f.name)) AS value
  FROM "submissions" s JOIN "fields" f ON f."formId" = s."formId" AND f.type = 'EMAIL'
  WHERE jsonb_typeof(s.data -> f.name) = 'string'
    AND btrim(s.data ->> f.name) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  ORDER BY s.id, f."order"
) c WHERE c.id = s.id;

UPDATE "submissions" s SET "phone" = c.value
FROM (
  SELECT DISTINCT ON (s.id) s.id, btrim(s.data -> f.name ->> 'number') AS value
  FROM "submissions" s JOIN "fields" f ON f."formId" = s."formId" AND f.type = 'PHONE'
  WHERE btrim(s.data -> f.name ->> 'number') <> ''
  ORDER BY s.id, f."order"
) c WHERE c.id = s.id;

UPDATE "submissions" s SET "name" = c.value
FROM (
  SELECT DISTINCT ON (n.id) n.id, n.value
  FROM (
    SELECT s.id, f."order", (
      SELECT string_agg(
        CASE WHEN p.part = 'middleInitial' AND length(v.value) <= 2 AND right(v.value, 1) <> '.'
          THEN v.value || '.' ELSE v.value END,
        ' ' ORDER BY p.position)
      FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(f.options -> 'parts') = 'array'
          THEN f.options -> 'parts' ELSE '["first", "last"]'::jsonb END
      ) WITH ORDINALITY AS p(part, position),
      LATERAL (SELECT btrim(s.data -> f.name ->> p.part) AS value) v
      WHERE v.value <> ''
    ) AS value
    FROM "submissions" s JOIN "fields" f ON f."formId" = s."formId" AND f.type = 'NAME'
  ) n
  WHERE n.value IS NOT NULL
  ORDER BY n.id, n."order"
) c WHERE c.id = s.id;
