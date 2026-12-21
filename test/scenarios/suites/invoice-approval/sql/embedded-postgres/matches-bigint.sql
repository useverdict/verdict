SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."approvers" AS g0
      CROSS JOIN "public"."invoice_status" AS g1
    WHERE
      g0."user_id" IS NOT NULL
      AND g0."invoice_id" IS NOT NULL
      AND g0."user_id" = $1::uuid
      AND g0."invoice_id" = $2::text
      AND g1."invoice_id" IS NOT NULL
      AND g1."amount" IS NOT NULL
      AND g1."open" IS NOT NULL
      AND g1."invoice_id" = $2::text
      AND g1."amount" = $3::text::bigint
      AND g1."open" = 'true'::text::boolean
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000001","open","9223372036854775807"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Invoice"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"constant","valueType":"number"},"encodedComponent":"text"}]
