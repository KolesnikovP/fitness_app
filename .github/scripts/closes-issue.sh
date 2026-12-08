#!/bin/sh
# Fails when a pull request from a branch named for an issue (feat/32-...,
# fix/17-...) has no closing keyword for it ("Closes #32") in its body or
# commits, so merging it would leave the issue open. Editing the body to add
# one re-runs it (.github/workflows/closes-issue.yml).
#
# Usage: closes-issue.sh <branch> <base-sha>, with the PR body in $PR_BODY.
set -eu
branch=$1
base=$2

n=$(printf '%s' "$branch" | sed -nE 's#^[a-z]+/([0-9]+)-.*#\1#p')
if [ -z "$n" ]; then
  echo "Branch $branch names no issue."
  exit 0
fi

if ! commits=$(git log --format=%B "$base..HEAD" 2>&1); then
  echo "::warning title=Issue check skipped::Couldn't read the PR's commits: $commits"
  commits=""
fi

# GitHub's closing keywords, an optional colon, and #<n> or owner/repo#<n>.
keyword='(close[sd]?|fix(e[sd])?|resolve[sd]?)'
pattern="(^|[^[:alnum:]_])$keyword:?[[:space:]]+([[:alnum:]_.-]+/[[:alnum:]_.-]+)?#$n([^0-9]|$)"
if printf '%s\n%s\n' "${PR_BODY:-}" "$commits" | grep -qiE "$pattern"; then
  echo "Closes #$n."
else
  echo "::error title=Issue left open::Branch $branch is for #$n, but neither the PR body nor its commits say \"Closes #$n\". Add it to the PR body, or merging won't close the issue."
  exit 1
fi
