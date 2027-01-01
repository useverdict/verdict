SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_documents" AS "rel_belongs_to_1"
    WHERE
      "rel_belongs_to_1"."project_id" IS NOT NULL
      AND "rel_belongs_to_1"."document_id" COLLATE "C" = $2::text
      AND EXISTS (
        SELECT
          1
        FROM
          "public"."project_roles" AS "rel_role_2"
        WHERE
          "rel_role_2"."actor_id" COLLATE "C" = $1::text
          AND "rel_role_2"."role" COLLATE "C" IN ('admin', 'editor''s')
          AND "rel_role_2"."project_id" COLLATE "C" = "rel_belongs_to_1"."project_id"
      )
  ) AS result
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
