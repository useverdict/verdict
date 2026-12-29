SELECT
  'identity:Project' AS "t0_tag",
  "r2"."t0_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s1"."project_id" AS "t0_value",
      "s1"."role" AS "t1_value",
      "s1"."state" AS "t2_value"
    FROM
      "public"."assignments" AS "s1"
    WHERE
      "s1"."project_id" IS NOT NULL
      AND "s1"."role" IS NOT NULL
      AND "s1"."state" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."t1_value" = 'admin'
  AND "r2"."t2_value" = 'active'
UNION ALL
SELECT
  'identity:Project' AS "t0_tag",
  "r4"."t0_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s3"."project_id" AS "t0_value",
      "s3"."role" AS "t1_value",
      "s3"."state" AS "t2_value"
    FROM
      "public"."assignments" AS "s3"
    WHERE
      "s3"."project_id" IS NOT NULL
      AND "s3"."role" IS NOT NULL
      AND "s3"."state" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."t1_value" = 'editor'
  AND "r4"."t2_value" = 'pending'
-- Parameters: []
