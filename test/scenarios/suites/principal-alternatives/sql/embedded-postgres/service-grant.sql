SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."service_grants" AS "rel_grantee_1"
    WHERE
      "rel_grantee_1"."service_id" = $1::text
      AND "rel_grantee_1"."document_id" = $2::text
  ) AS result
-- Parameters: ["reviewer","status"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"ServiceAccount"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
