SELECT
  'identity:Secret' AS "t0_tag",
  "r2"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_secret_1"."id" AS "v0",
      "rel_secret_1"."env_id" AS "v1",
      "rel_secret_1"."archived" AS "v2"
    FROM
      "public"."secrets" AS "rel_secret_1"
    WHERE
      "rel_secret_1"."id" IS NOT NULL
      AND "rel_secret_1"."env_id" IS NOT NULL
      AND "rel_secret_1"."archived" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."v2" = FALSE
-- Parameters: []
