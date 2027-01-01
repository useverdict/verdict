SELECT
  'identity:Project' AS "t0_tag",
  "r2"."v2" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_rank_1"."actor_id" AS "v0",
      "rel_rank_1"."label" AS "v1",
      "rel_rank_1"."project_id" AS "v2"
    FROM
      "public"."project_labels" AS "rel_rank_1"
    WHERE
      "rel_rank_1"."actor_id" IS NOT NULL
      AND "rel_rank_1"."label" IS NOT NULL
      AND "rel_rank_1"."project_id" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."v1" = '1'
  AND "r2"."v0" = $1::text
UNION ALL
SELECT
  'identity:Project' AS "t0_tag",
  "r4"."v2" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_rank_3"."actor_id" AS "v0",
      "rel_rank_3"."level" AS "v1",
      "rel_rank_3"."project_id" AS "v2"
    FROM
      "public"."project_levels" AS "rel_rank_3"
    WHERE
      "rel_rank_3"."actor_id" IS NOT NULL
      AND "rel_rank_3"."level" IS NOT NULL
      AND "rel_rank_3"."project_id" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."v1" = 1::integer
  AND "r4"."v0" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
