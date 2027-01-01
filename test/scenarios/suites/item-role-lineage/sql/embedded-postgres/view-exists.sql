"i"."id" IN (
  SELECT
    "rel_belongs_to_3"."id" AS "value"
  FROM
    "public"."active_users" AS "rel_is_active_1"
    CROSS JOIN unnest($2::uuid[]) AS "a2" ("v0")
    JOIN "public"."items" AS "rel_belongs_to_3" ON "rel_belongs_to_3"."organization_id" = "a2"."v0"
  WHERE
    "rel_is_active_1"."user_id" = $1::uuid
    AND "rel_belongs_to_3"."id" IS NOT NULL
    AND (
      EXISTS (
        SELECT
          1
        FROM
          "public"."item_lineage" AS "rel_is_within_4"
        WHERE
          "rel_is_within_4"."ancestor_id" IS NOT NULL
          AND "rel_is_within_4"."descendant_id" = "rel_belongs_to_3"."id"
          AND (
            (
              EXISTS (
                SELECT
                  1
                FROM
                  "public"."item_shares" AS "rel_user_share_5"
                WHERE
                  "rel_user_share_5"."user_id" = $1::uuid
                  AND "rel_user_share_5"."item_id" = "rel_is_within_4"."ancestor_id"
                  AND "rel_user_share_5"."role" IN ('viewer'::text, 'editor'::text)
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."team_roles" AS "rel_has_team_role_6"
                  CROSS JOIN "public"."team_shares" AS "rel_shared_with_team_7"
                WHERE
                  "rel_has_team_role_6"."user_id" = $1::uuid
                  AND "rel_shared_with_team_7"."item_id" = "rel_is_within_4"."ancestor_id"
                  AND "rel_shared_with_team_7"."team_id" = "rel_has_team_role_6"."team_id"
                  AND "rel_shared_with_team_7"."role" IN ('viewer'::text, 'editor'::text)
                  AND "rel_has_team_role_6"."role" IN ('member'::text, 'lead'::text)
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."group_shares" AS "rel_shared_with_group_8"
                  CROSS JOIN "public"."linked_profiles" AS "rel_linked_profile_9"
                  CROSS JOIN "public"."group_profiles" AS "rel_group_profile_10"
                WHERE
                  "rel_shared_with_group_8"."item_id" = "rel_is_within_4"."ancestor_id"
                  AND "rel_linked_profile_9"."user_id" = $1::uuid
                  AND "rel_group_profile_10"."profile_id" = "rel_linked_profile_9"."profile_id"
                  AND "rel_group_profile_10"."group_id" = "rel_shared_with_group_8"."group_id"
                  AND "rel_shared_with_group_8"."role" IN ('viewer'::text, 'editor'::text)
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."team_roles" AS "rel_has_team_role_11"
                  CROSS JOIN "public"."team_root_folders" AS "rel_team_root_folder_12"
                WHERE
                  "rel_has_team_role_11"."user_id" = $1::uuid
                  AND "rel_team_root_folder_12"."item_id" = "rel_is_within_4"."ancestor_id"
                  AND "rel_team_root_folder_12"."team_id" = "rel_has_team_role_11"."team_id"
                  AND "rel_has_team_role_11"."role" IN ('lead'::text, 'owner'::text)
                  AND 'editor' IN ('viewer'::text, 'editor'::text)
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."personal_root_folders" AS "rel_personal_root_folder_13"
                WHERE
                  "rel_personal_root_folder_13"."item_id" = "rel_is_within_4"."ancestor_id"
                  AND "rel_personal_root_folder_13"."user_id" = $1::uuid
                  AND 'editor' IN ('viewer'::text, 'editor'::text)
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."module_root_folders" AS "rel_module_root_folder_14"
                  CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_15"
                  CROSS JOIN unnest($2::uuid[]) AS "a16" ("v0")
                  CROSS JOIN (
                    VALUES
                      (0, 'viewer'),
                      (1, 'editor')
                  ) AS "v20" ("arm", "v1")
                WHERE
                  "rel_module_root_folder_14"."module" IS NOT NULL
                  AND "rel_module_root_folder_14"."item_id" = "rel_is_within_4"."ancestor_id"
                  AND "rel_has_org_role_15"."role" IN ('staff'::text, 'admin'::text)
                  AND "rel_has_org_role_15"."user_id" = $1::uuid
                  AND "rel_has_org_role_15"."organization_id" = "rel_module_root_folder_14"."organization_id"
                  AND "a16"."v0" = "rel_module_root_folder_14"."organization_id"
                  AND (
                    (
                      "v20"."arm" = 0
                      AND "rel_module_root_folder_14"."module" = 'org_files'
                    )
                    OR (
                      "v20"."arm" = 1
                      AND "rel_module_root_folder_14"."module" = 'shared_templates'
                    )
                  )
                  AND "v20"."v1" IN ('viewer'::text, 'editor'::text)
              )
            )
          )
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "public"."items" AS "rel_is_folder_21"
        WHERE
          "rel_is_folder_21"."kind" = 'folder'
          AND "rel_is_folder_21"."id" = "rel_belongs_to_3"."id"
          AND (
            EXISTS (
              SELECT
                1
              FROM
                "public"."team_roles" AS "rel_has_team_role_22"
                CROSS JOIN "public"."team_root_folders" AS "rel_team_root_folder_23"
              WHERE
                "rel_has_team_role_22"."user_id" = $1::uuid
                AND "rel_team_root_folder_23"."item_id" = "rel_belongs_to_3"."id"
                AND "rel_team_root_folder_23"."team_id" = "rel_has_team_role_22"."team_id"
                AND "rel_has_team_role_22"."role" IN ('member'::text, 'lead'::text)
            )
            OR EXISTS (
              SELECT
                1
              FROM
                "public"."archive_root_folders" AS "rel_archive_root_folder_24"
              WHERE
                "rel_archive_root_folder_24"."item_id" = "rel_belongs_to_3"."id"
                AND "rel_archive_root_folder_24"."user_id" = $1::uuid
            )
            OR EXISTS (
              SELECT
                1
              FROM
                "public"."module_root_folders" AS "rel_module_root_folder_25"
                CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_26"
                CROSS JOIN unnest($2::uuid[]) AS "a27" ("v0")
              WHERE
                "rel_module_root_folder_25"."module" IS NOT NULL
                AND "rel_module_root_folder_25"."item_id" = "rel_belongs_to_3"."id"
                AND "rel_has_org_role_26"."role" IS NOT NULL
                AND "rel_has_org_role_26"."user_id" = $1::uuid
                AND "rel_has_org_role_26"."organization_id" = "rel_module_root_folder_25"."organization_id"
                AND "a27"."v0" = "rel_module_root_folder_25"."organization_id"
                AND (
                  (
                    "rel_has_org_role_26"."role" IN ('staff'::text, 'admin'::text)
                    AND "rel_module_root_folder_25"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
                  )
                  OR "rel_module_root_folder_25"."module" = 'workspaces'
                )
            )
            OR EXISTS (
              SELECT
                1
              FROM
                "public"."organization_system_folders" AS "rel_org_system_folder_31"
                CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_32"
                CROSS JOIN unnest($2::uuid[]) AS "a33" ("v0")
              WHERE
                "rel_org_system_folder_31"."item_id" = "rel_belongs_to_3"."id"
                AND "rel_has_org_role_32"."role" IN ('staff'::text, 'admin'::text)
                AND "rel_has_org_role_32"."user_id" = $1::uuid
                AND "rel_has_org_role_32"."organization_id" = "rel_org_system_folder_31"."organization_id"
                AND "a33"."v0" = "rel_org_system_folder_31"."organization_id"
            )
          )
      )
    )
    AND NOT (
      EXISTS (
        SELECT
          1
        FROM
          "public"."suspended_users" AS "rel_is_suspended_35"
        WHERE
          "rel_is_suspended_35"."user_id" = $1::uuid
      )
    )
)
-- Parameters: ["00000000-0000-0000-0000-000000000091","{\"00000000-0000-0000-0000-000000000098\"}"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"uuid"},{"kind":"context-array","predicate":"verdict_runtime_org_id","tags":[null],"argumentPosition":0,"arrayComponent":"value"}]
