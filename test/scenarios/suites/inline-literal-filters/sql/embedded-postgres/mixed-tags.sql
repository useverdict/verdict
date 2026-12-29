SELECT
  'identity:Project' AS "t0_tag",
  "r2"."t2_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s1"."actor_id" AS "t0_value",
      "s1"."label" AS "t1_value",
      "s1"."project_id" AS "t2_value"
    FROM
      "public"."project_labels" AS "s1"
    WHERE
      "s1"."actor_id" IS NOT NULL
      AND "s1"."label" IS NOT NULL
      AND "s1"."project_id" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."t1_value" = '1'
  AND "r2"."t0_value" = $1::text
UNION ALL
SELECT
  'identity:Project' AS "t0_tag",
  "r4"."t2_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s3"."actor_id" AS "t0_value",
      "s3"."level" AS "t1_value",
      "s3"."project_id" AS "t2_value"
    FROM
      "public"."project_levels" AS "s3"
    WHERE
      "s3"."actor_id" IS NOT NULL
      AND "s3"."level" IS NOT NULL
      AND "s3"."project_id" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."t1_value" = 1::integer
  AND "r4"."t0_value" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
