SELECT
  'integer' AS "t0_tag",
  "r2"."v1" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_invoice_status_1"."invoice_id" AS "v0",
      "rel_invoice_status_1"."amount" AS "v1",
      "rel_invoice_status_1"."open" AS "v2"
    FROM
      "public"."invoice_status" AS "rel_invoice_status_1"
    WHERE
      "rel_invoice_status_1"."invoice_id" IS NOT NULL
      AND "rel_invoice_status_1"."amount" IS NOT NULL
      AND "rel_invoice_status_1"."open" IS NOT NULL
  ) AS "r2"
  JOIN (
    SELECT DISTINCT
      "rel_approver_3"."user_id" AS "v0",
      "rel_approver_3"."invoice_id" AS "v1"
    FROM
      "public"."approvers" AS "rel_approver_3"
    WHERE
      "rel_approver_3"."user_id" IS NOT NULL
      AND "rel_approver_3"."invoice_id" IS NOT NULL
  ) AS "r4" ON "r4"."v1" = "r2"."v0"
WHERE
  "r2"."v2" = TRUE
  AND "r4"."v0" = $1::uuid
  AND "r2"."v0" = $2::text
-- Parameters: ["00000000-0000-0000-0000-000000000001","open"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Invoice"},"encodedComponent":"text"}]
