SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."user_grants" AS "rel_grantee_1"
    WHERE
      "rel_grantee_1"."user_id" = $1::text
      AND "rel_grantee_1"."document_id" = $2::text
  ) AS result
-- Parameters: ["reviewer","draft"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
