SELECT
  'identity:Team' AS "t0_tag",
  "r2"."t1_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s1"."user_id" AS "t0_value",
      "s1"."team_id" AS "t1_value"
    FROM
      "public"."visible_memberships" AS "s1"
    WHERE
      "s1"."user_id" IS NOT NULL
      AND "s1"."team_id" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."t0_value" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
