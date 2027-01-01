SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_roles" AS "rel_role_1"
      JOIN "public"."project_documents" AS "rel_belongs_to_2" ON "rel_belongs_to_2"."project_id" = "rel_role_1"."project_id"
    WHERE
      "rel_role_1"."actor_id" = $1::text
      AND "rel_role_1"."role" = 'editor'
      AND "rel_belongs_to_2"."document_id" = $2::text
      AND NOT (
        EXISTS (
          SELECT
            1
          FROM
            "public"."document_blocks" AS "rel_blocked_3"
          WHERE
            "rel_blocked_3"."actor_id" = $1::text
            AND "rel_blocked_3"."document_id" = $2::text
        )
      )
  ) AS result
-- Parameters: ["alice","overview"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
