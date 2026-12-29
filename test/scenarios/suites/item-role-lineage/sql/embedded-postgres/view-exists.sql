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
    ),
    "verdict_shared_1" ("t0_value", "t1_value") AS (
      SELECT
        "s2"."user_id" AS "t0_value",
        "s2"."organization_id" AS "t1_value"
      FROM
        "public"."organization_roles" AS "s2"
      WHERE
        "s2"."user_id" IS NOT NULL
        AND "s2"."role" IS NOT NULL
        AND "s2"."organization_id" IS NOT NULL
    )
  SELECT
    "s5"."id" AS "value"
  FROM
    unnest($1::uuid[]) AS "a3" ("v0")
    CROSS JOIN "public"."active_users" AS "s4"
    CROSS JOIN "public"."items" AS "s5"
    CROSS JOIN (
      SELECT
        "r33"."t0_value" AS "t0_value",
        'view' AS "t1_value",
        "s34"."descendant_id" AS "t2_value"
      FROM
        (
          SELECT
            "s6"."user_id" AS "t0_value",
            "s6"."role" AS "t1_value",
            "s6"."item_id" AS "t2_value"
          FROM
            "public"."item_shares" AS "s6"
          WHERE
            "s6"."user_id" IS NOT NULL
            AND "s6"."role" IS NOT NULL
            AND "s6"."item_id" IS NOT NULL
            AND "s6"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            "s7"."user_id" AS "t0_value",
            "s8"."role" AS "t1_value",
            "s8"."item_id" AS "t2_value"
          FROM
            "public"."team_roles" AS "s7"
            CROSS JOIN "public"."team_shares" AS "s8"
          WHERE
            "s7"."user_id" IS NOT NULL
            AND "s7"."role" IS NOT NULL
            AND "s7"."team_id" IS NOT NULL
            AND "s8"."item_id" IS NOT NULL
            AND "s8"."role" IS NOT NULL
            AND "s8"."team_id" IS NOT NULL
            AND "s8"."team_id" = "s7"."team_id"
            AND "s8"."role" IN ('viewer'::text, 'editor'::text)
            AND "s7"."role" IN ('member'::text, 'lead'::text)
          UNION ALL
          SELECT
            "s11"."user_id" AS "t0_value",
            "s9"."role" AS "t1_value",
            "s9"."item_id" AS "t2_value"
          FROM
            "public"."group_shares" AS "s9"
            CROSS JOIN "public"."group_profiles" AS "s10"
            CROSS JOIN "public"."linked_profiles" AS "s11"
          WHERE
            "s9"."item_id" IS NOT NULL
            AND "s9"."role" IS NOT NULL
            AND "s9"."group_id" IS NOT NULL
            AND "s10"."profile_id" IS NOT NULL
            AND "s10"."group_id" IS NOT NULL
            AND "s10"."group_id" = "s9"."group_id"
            AND "s11"."user_id" IS NOT NULL
            AND "s11"."profile_id" IS NOT NULL
            AND "s11"."profile_id" = "s10"."profile_id"
            AND "s9"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            "s12"."user_id" AS "t0_value",
            'editor' AS "t1_value",
            "s13"."item_id" AS "t2_value"
          FROM
            "public"."team_roles" AS "s12"
            CROSS JOIN "public"."team_root_folders" AS "s13"
          WHERE
            "s12"."user_id" IS NOT NULL
            AND "s12"."role" IS NOT NULL
            AND "s12"."team_id" IS NOT NULL
            AND "s13"."item_id" IS NOT NULL
            AND "s13"."team_id" IS NOT NULL
            AND "s13"."team_id" = "s12"."team_id"
            AND "s12"."role" IN ('lead'::text, 'owner'::text)
          UNION ALL
          SELECT
            "s14"."user_id" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s15"."item_id" AS "t2_value"
          FROM
            "public"."team_roles" AS "s14"
            CROSS JOIN "public"."team_root_folders" AS "s15"
          WHERE
            "s14"."user_id" IS NOT NULL
            AND "s14"."role" IS NOT NULL
            AND "s14"."team_id" IS NOT NULL
            AND "s15"."item_id" IS NOT NULL
            AND "s15"."team_id" IS NOT NULL
            AND "s15"."team_id" = "s14"."team_id"
            AND "s14"."role" IN ('member'::text, 'lead'::text)
          UNION ALL
          SELECT
            "s16"."user_id" AS "t0_value",
            'editor' AS "t1_value",
            "s16"."item_id" AS "t2_value"
          FROM
            "public"."personal_root_folders" AS "s16"
          WHERE
            "s16"."item_id" IS NOT NULL
            AND "s16"."user_id" IS NOT NULL
          UNION ALL
          SELECT
            "s17"."user_id" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s17"."item_id" AS "t2_value"
          FROM
            "public"."archive_root_folders" AS "s17"
          WHERE
            "s17"."item_id" IS NOT NULL
            AND "s17"."user_id" IS NOT NULL
          UNION ALL
          SELECT
            "r20"."t0_value" AS "t0_value",
            'viewer' AS "t1_value",
            "s19"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a18" ("v0")
            CROSS JOIN "public"."module_root_folders" AS "s19"
            CROSS JOIN "verdict_shared_0" AS "r20"
          WHERE
            "s19"."item_id" IS NOT NULL
            AND "s19"."module" IS NOT NULL
            AND "s19"."organization_id" IS NOT NULL
            AND "s19"."module" = 'org_files'
            AND "s19"."organization_id" = "a18"."v0"
            AND "r20"."t1_value" = "a18"."v0"
          UNION ALL
          SELECT
            "r23"."t0_value" AS "t0_value",
            'editor' AS "t1_value",
            "s22"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a21" ("v0")
            CROSS JOIN "public"."module_root_folders" AS "s22"
            CROSS JOIN "verdict_shared_0" AS "r23"
          WHERE
            "s22"."item_id" IS NOT NULL
            AND "s22"."module" IS NOT NULL
            AND "s22"."organization_id" IS NOT NULL
            AND "s22"."module" = 'shared_templates'
            AND "s22"."organization_id" = "a21"."v0"
            AND "r23"."t1_value" = "a21"."v0"
          UNION ALL
          SELECT
            "r26"."t0_value" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s25"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a24" ("v0")
            CROSS JOIN "public"."module_root_folders" AS "s25"
            CROSS JOIN "verdict_shared_0" AS "r26"
          WHERE
            "s25"."item_id" IS NOT NULL
            AND "s25"."module" IS NOT NULL
            AND "s25"."organization_id" IS NOT NULL
            AND "s25"."organization_id" = "a24"."v0"
            AND "r26"."t1_value" = "a24"."v0"
            AND "s25"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
          UNION ALL
          SELECT
            "r29"."t0_value" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s28"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a27" ("v0")
            CROSS JOIN "public"."module_root_folders" AS "s28"
            CROSS JOIN "verdict_shared_1" AS "r29"
          WHERE
            "s28"."item_id" IS NOT NULL
            AND "s28"."module" IS NOT NULL
            AND "s28"."organization_id" IS NOT NULL
            AND "s28"."module" = 'workspaces'
            AND "s28"."organization_id" = "a27"."v0"
            AND "r29"."t1_value" = "a27"."v0"
          UNION ALL
          SELECT
            "r32"."t0_value" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s31"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a30" ("v0")
            CROSS JOIN "public"."organization_system_folders" AS "s31"
            CROSS JOIN "verdict_shared_0" AS "r32"
          WHERE
            "s31"."item_id" IS NOT NULL
            AND "s31"."organization_id" IS NOT NULL
            AND "s31"."organization_id" = "a30"."v0"
            AND "r32"."t1_value" = "a30"."v0"
        ) AS "r33"
        CROSS JOIN "public"."item_lineage" AS "s34"
      WHERE
        "s34"."descendant_id" IS NOT NULL
        AND "s34"."ancestor_id" IS NOT NULL
        AND "s34"."ancestor_id" = "r33"."t2_value"
        AND "r33"."t1_value" IN ('viewer'::text, 'editor'::text)
      UNION ALL
      SELECT
        "r47"."t0_value" AS "t0_value",
        'view' AS "t1_value",
        "r47"."t2_value" AS "t2_value"
      FROM
        (
          SELECT
            "s35"."user_id" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s36"."item_id" AS "t2_value"
          FROM
            "public"."team_roles" AS "s35"
            CROSS JOIN "public"."team_root_folders" AS "s36"
          WHERE
            "s35"."user_id" IS NOT NULL
            AND "s35"."role" IS NOT NULL
            AND "s35"."team_id" IS NOT NULL
            AND "s36"."item_id" IS NOT NULL
            AND "s36"."team_id" IS NOT NULL
            AND "s36"."team_id" = "s35"."team_id"
            AND "s35"."role" IN ('member'::text, 'lead'::text)
          UNION ALL
          SELECT
            "s37"."user_id" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s37"."item_id" AS "t2_value"
          FROM
            "public"."archive_root_folders" AS "s37"
          WHERE
            "s37"."item_id" IS NOT NULL
            AND "s37"."user_id" IS NOT NULL
          UNION ALL
          SELECT
            "r40"."t0_value" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s39"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a38" ("v0")
            CROSS JOIN "public"."module_root_folders" AS "s39"
            CROSS JOIN "verdict_shared_0" AS "r40"
          WHERE
            "s39"."item_id" IS NOT NULL
            AND "s39"."module" IS NOT NULL
            AND "s39"."organization_id" IS NOT NULL
            AND "s39"."organization_id" = "a38"."v0"
            AND "r40"."t1_value" = "a38"."v0"
            AND "s39"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
          UNION ALL
          SELECT
            "r43"."t0_value" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s42"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a41" ("v0")
            CROSS JOIN "public"."module_root_folders" AS "s42"
            CROSS JOIN "verdict_shared_1" AS "r43"
          WHERE
            "s42"."item_id" IS NOT NULL
            AND "s42"."module" IS NOT NULL
            AND "s42"."organization_id" IS NOT NULL
            AND "s42"."module" = 'workspaces'
            AND "s42"."organization_id" = "a41"."v0"
            AND "r43"."t1_value" = "a41"."v0"
          UNION ALL
          SELECT
            "r46"."t0_value" AS "t0_value",
            'folder_viewer' AS "t1_value",
            "s45"."item_id" AS "t2_value"
          FROM
            unnest($1::uuid[]) AS "a44" ("v0")
            CROSS JOIN "public"."organization_system_folders" AS "s45"
            CROSS JOIN "verdict_shared_0" AS "r46"
          WHERE
            "s45"."item_id" IS NOT NULL
            AND "s45"."organization_id" IS NOT NULL
            AND "s45"."organization_id" = "a44"."v0"
            AND "r46"."t1_value" = "a44"."v0"
        ) AS "r47"
      WHERE
        "r47"."t1_value" = 'folder_viewer'
        AND EXISTS (
          SELECT
            1
          FROM
            "public"."items" AS "s48"
          WHERE
            "s48"."kind" = 'folder'
            AND "s48"."id" IS NOT NULL
            AND "s48"."id" = "r47"."t2_value"
        )
    ) AS "r49"
  WHERE
    "s4"."user_id" IS NOT NULL
    AND "s5"."id" IS NOT NULL
    AND "s5"."organization_id" IS NOT NULL
    AND "s5"."organization_id" = "a3"."v0"
    AND "r49"."t0_value" = "s4"."user_id"
    AND "r49"."t2_value" = "s5"."id"
    AND NOT (
      (
        EXISTS (
          SELECT
            1
          FROM
            "public"."suspended_users" AS "s50"
          WHERE
            "s50"."user_id" IS NOT NULL
            AND "s50"."user_id" = $2::uuid
        )
      )
    )
    AND "s4"."user_id" = $2::uuid
    AND "r49"."t1_value" = 'view'
)
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091"]
-- Parameter origins: [{"kind":"context-array","predicate":"verdict_runtime_org_id","tags":[null],"argumentPosition":0,"arrayComponent":"value"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"}]
