'use strict';

/**
 * glab-stand-in.js — a stand-in for GitLab's own command-line tool, for the tests: it answers what GitLab would for
 * one project (example/my-site), writes down every way it was asked (the host it was given first), and keeps what a
 * merge request was opened with. Nothing here reaches a GitLab.
 */

const FAKE_GLAB = `#!/bin/sh
HERE="$(dirname "$0")"
printf '%s %s\\n' "\${GITLAB_HOST:-none}" "$*" >> "$HERE/glab-asked"
if [ -f "$HERE/glab-signed-out" ]; then echo 'glab: 401 Unauthorized. Run glab auth login' >&2; exit 1; fi
if [ "$1 $2" = "auth status" ]; then
  # as the real one does: on the error side, each host at the margin
  printf 'gitlab.com\\n  \\033[32m✓\\033[0m Logged in to gitlab.com as me (keyring)\\n  ✓ Token found: ******\\ngit.example.org\\n  ✓ Logged in to git.example.org as me\\n' >&2
  exit 0
fi
if [ "$1 $2" = "mr create" ]; then
  if [ -f "$HERE/glab-not-pushed" ]; then echo 'could not find any commits between main and feat/hours' >&2; exit 1; fi
  : > "$HERE/mr-created"
  for arg in "$@"; do printf '%s\\n' "$arg" >> "$HERE/mr-created"; done
  echo "Creating merge request for feat/hours into main in example/my-site"
  echo "!12 Add the opening hours (feat/hours)"
  echo " https://gitlab.com/example/my-site/-/merge_requests/12"
  exit 0
fi
[ "$1" = "api" ] || exit 1
STATUS=failed; [ -f "$HERE/pipeline-passed" ] && STATUS=success
STATE=opened; [ -f "$HERE/mr-merged" ] && STATE=merged
case "$2" in
  projects/example%2Fmy-site/issues\\?*)
    cat <<'JSON'
[{"iid":7,"title":"Show the opening hours on the contact page","labels":["bug"],"web_url":"https://gitlab.com/example/my-site/-/issues/7"},
 {"iid":9,"title":"A footer with the address","labels":[],"web_url":"https://gitlab.com/example/my-site/-/issues/9"}]
JSON
    ;;
  projects/example%2Fmy-site/merge_requests\\?state=opened*)
    cat <<'JSON'
[{"iid":14,"title":"A footer with the address","source_branch":"feat/footer","target_branch":"main","source_project_id":3,"target_project_id":3,
  "draft":true,"author":{"username":"ana"},"web_url":"https://gitlab.com/example/my-site/-/merge_requests/14"},
 {"iid":15,"title":"The hours, from a copy","source_branch":"main","target_branch":"main","source_project_id":8,"target_project_id":3,
  "work_in_progress":false,"author":{"username":"rui"},"web_url":"https://gitlab.com/example/my-site/-/merge_requests/15"}]
JSON
    ;;
  projects/example%2Fmy-site/merge_requests\\?source_branch=feat%2Fhours*)
    if [ -f "$HERE/mr-created" ]; then echo '[{"iid":12,"title":"Add the opening hours","state":"'$STATE'"}]'; else echo '[]'; fi
    ;;
  projects/example%2Fmy-site/merge_requests\\?source_branch=*) echo '[]' ;;
  projects/example%2Fmy-site/merge_requests/12)
    cat <<JSON
{"iid":12,"title":"Add the opening hours","state":"$STATE","draft":false,"web_url":"https://gitlab.com/example/my-site/-/merge_requests/12",
 "detailed_merge_status":"requested_changes","head_pipeline":{"id":77,"status":"$STATUS"}}
JSON
    ;;
  projects/example%2Fmy-site/pipelines/77/jobs\\?*) echo '[{"name":"unit tests"},{"name":"lint"},{"name":"unit tests"}]' ;;
  projects/example%2Fmy-site/merge_requests/12/discussions\\?*)
    cat <<'JSON'
[{"notes":[{"system":true,"body":"added 1 commit","resolvable":false}]},
 {"notes":[{"author":{"username":"ana"},"body":"Thanks for this.","resolvable":false,"created_at":"2026-12-22T09:59:00Z"}]},
 {"notes":[{"author":{"username":"ana"},"body":"Saturday is missing.","resolvable":true,"resolved":false,"created_at":"2026-12-22T10:00:00Z",
   "position":{"new_path":"hours.md","new_line":3}}]},
 {"notes":[{"author":{"username":"ana"},"body":"Answered already.","resolvable":true,"resolved":true,"created_at":"2026-12-22T10:00:00Z",
   "position":{"new_path":"README.md","new_line":1}}]},
 {"notes":[{"author":{"username":"ana"},"body":"Close, one thing left.","resolvable":true,"resolved":false,"created_at":"2026-12-22T10:01:00Z"}]}]
JSON
    ;;
  *) echo '{"message":"404 Not found"}' >&2; exit 1 ;;
esac
exit 0
`;

module.exports = { FAKE_GLAB };
