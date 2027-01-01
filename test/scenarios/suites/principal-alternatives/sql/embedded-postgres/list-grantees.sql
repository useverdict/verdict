SELECT
  'identity:ServiceAccount' AS "t0_tag",
  "r2"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_grantee_1"."service_id" AS "v0",
      "rel_grantee_1"."document_id" AS "v1"
    FROM
      "public"."service_grants" AS "rel_grantee_1"
    WHERE
      "rel_grantee_1"."service_id" IS NOT NULL
      AND "rel_grantee_1"."document_id" IS NOT NULL
  ) AS "r2"
WHERE
  "r2"."v1" = $1::text
UNION ALL
SELECT
  'identity:User' AS "t0_tag",
  "r4"."v0" AS "t0_value"
FROM
  (
    SELECT DISTINCT
      "rel_grantee_3"."user_id" AS "v0",
      "rel_grantee_3"."document_id" AS "v1"
    FROM
      "public"."user_grants" AS "rel_grantee_3"
    WHERE
      "rel_grantee_3"."user_id" IS NOT NULL
      AND "rel_grantee_3"."document_id" IS NOT NULL
  ) AS "r4"
WHERE
  "r4"."v1" = $1::text
-- Parameters: ["draft"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
