SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

SELECT DISTINCT
  'identity:Document' AS "t0_tag",
  "a1"."v0" AS "t0_value"
FROM
  unnest($2::text[]) AS "a1" ("v0")
  CROSS JOIN "public"."project_roles" AS "rel_role_2"
  JOIN "public"."project_documents" AS "rel_belongs_to_3" ON "rel_belongs_to_3"."document_id" COLLATE "C" = "a1"."v0"
  AND "rel_belongs_to_3"."project_id" COLLATE "C" = "rel_role_2"."project_id"
WHERE
  "rel_role_2"."role" IS NOT NULL
  AND "rel_role_2"."actor_id" COLLATE "C" = $1::text
  AND (
    "rel_role_2"."role" = 'admin'
    OR "rel_role_2"."role" = 'editor'
  )
-- Parameters: ["alice","{\"first\",\"second\",\"third\"}"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
