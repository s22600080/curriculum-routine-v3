#!/usr/bin/env bash
# 백업 → 별도 DB 복원 → 행 수·스키마 비교 시험. 원본 DB는 읽기만 한다(pg_dump).
#
# 사용법:
#   SOURCE_DATABASE_URL=postgresql://... RESTORE_DATABASE_URL=postgresql://.../scratch \
#     scripts/backup_restore_drill.sh [덤프 저장 폴더]
#
# RESTORE_DATABASE_URL은 비어 있는 시험용 DB여야 한다. 원본과 같은 주소면 실행을 거부한다.
# 덤프에는 사용자 데이터와 비밀번호 해시가 들어 있으므로 시험이 끝나면 지우고 Git에 올리지 않는다.
set -euo pipefail

: "${SOURCE_DATABASE_URL:?SOURCE_DATABASE_URL을 설정하세요}"
: "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL을 설정하세요}"

if [ "$SOURCE_DATABASE_URL" = "$RESTORE_DATABASE_URL" ]; then
  echo "거부: 복원 대상이 원본과 같습니다." >&2
  exit 2
fi

OUT_DIR="${1:-$(mktemp -d)}"
DUMP="$OUT_DIR/drill-$(date +%Y%m%d-%H%M%S).dump"
trap '[ -f "$DUMP" ] && echo "덤프 파일: $DUMP (시험 후 직접 삭제하세요)" || true' EXIT

# 복원 대상이 비어 있는지 확인한다. 사용자 테이블이 하나라도 있으면 중단한다.
existing=$(psql "$RESTORE_DATABASE_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('public','cr')")
if [ "$existing" != "0" ]; then
  echo "거부: 복원 대상 DB가 비어 있지 않습니다 (테이블 $existing개)." >&2
  exit 2
fi

echo "1/4 덤프 생성"
# -n으로 스키마를 고르면 확장은 빠지므로 -e로 따로 넣는다. cr.slots의 겹침 제약이 btree_gist에 의존한다.
pg_dump --format=custom --no-owner --no-privileges --schema=public --schema=cr --extension=btree_gist --extension=pgcrypto "$SOURCE_DATABASE_URL" -f "$DUMP"

echo "2/4 시험 DB로 복원"
# 빈 DB에도 public 스키마는 이미 있으므로 목록에서 그 생성 문만 뺀다.
pg_restore -l "$DUMP" | grep -v -E '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public ' > "$OUT_DIR/restore.list"
pg_restore --no-owner --no-privileges --exit-on-error -L "$OUT_DIR/restore.list" -d "$RESTORE_DATABASE_URL" "$DUMP"

# 표 이름과 행 수를 한 줄씩 뽑는다. 새 테이블이 생겨도 자동으로 비교 대상이 된다.
snapshot() {
  local url="$1" t
  for t in $(psql "$url" -Atc "SELECT format('%I.%I', table_schema, table_name) FROM information_schema.tables WHERE table_schema IN ('public','cr') AND table_type='BASE TABLE' ORDER BY 1"); do
    printf '%s\t%s\n' "$t" "$(psql "$url" -Atc "SELECT count(*) FROM $t")"
  done
}

echo "3/4 행 수 비교"
snapshot "$SOURCE_DATABASE_URL" > "$OUT_DIR/source.counts"
snapshot "$RESTORE_DATABASE_URL" > "$OUT_DIR/restored.counts"
if ! diff -u "$OUT_DIR/source.counts" "$OUT_DIR/restored.counts"; then
  echo "실패: 행 수가 다릅니다. (덤프 이후 원본이 바뀌었다면 시험 중 쓰기를 멈추고 다시 실행하세요)" >&2
  exit 1
fi

echo "4/4 불변 원장 트리거 확인"
trg=$(psql "$RESTORE_DATABASE_URL" -Atc "SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='cr' AND c.relname='save_ledger' AND NOT t.tgisinternal")
src_trg=$(psql "$SOURCE_DATABASE_URL" -Atc "SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='cr' AND c.relname='save_ledger' AND NOT t.tgisinternal")
if [ "$trg" != "$src_trg" ]; then
  echo "실패: cr.save_ledger 트리거 수가 다릅니다 (원본 $src_trg, 복원 $trg)." >&2
  exit 1
fi

echo "통과: 표 $(wc -l < "$OUT_DIR/source.counts" | tr -d ' ')개의 행 수가 모두 같고, 원장 트리거 $trg개가 복원됐습니다."
