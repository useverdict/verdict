SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."invoice_status" AS "rel_invoice_status_1"
      CROSS JOIN "public"."approvers" AS "rel_approver_2"
    WHERE
      "rel_invoice_status_1"."invoice_id" = $2::text
      AND "rel_invoice_status_1"."amount" = $3::bigint
      AND "rel_invoice_status_1"."open" = TRUE
      AND "rel_approver_2"."user_id" = $1::uuid
      AND "rel_approver_2"."invoice_id" = $2::text
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000001","open","9223372036854775807"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Invoice"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"constant","valueType":"number"},"encodedComponent":"text"}]
