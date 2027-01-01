SELECT
  EXISTS (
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
            "rel_role_1"."actor_id" = $1::text
            AND "rel_belongs_to_2"."document_id" = $2::text
            AND "rel_belongs_to_2"."project_id" = "rel_role_1"."project_id"
            AND "rel_role_1"."role" = 'admin'
        )
        OR EXISTS (
          SELECT
            1
          FROM
            "public"."project_roles" AS "rel_role_3"
            CROSS JOIN "public"."project_documents" AS "rel_belongs_to_4"
          WHERE
            "rel_role_3"."actor_id" = $1::text
            AND "rel_belongs_to_4"."document_id" = $2::text
            AND "rel_belongs_to_4"."project_id" = "rel_role_3"."project_id"
            AND "rel_role_3"."role" = 'editor'
        )
      )
  ) AS result
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
