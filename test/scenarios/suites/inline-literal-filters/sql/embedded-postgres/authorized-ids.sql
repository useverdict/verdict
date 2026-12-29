SELECT DISTINCT
  "s2"."document_id" AS "value"
FROM
  "public"."project_roles" AS "s1"
  CROSS JOIN "public"."project_documents" AS "s2"
WHERE
  "s1"."actor_id" IS NOT NULL
  AND "s1"."role" IS NOT NULL
  AND "s1"."project_id" IS NOT NULL
  AND "s2"."document_id" IS NOT NULL
  AND "s2"."project_id" IS NOT NULL
  AND "s2"."project_id" COLLATE "C" = "s1"."project_id"
  AND "s1"."role" COLLATE "C" IN ('admin'::text, 'editor'::text)
  AND "s1"."actor_id" COLLATE "C" = $1::text
  AND 'edit' COLLATE "C" = 'edit'
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
