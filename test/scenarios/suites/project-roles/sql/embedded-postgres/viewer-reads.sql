SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_documents" AS "rel_belongs_to_1"
    WHERE
      "rel_belongs_to_1"."project_id" IS NOT NULL
      AND "rel_belongs_to_1"."document_id" = $2::text
      AND EXISTS (
        SELECT
          1
        FROM
          "public"."project_roles" AS "rel_role_2"
        WHERE
          "rel_role_2"."actor_id" = $1::text
          AND "rel_role_2"."project_id" = "rel_belongs_to_1"."project_id"
          AND "rel_role_2"."role" IN ('viewer', 'editor')
      )
      AND NOT (
        EXISTS (
          SELECT
            1
          FROM
            "public"."document_blocks" AS "rel_blocked_4"
          WHERE
            "rel_blocked_4"."actor_id" = $1::text
            AND "rel_blocked_4"."document_id" = $2::text
        )
      )
  ) AS result
-- Parameters: ["alice","overview"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
