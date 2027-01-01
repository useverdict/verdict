SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_documents" AS "rel_belongs_to_1"
      JOIN "public"."project_roles" AS "rel_role_2" ON "rel_role_2"."project_id" COLLATE "C" = "rel_belongs_to_1"."project_id"
    WHERE
      "rel_belongs_to_1"."document_id" COLLATE "C" = $2::text
      AND "rel_role_2"."role" IS NOT NULL
      AND "rel_role_2"."role" COLLATE "C" IN ('admin'::text, 'editor''s'::text)
      AND "rel_role_2"."actor_id" COLLATE "C" = $1::text
  ) AS result
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
