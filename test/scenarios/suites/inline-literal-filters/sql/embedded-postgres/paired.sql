SELECT
  'identity:Project' AS "t0_tag",
  "r2"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_assignment_1"."project_id" AS "v0",
      "rel_assignment_1"."role" AS "v1",
      "rel_assignment_1"."state" AS "v2"
    FROM
      "public"."assignments" AS "rel_assignment_1"
    WHERE
      "rel_assignment_1"."project_id" IS NOT NULL
      AND "rel_assignment_1"."role" IS NOT NULL
      AND "rel_assignment_1"."state" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."v1" = 'admin'
  AND "r2"."v2" = 'active'
UNION ALL
SELECT
  'identity:Project' AS "t0_tag",
  "r4"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_assignment_3"."project_id" AS "v0",
      "rel_assignment_3"."role" AS "v1",
      "rel_assignment_3"."state" AS "v2"
    FROM
      "public"."assignments" AS "rel_assignment_3"
    WHERE
      "rel_assignment_3"."project_id" IS NOT NULL
      AND "rel_assignment_3"."role" IS NOT NULL
      AND "rel_assignment_3"."state" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."v1" = 'editor'
  AND "r4"."v2" = 'pending'
-- Parameters: []
