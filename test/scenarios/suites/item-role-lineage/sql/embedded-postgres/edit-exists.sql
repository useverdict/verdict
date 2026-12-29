"i"."id" IN (
  WITH
    "verdict_shared_0" ("t0_value", "t1_value") AS (
      SELECT
        "s1"."user_id" AS "t0_value",
        "s1"."organization_id" AS "t1_value"
      FROM
        "public"."organization_roles" AS "s1"
      WHERE
        "s1"."user_id" IS NOT NULL
        AND "s1"."role" IS NOT NULL
        AND "s1"."organization_id" IS NOT NULL
        AND "s1"."role" IN ('staff'::text, 'admin'::text)
    )
  SELECT
    "s4"."id" AS "value"
  FROM
    unnest($1::uuid[]) AS "a2" ("v0")
    CROSS JOIN "public"."active_users" AS "s3"
    CROSS JOIN "public"."items" AS "s4"
    CROSS JOIN (
      SELECT
        "s5"."user_id" AS "t0_value",
        "s5"."role" AS "t1_value",
        "s5"."item_id" AS "t2_value"
      FROM
        "public"."item_shares" AS "s5"
      WHERE
        "s5"."user_id" IS NOT NULL
        AND "s5"."role" IS NOT NULL
        AND "s5"."item_id" IS NOT NULL
        AND "s5"."role" IN ('viewer'::text, 'editor'::text)
      UNION ALL
      SELECT
        "s6"."user_id" AS "t0_value",
        "s7"."role" AS "t1_value",
        "s7"."item_id" AS "t2_value"
      FROM
        "public"."team_roles" AS "s6"
        CROSS JOIN "public"."team_shares" AS "s7"
      WHERE
        "s6"."user_id" IS NOT NULL
        AND "s6"."role" IS NOT NULL
        AND "s6"."team_id" IS NOT NULL
        AND "s7"."item_id" IS NOT NULL
        AND "s7"."role" IS NOT NULL
        AND "s7"."team_id" IS NOT NULL
        AND "s7"."team_id" = "s6"."team_id"
        AND "s7"."role" IN ('viewer'::text, 'editor'::text)
        AND "s6"."role" IN ('member'::text, 'lead'::text)
      UNION ALL
      SELECT
        "s10"."user_id" AS "t0_value",
        "s8"."role" AS "t1_value",
        "s8"."item_id" AS "t2_value"
      FROM
        "public"."group_shares" AS "s8"
        CROSS JOIN "public"."group_profiles" AS "s9"
        CROSS JOIN "public"."linked_profiles" AS "s10"
      WHERE
        "s8"."item_id" IS NOT NULL
        AND "s8"."role" IS NOT NULL
        AND "s8"."group_id" IS NOT NULL
        AND "s9"."profile_id" IS NOT NULL
        AND "s9"."group_id" IS NOT NULL
        AND "s9"."group_id" = "s8"."group_id"
        AND "s10"."user_id" IS NOT NULL
        AND "s10"."profile_id" IS NOT NULL
        AND "s10"."profile_id" = "s9"."profile_id"
        AND "s8"."role" IN ('viewer'::text, 'editor'::text)
      UNION ALL
      SELECT
        "s11"."user_id" AS "t0_value",
        'editor' AS "t1_value",
        "s12"."item_id" AS "t2_value"
      FROM
        "public"."team_roles" AS "s11"
        CROSS JOIN "public"."team_root_folders" AS "s12"
      WHERE
        "s11"."user_id" IS NOT NULL
        AND "s11"."role" IS NOT NULL
        AND "s11"."team_id" IS NOT NULL
        AND "s12"."item_id" IS NOT NULL
        AND "s12"."team_id" IS NOT NULL
        AND "s12"."team_id" = "s11"."team_id"
        AND "s11"."role" IN ('lead'::text, 'owner'::text)
      UNION ALL
      SELECT
        "s13"."user_id" AS "t0_value",
        'folder_viewer' AS "t1_value",
        "s14"."item_id" AS "t2_value"
      FROM
        "public"."team_roles" AS "s13"
        CROSS JOIN "public"."team_root_folders" AS "s14"
      WHERE
        "s13"."user_id" IS NOT NULL
        AND "s13"."role" IS NOT NULL
        AND "s13"."team_id" IS NOT NULL
        AND "s14"."item_id" IS NOT NULL
        AND "s14"."team_id" IS NOT NULL
        AND "s14"."team_id" = "s13"."team_id"
        AND "s13"."role" IN ('member'::text, 'lead'::text)
      UNION ALL
      SELECT
        "s15"."user_id" AS "t0_value",
        'editor' AS "t1_value",
        "s15"."item_id" AS "t2_value"
      FROM
        "public"."personal_root_folders" AS "s15"
      WHERE
        "s15"."item_id" IS NOT NULL
        AND "s15"."user_id" IS NOT NULL
      UNION ALL
      SELECT
        "s16"."user_id" AS "t0_value",
        'folder_viewer' AS "t1_value",
        "s16"."item_id" AS "t2_value"
      FROM
        "public"."archive_root_folders" AS "s16"
      WHERE
        "s16"."item_id" IS NOT NULL
        AND "s16"."user_id" IS NOT NULL
      UNION ALL
      SELECT
        "r19"."t0_value" AS "t0_value",
        'viewer' AS "t1_value",
        "s18"."item_id" AS "t2_value"
      FROM
        unnest($1::uuid[]) AS "a17" ("v0")
        CROSS JOIN "public"."module_root_folders" AS "s18"
        CROSS JOIN "verdict_shared_0" AS "r19"
      WHERE
        "s18"."item_id" IS NOT NULL
        AND "s18"."module" IS NOT NULL
        AND "s18"."organization_id" IS NOT NULL
        AND "s18"."module" = 'org_files'
        AND "s18"."organization_id" = "a17"."v0"
        AND "r19"."t1_value" = "a17"."v0"
      UNION ALL
      SELECT
        "r22"."t0_value" AS "t0_value",
        'editor' AS "t1_value",
        "s21"."item_id" AS "t2_value"
      FROM
        unnest($1::uuid[]) AS "a20" ("v0")
        CROSS JOIN "public"."module_root_folders" AS "s21"
        CROSS JOIN "verdict_shared_0" AS "r22"
      WHERE
        "s21"."item_id" IS NOT NULL
        AND "s21"."module" IS NOT NULL
        AND "s21"."organization_id" IS NOT NULL
        AND "s21"."module" = 'shared_templates'
        AND "s21"."organization_id" = "a20"."v0"
        AND "r22"."t1_value" = "a20"."v0"
      UNION ALL
      SELECT
        "r25"."t0_value" AS "t0_value",
        'folder_viewer' AS "t1_value",
        "s24"."item_id" AS "t2_value"
      FROM
        unnest($1::uuid[]) AS "a23" ("v0")
        CROSS JOIN "public"."module_root_folders" AS "s24"
        CROSS JOIN "verdict_shared_0" AS "r25"
      WHERE
        "s24"."item_id" IS NOT NULL
        AND "s24"."module" IS NOT NULL
        AND "s24"."organization_id" IS NOT NULL
        AND "s24"."organization_id" = "a23"."v0"
        AND "r25"."t1_value" = "a23"."v0"
        AND "s24"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
      UNION ALL
      SELECT
        "s28"."user_id" AS "t0_value",
        'folder_viewer' AS "t1_value",
        "s27"."item_id" AS "t2_value"
      FROM
        unnest($1::uuid[]) AS "a26" ("v0")
        CROSS JOIN "public"."module_root_folders" AS "s27"
        CROSS JOIN "public"."organization_roles" AS "s28"
      WHERE
        "s27"."item_id" IS NOT NULL
        AND "s27"."module" IS NOT NULL
        AND "s27"."organization_id" IS NOT NULL
        AND "s27"."module" = 'workspaces'
        AND "s27"."organization_id" = "a26"."v0"
        AND "s28"."user_id" IS NOT NULL
        AND "s28"."role" IS NOT NULL
        AND "s28"."organization_id" IS NOT NULL
        AND "s28"."organization_id" = "a26"."v0"
      UNION ALL
      SELECT
        "r31"."t0_value" AS "t0_value",
        'folder_viewer' AS "t1_value",
        "s30"."item_id" AS "t2_value"
      FROM
        unnest($1::uuid[]) AS "a29" ("v0")
        CROSS JOIN "public"."organization_system_folders" AS "s30"
        CROSS JOIN "verdict_shared_0" AS "r31"
      WHERE
        "s30"."item_id" IS NOT NULL
        AND "s30"."organization_id" IS NOT NULL
        AND "s30"."organization_id" = "a29"."v0"
        AND "r31"."t1_value" = "a29"."v0"
    ) AS "r32"
    CROSS JOIN "public"."item_lineage" AS "s33"
  WHERE
    "s3"."user_id" IS NOT NULL
    AND "s4"."id" IS NOT NULL
    AND "s4"."organization_id" IS NOT NULL
    AND "s4"."organization_id" = "a2"."v0"
    AND "s33"."descendant_id" IS NOT NULL
    AND "s33"."ancestor_id" IS NOT NULL
    AND "s33"."ancestor_id" = "r32"."t2_value"
    AND "r32"."t1_value" IN ('editor'::text)
    AND "r32"."t0_value" = "s3"."user_id"
    AND "s33"."descendant_id" = "s4"."id"
    AND NOT (
      (
        EXISTS (
          SELECT
            1
          FROM
            "public"."suspended_users" AS "s34"
          WHERE
            "s34"."user_id" IS NOT NULL
            AND "s34"."user_id" = $2::uuid
        )
      )
    )
    AND "s3"."user_id" = $2::uuid
    AND 'edit' = 'edit'
)
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091"]
-- Parameter origins: [{"kind":"context-array","predicate":"verdict_runtime_org_id","tags":[null],"argumentPosition":0,"arrayComponent":"value"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"}]
