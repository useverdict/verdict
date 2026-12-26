SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."project_documents" AS g0
      CROSS JOIN (
        SELECT
          arm."actor_id" AS c0,
          arm."project_id" AS c1
        FROM
          "public"."project_roles" AS arm
        WHERE
          arm."actor_id" IS NOT NULL
          AND arm."role" IS NOT NULL
          AND arm."project_id" IS NOT NULL
          AND arm."role" COLLATE "C" IN (
            'admin'::text COLLATE "C",
            'editor''s'::text COLLATE "C"
          )
      ) AS g1
    WHERE
      g0."document_id" IS NOT NULL
      AND g0."project_id" IS NOT NULL
      AND g0."document_id" COLLATE "C" = $2::text COLLATE "C"
      AND g1.c0 COLLATE "C" = $1::text COLLATE "C"
      AND g1.c1 COLLATE "C" = g0."project_id" COLLATE "C"
  ) AS result
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
