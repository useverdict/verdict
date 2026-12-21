SELECT DISTINCT
  E'identity:Team'::text AS t0_tag,
  s."team_id"::text AS t0_value
FROM
  "public"."visible_memberships" AS s
WHERE
  s."user_id" IS NOT NULL
  AND s."team_id" IS NOT NULL
  AND s."user_id" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
