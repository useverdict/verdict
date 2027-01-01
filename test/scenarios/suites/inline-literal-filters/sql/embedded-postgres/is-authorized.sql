"d"."document_id" IS NOT NULL
AND EXISTS (
  SELECT
    1
  WHERE
    (
      EXISTS (
        SELECT
          1
        FROM
          "public"."project_roles" AS "rel_role_1"
          CROSS JOIN "public"."project_documents" AS "rel_belongs_to_2"
        WHERE
          "rel_role_1"."actor_id" COLLATE "C" = $1::text
          AND "rel_belongs_to_2"."document_id" COLLATE "C" = "d"."document_id"
          AND "rel_belongs_to_2"."project_id" COLLATE "C" = "rel_role_1"."project_id"
          AND "rel_role_1"."role" = 'admin'
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "public"."project_roles" AS "rel_role_3"
          CROSS JOIN "public"."project_documents" AS "rel_belongs_to_4"
        WHERE
          "rel_role_3"."actor_id" COLLATE "C" = $1::text
          AND "rel_belongs_to_4"."document_id" COLLATE "C" = "d"."document_id"
          AND "rel_belongs_to_4"."project_id" COLLATE "C" = "rel_role_3"."project_id"
          AND "rel_role_3"."role" = 'editor'
      )
    )
    AND "d"."document_id" COLLATE "C" IS NOT NULL
)
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
