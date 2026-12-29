SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

SELECT DISTINCT
  *
FROM
  (
    SELECT DISTINCT
      'identity:Document' AS "t0_tag",
      "a1"."v0" AS "t0_value"
    FROM
      unnest($1::text[]) AS "a1" ("v0")
      CROSS JOIN unnest($1::text[]) AS "a2" ("v0")
      CROSS JOIN unnest($1::text[]) AS "a3" ("v0")
      CROSS JOIN "public"."project_roles" AS "s4"
      CROSS JOIN "public"."project_documents" AS "s5"
    WHERE
      "s4"."actor_id" IS NOT NULL
      AND "s4"."role" IS NOT NULL
      AND "s4"."project_id" IS NOT NULL
      AND "s5"."document_id" IS NOT NULL
      AND "s5"."project_id" IS NOT NULL
      AND "s5"."project_id" COLLATE "C" = "s4"."project_id"
      AND "s4"."role" COLLATE "C" IN ('admin'::text, 'editor'::text)
      AND "s5"."document_id" COLLATE "C" = "a3"."v0"
      AND "a3"."v0" COLLATE "C" = "a2"."v0"
      AND "a2"."v0" COLLATE "C" = "a1"."v0"
      AND "s4"."actor_id" COLLATE "C" = $2::text
      AND 'edit' COLLATE "C" = 'edit'
  ) AS "verdict_distinct_bindings"
-- Parameters: ["{\"first\",\"second\",\"third\"}","alice"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
