#!/usr/bin/env bash
# End-to-end smoke test with curl against a running server.
# Usage: BASE=http://localhost:3000 ./scripts/e2e-curl.sh
set -u
BASE="${BASE:-http://localhost:3000}"
TMP="$(mktemp -d)"
S="$TMP/satya.jar"; A="$TMP/alex.jar"; P="$TMP/priya.jar"
pass=0; fail=0

check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "PASS  $1 (HTTP $3)"; pass=$((pass+1)); else echo "FAIL  $1 (expected $2, got $3)"; fail=$((fail+1)); fi
}
code() { curl -s -o "$TMP/body" -w '%{http_code}' "$@"; }
json() { node -e "const b=JSON.parse(require('fs').readFileSync('$TMP/body','utf8')); console.log($1)"; }

check "health" 200 "$(code "$BASE/api/health")"
check "unauthenticated /api/documents" 401 "$(code "$BASE/api/documents")"
check "login wrong password" 401 "$(code -H 'Content-Type: application/json' -d '{"email":"satya@demo.local","password":"nope"}' "$BASE/api/auth/login")"
check "login satya" 200 "$(code -c "$S" -H 'Content-Type: application/json' -d '{"email":"satya@demo.local","password":"demo1234"}' "$BASE/api/auth/login")"
check "GET /api/auth/me as satya" 200 "$(code -b "$S" "$BASE/api/auth/me")"
echo "      me: $(json 'b.user.name')"

check "list documents" 200 "$(code -b "$S" "$BASE/api/documents")"
echo "      owned: $(json 'b.owned.map(d=>d.title).join(" | ")')"
echo "      shared with me: $(json 'b.shared.map(d=>d.title+" ["+d.role+" from "+d.owner.name+"]").join(" | ")')"

check "create document" 201 "$(code -b "$S" -H 'Content-Type: application/json' -d '{"title":"Curl test doc","content":"<h1>Hello</h1><p><strong>bold</strong></p><script>alert(1)<\/script>"}' "$BASE/api/documents")"
DOC=$(json 'b.document.id'); echo "      id=$DOC content=$(json 'b.document.content')"
check "rename + explicit save (snapshot)" 200 "$(code -b "$S" -X PUT -H 'Content-Type: application/json' -d '{"title":"Curl test doc (renamed)","content":"<h1>Hello</h1><ul><li>item</li></ul>","snapshot":true}' "$BASE/api/documents/$DOC")"
echo "      title=$(json 'b.document.title') snapshotCreated=$(json 'b.snapshotCreated')"

printf '# Imported plan\n\nSome **bold** text.\n\n- one\n- two\n' > "$TMP/plan.md"
check "upload .md" 201 "$(code -b "$S" -F "file=@$TMP/plan.md" "$BASE/api/documents/upload")"
echo "      content=$(json 'b.document.content.replace(/\n/g,"")')"
printf 'Line one\nline two\n\nSecond paragraph\n' > "$TMP/notes.txt"
check "upload .txt" 201 "$(code -b "$S" -F "file=@$TMP/notes.txt" "$BASE/api/documents/upload")"
echo "      content=$(json 'b.document.content')"
printf 'x' > "$TMP/image.png"
check "upload .png rejected" 415 "$(code -b "$S" -F "file=@$TMP/image.png" "$BASE/api/documents/upload")"
echo "      error=$(json 'b.error')"
head -c 2097153 /dev/zero | tr '\0' 'a' > "$TMP/big.txt"
check "upload >2 MB rejected" 413 "$(code -b "$S" -F "file=@$TMP/big.txt" "$BASE/api/documents/upload")"
echo "      error=$(json 'b.error')"

check "login alex" 200 "$(code -c "$A" -H 'Content-Type: application/json' -d '{"email":"alex@demo.local","password":"demo1234"}' "$BASE/api/auth/login")"
check "login priya" 200 "$(code -c "$P" -H 'Content-Type: application/json' -d '{"email":"priya@demo.local","password":"demo1234"}' "$BASE/api/auth/login")"
check "alex before share -> 403" 403 "$(code -b "$A" "$BASE/api/documents/$DOC")"
check "share with alex as editor" 201 "$(code -b "$S" -H 'Content-Type: application/json' -d '{"email":"alex@demo.local","role":"editor"}' "$BASE/api/documents/$DOC/shares")"
check "share with priya as viewer" 201 "$(code -b "$S" -H 'Content-Type: application/json' -d '{"email":"priya@demo.local","role":"viewer"}' "$BASE/api/documents/$DOC/shares")"
echo "      shares: $(json 'b.shares.map(s=>s.email+"="+s.role).join(", ")')"

check "alex (editor) reads shared doc" 200 "$(code -b "$A" "$BASE/api/documents/$DOC")"
echo "      role=$(json 'b.document.role') owner=$(json 'b.document.owner.name')"
check "alex sees it under Shared with me" 200 "$(code -b "$A" "$BASE/api/documents")"
echo "      shared: $(json 'b.shared.map(d=>d.title+" ["+d.role+"]").join(" | ")')"
check "alex (editor) saves" 200 "$(code -b "$A" -X PUT -H 'Content-Type: application/json' -d '{"content":"<p>Edited by Alex</p>"}' "$BASE/api/documents/$DOC")"
check "alex (editor) delete -> 403" 403 "$(code -b "$A" -X DELETE "$BASE/api/documents/$DOC")"
check "alex (editor) manage shares -> 403" 403 "$(code -b "$A" -H 'Content-Type: application/json' -d '{"email":"priya@demo.local","role":"editor"}' "$BASE/api/documents/$DOC/shares")"
check "priya (viewer) reads" 200 "$(code -b "$P" "$BASE/api/documents/$DOC")"
check "priya (viewer) edit -> 403" 403 "$(code -b "$P" -X PUT -H 'Content-Type: application/json' -d '{"content":"<p>x</p>"}' "$BASE/api/documents/$DOC")"
check "versions list" 200 "$(code -b "$S" "$BASE/api/documents/$DOC/versions")"
echo "      versions: $(json 'b.versions.length')"
check "export markdown" 200 "$(code -b "$S" "$BASE/api/documents/$DOC/export?format=md")"
echo "      md: $(tr '\n' ' ' < "$TMP/body")"
check "revoke priya" 200 "$(code -b "$S" -X DELETE "$BASE/api/documents/$DOC/shares/3")"
check "priya after revoke -> 403" 403 "$(code -b "$P" "$BASE/api/documents/$DOC")"
check "owner deletes doc" 200 "$(code -b "$S" -X DELETE "$BASE/api/documents/$DOC")"
check "logout" 200 "$(code -b "$S" -c "$S" -X POST "$BASE/api/auth/logout")"
check "after logout -> 401" 401 "$(code -b "$S" "$BASE/api/auth/me")"
check "frontend index.html served" 200 "$(code "$BASE/")"

rm -rf "$TMP"
echo "----"; echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
