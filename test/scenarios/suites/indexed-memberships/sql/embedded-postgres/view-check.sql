SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."visible_memberships" AS s
    WHERE
      s."user_id" IS NOT NULL
      AND s."team_id" IS NOT NULL
      AND s."user_id" = $1::text
      AND s."team_id" = $2::text
  ) AS result
-- Parameters: ["alice","infra"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Team"},"encodedComponent":"text"}]
