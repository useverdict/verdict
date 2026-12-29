SELECT
  'integer' AS "t0_tag",
  "r4"."t1_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s1"."user_id" AS "t0_value",
      "s1"."invoice_id" AS "t1_value"
    FROM
      "public"."approvers" AS "s1"
    WHERE
      "s1"."user_id" IS NOT NULL
      AND "s1"."invoice_id" IS NOT NULL
  ) AS "r2"
  CROSS JOIN (
    SELECT DISTINCT
      "s3"."invoice_id" AS "t0_value",
      "s3"."amount" AS "t1_value",
      "s3"."open" AS "t2_value"
    FROM
      "public"."invoice_status" AS "s3"
    WHERE
      "s3"."invoice_id" IS NOT NULL
      AND "s3"."amount" IS NOT NULL
      AND "s3"."open" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."t0_value" = "r2"."t1_value"
  AND "r4"."t2_value" = TRUE
  AND "r2"."t0_value" = $1::uuid
  AND "r2"."t1_value" = $2::text
-- Parameters: ["00000000-0000-0000-0000-000000000001","open"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Invoice"},"encodedComponent":"text"}]
