SELECT
  'identity:ServiceAccount' AS "t0_tag",
  "r2"."t0_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s1"."service_id" AS "t0_value",
      "s1"."document_id" AS "t1_value"
    FROM
      "public"."service_grants" AS "s1"
    WHERE
      "s1"."service_id" IS NOT NULL
      AND "s1"."document_id" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."t1_value" = $1::text
UNION ALL
SELECT
  'identity:User' AS "t0_tag",
  "r4"."t0_value" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "s3"."user_id" AS "t0_value",
      "s3"."document_id" AS "t1_value"
    FROM
      "public"."user_grants" AS "s3"
    WHERE
      "s3"."user_id" IS NOT NULL
      AND "s3"."document_id" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."t1_value" = $1::text
-- Parameters: ["draft"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
