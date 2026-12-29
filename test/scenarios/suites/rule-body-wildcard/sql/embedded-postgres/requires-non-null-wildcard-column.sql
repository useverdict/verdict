SELECT
  'identity:Secret' AS "t0_tag",
  "r2"."t0_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s1"."id" AS "t0_value",
      "s1"."env_id" AS "t1_value",
      "s1"."archived" AS "t2_value"
    FROM
      "public"."secrets" AS "s1"
    WHERE
      "s1"."id" IS NOT NULL
      AND "s1"."env_id" IS NOT NULL
      AND "s1"."archived" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."t2_value" = FALSE
-- Parameters: []
