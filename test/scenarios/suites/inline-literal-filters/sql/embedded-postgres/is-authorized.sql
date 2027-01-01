"d"."document_id" IS NOT NULL
AND EXISTS (
  SELECT
    1
  FROM
    "public"."project_roles" AS "rel_role_1"
    JOIN "public"."project_documents" AS "rel_belongs_to_2" ON "rel_belongs_to_2"."project_id" COLLATE "C" = "rel_role_1"."project_id"
  WHERE
    "rel_role_1"."role" IS NOT NULL
    AND "rel_role_1"."actor_id" COLLATE "C" = $1::text
    AND "rel_belongs_to_2"."document_id" COLLATE "C" = "d"."document_id"
    AND "rel_role_1"."role" COLLATE "C" IN ('admin'::text, 'editor'::text)
)
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
