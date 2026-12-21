SELECT
  E'integer'::text AS t0_tag,
  g1."amount"::text AS t0_value
FROM
  (
    SELECT DISTINCT
      "user_id",
      "invoice_id"
    FROM
      "public"."approvers"
    WHERE
      "user_id" IS NOT NULL
      AND "invoice_id" IS NOT NULL
  ) AS g0
  CROSS JOIN (
    SELECT DISTINCT
      "invoice_id",
      "amount",
      "open"
    FROM
      "public"."invoice_status"
    WHERE
      "invoice_id" IS NOT NULL
      AND "amount" IS NOT NULL
      AND "open" IS NOT NULL
  ) AS g1
WHERE
  g0."user_id" = $1::uuid
  AND g0."invoice_id" = $2::text
  AND g1."invoice_id" = $2::text
  AND g1."open" = 'true'::text::boolean
-- Parameters: ["00000000-0000-0000-0000-000000000001","open"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Invoice"},"encodedComponent":"text"}]
