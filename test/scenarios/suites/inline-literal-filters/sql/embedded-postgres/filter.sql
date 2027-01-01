SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

SELECT DISTINCT
  'identity:Document' AS "t0_tag",
  "rel_belongs_to_2"."document_id" AS "t0_value"
FROM
  "public"."project_roles" AS "rel_role_1"
  JOIN "public"."project_documents" AS "rel_belongs_to_2" ON "rel_belongs_to_2"."project_id" COLLATE "C" = "rel_role_1"."project_id"
  JOIN unnest($2::text[]) AS "a3" ("v0") ON "a3"."v0" COLLATE "C" = "rel_belongs_to_2"."document_id"
WHERE
  "rel_role_1"."role" IS NOT NULL
  AND "rel_role_1"."actor_id" COLLATE "C" = $1::text
  AND "rel_role_1"."role" COLLATE "C" IN ('admin'::text, 'editor'::text)
-- Parameters: ["alice","{\"first\",\"second\",\"third\"}"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
