CREATE TABLE memberships (user_id TEXT, team_id TEXT);
CREATE INDEX memberships_user ON memberships(user_id);

CREATE TABLE grants (team_id TEXT, action TEXT);
CREATE INDEX grants_team ON grants(team_id);
