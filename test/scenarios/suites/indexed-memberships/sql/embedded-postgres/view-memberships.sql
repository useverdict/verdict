SELECT
  'identity:Team' AS "t0_tag",
  "r2"."v1" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_member_1"."user_id" AS "v0",
      "rel_member_1"."team_id" AS "v1"
    FROM
      "public"."visible_memberships" AS "rel_member_1"
    WHERE
      "rel_member_1"."user_id" IS NOT NULL
      AND "rel_member_1"."team_id" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."v0" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
