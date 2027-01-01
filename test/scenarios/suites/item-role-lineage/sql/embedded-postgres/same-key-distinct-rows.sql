SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."item_shares" AS "rel_has_viewer_1"
      CROSS JOIN "public"."item_shares" AS "rel_has_editor_2"
    WHERE
      "rel_has_viewer_1"."role" = 'viewer'
      AND "rel_has_viewer_1"."item_id" = $1::uuid
      AND "rel_has_editor_2"."role" = 'editor'
      AND "rel_has_editor_2"."item_id" = $1::uuid
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000006"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Item"},"encodedComponent":"uuid"}]
