WITH RECURSIVE
  "verdict_walk_0" ("t0_value", "t1_value", "witness") AS (
    (
      SELECT
        "s1"."user_id" COLLATE "C" AS "t0_value",
        "s1"."document_id" COLLATE "C" AS "t1_value",
        jsonb_build_array(
          'readable',
          0,
          jsonb_build_array(
            jsonb_build_array('identity:User', ("s1"."user_id")::text),
            jsonb_build_array('identity:Document', ("s1"."document_id")::text)
          ),
          jsonb_build_array(
            jsonb_build_array(
              'user',
              jsonb_build_array('identity:User', ("s1"."user_id")::text)
            ),
            jsonb_build_array(
              'document',
              jsonb_build_array('identity:Document', ("s1"."document_id")::text)
            )
          ),
          jsonb_build_array(
            jsonb_build_array(
              'direct_grant',
              -1,
              jsonb_build_array(
                jsonb_build_array('identity:User', ("s1"."user_id")::text),
                jsonb_build_array('identity:Document', ("s1"."document_id")::text)
              ),
              jsonb_build_array(),
              jsonb_build_array()
            )
          )
        ) AS "witness"
      FROM
        "public"."direct_grants" AS "s1"
      WHERE
        "s1"."user_id" IS NOT NULL
        AND "s1"."document_id" IS NOT NULL
        AND NOT EXISTS (
          SELECT
            1
          FROM
            jsonb_path_query(
              jsonb_build_array(
                'direct_grant',
                -1,
                jsonb_build_array(
                  jsonb_build_array('identity:User', ("s1"."user_id")::text),
                  jsonb_build_array('identity:Document', ("s1"."document_id")::text)
                ),
                jsonb_build_array(),
                jsonb_build_array()
              ),
              'strict $.** ? (@.type() == "array" && @[0] == $name)',
              jsonb_build_object('name', 'readable')
            ) AS witness_node
          WHERE
            witness_node -> 2 = jsonb_build_array(
              jsonb_build_array('identity:User', ("s1"."user_id")::text),
              jsonb_build_array('identity:Document', ("s1"."document_id")::text)
            )
        )
      UNION
      SELECT
        "s2"."user_id" COLLATE "C" AS "t0_value",
        "s2"."document_id" COLLATE "C" AS "t1_value",
        jsonb_build_array(
          'readable',
          0,
          jsonb_build_array(
            jsonb_build_array('identity:User', ("s2"."user_id")::text),
            jsonb_build_array('identity:Document', ("s2"."document_id")::text)
          ),
          jsonb_build_array(
            jsonb_build_array(
              'user',
              jsonb_build_array('identity:User', ("s2"."user_id")::text)
            ),
            jsonb_build_array(
              'document',
              jsonb_build_array('identity:Document', ("s2"."document_id")::text)
            )
          ),
          jsonb_build_array(
            jsonb_build_array(
              'shared_grant',
              -1,
              jsonb_build_array(
                jsonb_build_array('identity:User', ("s2"."user_id")::text),
                jsonb_build_array('identity:Document', ("s2"."document_id")::text)
              ),
              jsonb_build_array(),
              jsonb_build_array()
            )
          )
        ) AS "witness"
      FROM
        "public"."shared_grants" AS "s2"
      WHERE
        "s2"."user_id" IS NOT NULL
        AND "s2"."document_id" IS NOT NULL
        AND NOT EXISTS (
          SELECT
            1
          FROM
            jsonb_path_query(
              jsonb_build_array(
                'shared_grant',
                -1,
                jsonb_build_array(
                  jsonb_build_array('identity:User', ("s2"."user_id")::text),
                  jsonb_build_array('identity:Document', ("s2"."document_id")::text)
                ),
                jsonb_build_array(),
                jsonb_build_array()
              ),
              'strict $.** ? (@.type() == "array" && @[0] == $name)',
              jsonb_build_object('name', 'readable')
            ) AS witness_node
          WHERE
            witness_node -> 2 = jsonb_build_array(
              jsonb_build_array('identity:User', ("s2"."user_id")::text),
              jsonb_build_array('identity:Document', ("s2"."document_id")::text)
            )
        )
    )
    UNION
    SELECT
      "hop6"."t0_value",
      "hop6"."t1_value",
      "hop6"."witness"
    FROM
      "verdict_walk_0" AS "w5"
      CROSS JOIN LATERAL (
        SELECT
          "w5"."t0_value" COLLATE "C" AS "t0_value",
          "s3"."child" COLLATE "C" AS "t1_value",
          jsonb_build_array(
            'readable',
            1,
            jsonb_build_array(
              jsonb_build_array('identity:User', ("w5"."t0_value")::text),
              jsonb_build_array('identity:Document', ("s3"."child")::text)
            ),
            jsonb_build_array(
              jsonb_build_array(
                'document',
                jsonb_build_array('identity:Document', ("s3"."child")::text)
              ),
              jsonb_build_array(
                'ancestor',
                jsonb_build_array('identity:Document', ("s3"."parent")::text)
              ),
              jsonb_build_array(
                'user',
                jsonb_build_array('identity:User', ("w5"."t0_value")::text)
              )
            ),
            jsonb_build_array(
              jsonb_build_array(
                'parent',
                -1,
                jsonb_build_array(
                  jsonb_build_array('identity:Document', ("s3"."child")::text),
                  jsonb_build_array('identity:Document', ("s3"."parent")::text)
                ),
                jsonb_build_array(),
                jsonb_build_array()
              ),
              "w5"."witness"
            )
          ) AS "witness"
        FROM
          "public"."parents" AS "s3"
        WHERE
          "s3"."child" IS NOT NULL
          AND "s3"."parent" IS NOT NULL
          AND "w5"."t1_value" = "s3"."parent"
          AND NOT EXISTS (
            SELECT
              1
            FROM
              jsonb_path_query(
                jsonb_build_array(
                  'parent',
                  -1,
                  jsonb_build_array(
                    jsonb_build_array('identity:Document', ("s3"."child")::text),
                    jsonb_build_array('identity:Document', ("s3"."parent")::text)
                  ),
                  jsonb_build_array(),
                  jsonb_build_array()
                ),
                'strict $.** ? (@.type() == "array" && @[0] == $name)',
                jsonb_build_object('name', 'readable')
              ) AS witness_node
            WHERE
              witness_node -> 2 = jsonb_build_array(
                jsonb_build_array('identity:User', ("w5"."t0_value")::text),
                jsonb_build_array('identity:Document', ("s3"."child")::text)
              )
          )
          AND NOT EXISTS (
            SELECT
              1
            FROM
              jsonb_path_query(
                "w5"."witness",
                'strict $.** ? (@.type() == "array" && @[0] == $name)',
                jsonb_build_object('name', 'readable')
              ) AS witness_node
            WHERE
              witness_node -> 2 = jsonb_build_array(
                jsonb_build_array('identity:User', ("w5"."t0_value")::text),
                jsonb_build_array('identity:Document', ("s3"."child")::text)
              )
          )
        OFFSET
          0
      ) AS "hop6"
  )
SELECT
  jsonb_build_array(
    'allow',
    2,
    jsonb_build_array(
      jsonb_build_array('identity:User', ("r7"."t0_value")::text),
      jsonb_build_array('string', ('read')::text),
      jsonb_build_array('identity:Document', ("r7"."t1_value")::text)
    ),
    jsonb_build_array(
      jsonb_build_array(
        'user',
        jsonb_build_array('identity:User', ("r7"."t0_value")::text)
      ),
      jsonb_build_array(
        'document',
        jsonb_build_array('identity:Document', ("r7"."t1_value")::text)
      )
    ),
    jsonb_build_array("r7"."witness")
  ) AS "proof_steps"
FROM
  "verdict_walk_0" AS "r7"
WHERE
  "r7"."t0_value" = $1::text
  AND 'read' = $2::text
  AND "r7"."t1_value" = $3::text
-- Parameters: ["alice","read","leaf"]
