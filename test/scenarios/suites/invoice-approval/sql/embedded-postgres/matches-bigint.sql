SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."approvers" AS "s1"
      CROSS JOIN "public"."invoice_status" AS "s2"
    WHERE
      "s1"."user_id" IS NOT NULL
      AND "s1"."invoice_id" IS NOT NULL
      AND "s2"."invoice_id" IS NOT NULL
      AND "s2"."amount" IS NOT NULL
      AND "s2"."open" IS NOT NULL
      AND "s2"."invoice_id" = "s1"."invoice_id"
      AND "s2"."open" = TRUE
      AND "s1"."user_id" = $1::uuid
      AND "s1"."invoice_id" = $2::text
      AND "s2"."amount" = $3::bigint
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000001","open","9223372036854775807"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Invoice"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"constant","valueType":"number"},"encodedComponent":"text"}]
