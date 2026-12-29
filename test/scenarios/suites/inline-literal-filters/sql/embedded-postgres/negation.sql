SELECT
  'identity:Document' AS "t0_tag",
  "r2"."t0_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s1"."document_id" AS "t0_value",
      "s1"."project_id" AS "t1_value"
    FROM
      "public"."project_documents" AS "s1"
    WHERE
      "s1"."document_id" IS NOT NULL
      AND "s1"."project_id" IS NOT NULL
  ) AS "r2"
  CROSS JOIN (
    SELECT DISTINCT
      "s3"."actor_id" AS "t0_value",
      "s3"."role" AS "t1_value",
      "s3"."project_id" AS "t2_value"
    FROM
      "public"."project_roles" AS "s3"
    WHERE
      "s3"."actor_id" IS NOT NULL
      AND "s3"."role" IS NOT NULL
      AND "s3"."project_id" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."t1_value" = 'admin'
  AND "r4"."t2_value" = "r2"."t1_value"
  AND "r4"."t0_value" = $1::text
UNION ALL
SELECT
  'identity:Document' AS "t0_tag",
  "r6"."t0_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s5"."document_id" AS "t0_value",
      "s5"."project_id" AS "t1_value"
    FROM
      "public"."project_documents" AS "s5"
    WHERE
      "s5"."document_id" IS NOT NULL
      AND "s5"."project_id" IS NOT NULL
  ) AS "r6"
  CROSS JOIN (
    SELECT DISTINCT
      "s7"."actor_id" AS "t0_value",
      "s7"."role" AS "t1_value",
      "s7"."project_id" AS "t2_value"
    FROM
      "public"."project_roles" AS "s7"
    WHERE
      "s7"."actor_id" IS NOT NULL
      AND "s7"."role" IS NOT NULL
      AND "s7"."project_id" IS NOT NULL
  ) AS "r8"
WHERE
  "r8"."t1_value" = 'editor'
  AND "r8"."t2_value" = "r6"."t1_value"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        (
          SELECT DISTINCT
            "s9"."document_id" AS "t0_value"
          FROM
            "public"."document_blocks" AS "s9"
          WHERE
            "s9"."document_id" IS NOT NULL
        ) AS "r10"
      WHERE
        "r10"."t0_value" = "r6"."t0_value"
    )
  )
  AND "r8"."t0_value" = $1::text
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
