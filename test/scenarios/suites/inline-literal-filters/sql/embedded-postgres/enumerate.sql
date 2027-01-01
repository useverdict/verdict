SELECT DISTINCT
  'identity:Document' AS "t0_tag",
  "rel_belongs_to_2"."document_id" AS "t0_value"
FROM
  "public"."project_roles" AS "rel_role_1"
  JOIN "public"."project_documents" AS "rel_belongs_to_2" ON "rel_belongs_to_2"."project_id" COLLATE "C" = "rel_role_1"."project_id"
WHERE
  "rel_role_1"."actor_id" COLLATE "C" = $1::text
  AND "rel_belongs_to_2"."document_id" IS NOT NULL
  AND "rel_role_1"."role" = 'admin'
UNION
SELECT DISTINCT
  'identity:Document' AS "t0_tag",
  "rel_belongs_to_4"."document_id" AS "t0_value"
FROM
  "public"."project_roles" AS "rel_role_3"
  JOIN "public"."project_documents" AS "rel_belongs_to_4" ON "rel_belongs_to_4"."project_id" COLLATE "C" = "rel_role_3"."project_id"
WHERE
  "rel_role_3"."actor_id" COLLATE "C" = $1::text
  AND "rel_belongs_to_4"."document_id" IS NOT NULL
  AND "rel_role_3"."role" = 'editor'
-- Parameters: ["alice"]
