#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Deploy pəncərəsi (sahib qərarı 2026-12-21)
#
# Repo adətən PRIVATE qalır. Deploy anında bu skript onu MÜVƏQQƏTİ public edir
# ki, CI GitHub-un pulsuz + sürətli runner-lərində işləsin (~20-30 dəq, öz
# serverimizin runner-lərində ~1 saat 45 dəq əvəzinə). Deploy bitən kimi repo
# DƏRHAL yenidən private olur və CI öz runner-lərimizə (CI_RUNS_ON) qayıdır.
#
# Deploy job-u həmişə prod serverin öz self-hosted runner-ində işləyir — public/
# private bundan asılı deyil. Pəncərə yalnız TEST job-larını GitHub-a keçirir.
#
# İSTİFADƏ:
#   1) dəyişikliyi main-ə commit et (lokal), HƏLƏ push ETMƏ;
#   2) scripts/ops/deploy_window.sh
#      skript: pəncərəni açır → main-i push edir → CI+deploy-u gözləyir → bağlayır.
#
# PR-ı squash merge etmək üçün (push əvəzinə, pəncərənin içində):
#      EMS_PR=801 EMS_PR_HEAD=<yoxlanmış commit> scripts/ops/deploy_window.sh
#
# TƏHLÜKƏSİZLİK: trap EXIT — skript necə bitirsə bitsin (xəta, Ctrl-C, timeout),
# repo HƏR HALDA yenidən private edilir və CI_RUNS_ON bərpa olunur. Pəncərə qısa
# saxlanılır ki, kod minimal müddət açıq qalsın.
# ---------------------------------------------------------------------------
set -uo pipefail

REPO="${EMS_REPO:-equrbanov7/EducationManagementStudentArena}"
CI_LABEL='["ems-ci"]'                     # private halda CI öz runner-lərimizə
MAX_WAIT="${EMS_DEPLOY_MAX_WAIT:-3600}"    # ən çox 60 dəq gözlə; run BÜTÖV bitənə qədər (private-də pullu iş qalmasın)

CLOSE_TRIES="${EMS_CLOSE_TRIES:-540}"; CLOSE_SLEEP="${EMS_CLOSE_SLEEP:-20}"   # pəncərəni bağlama cəhdləri

log(){ echo "[deploy-window $(date -u +%H:%M:%S)] $*"; }

close_window(){
  # Pulsuz dəqiqə yalnız repo PUBLIC olanda pulsuzdur. Private-ə qayıtdıqdan
  # sonra GitHub-un runner-ində işləməyə davam edən iş PULLU olardı — ona görə
  # bağlamazdan əvvəl bitməmiş run (varsa) dayandırılır.
  if [ -n "${RUN:-}" ]; then
    st=$(gh run view "$RUN" -R "$REPO" --json status -q .status 2>/dev/null || echo "?")
    if [ "$st" != "completed" ]; then
      log "run $RUN hələ bitməyib ($st) — pullu dəqiqə yanmasın deyə dayandırılır"
      gh run cancel "$RUN" -R "$REPO" 2>/dev/null || true
      sleep 10
    fi
  fi
  log "pəncərə BAĞLANIR → repo private + CI_RUNS_ON bərpa"
  # İnternet kəsiləndə 3 cəhd (15 s) azdır: 2026-12-25-də repo əl ilə bağlanana qədər PUBLIC qaldı.
  # Ona görə nəticə TƏSDİQLƏNƏNƏ qədər təkrarlanır (standart 540 × 20 s = 3 saat).
  local vis="?" i
  for i in $(seq 1 "$CLOSE_TRIES"); do
    gh repo edit "$REPO" --visibility private --accept-visibility-change-consequences 2>/dev/null || true
    vis=$(gh repo view "$REPO" --json visibility -q .visibility 2>/dev/null || echo "?")
    if [ "$vis" = "PRIVATE" ] && gh variable set CI_RUNS_ON --body "$CI_LABEL" -R "$REPO" 2>/dev/null; then
      log "son vəziyyət: repo=PRIVATE, CI_RUNS_ON bərpa olundu"
      return 0
    fi
    log "bağlanmadı (cəhd $i, repo=$vis) — yenidən..."; sleep "$CLOSE_SLEEP"
  done
  log "‼️  DİQQƏT: pəncərə BAĞLANMADI (repo=$vis) — ƏL İLƏ: gh repo edit $REPO --visibility private; gh variable set CI_RUNS_ON --body '$CI_LABEL' -R $REPO"
  exit 1
}
trap close_window EXIT

# 1) Pəncərəni aç: testləri GitHub-hosted-a yönəlt, repo-nu public et
log "pəncərə AÇILIR → CI GitHub-hosted (pulsuz), repo public"
gh variable delete CI_RUNS_ON -R "$REPO" 2>/dev/null || true
gh repo edit "$REPO" --visibility public --accept-visibility-change-consequences

# 2) Deploy tətiyi: main-i push et
PUSH_SRC="${EMS_PUSH_SRC:-main}"   # məs. EMS_PUSH_SRC=HEAD (worktree-dən)
SHA=$(git rev-parse "$PUSH_SRC") || { log "$PUSH_SRC tapılmadı"; exit 1; }
[ -z "${EMS_PR:-}" ] || [ -n "${EMS_PR_HEAD:-}" ] || { log "EMS_PR üçün EMS_PR_HEAD (yoxlanmış commit) lazımdır"; exit 1; }
if [ -n "${EMS_PR:-}" ]; then log "PR $EMS_PR → main squash merge olunur..."; else log "$PUSH_SRC → main push olunur..."; fi
# Görünürlük dəyişəndən dərhal sonra GitHub repo-nu qısa müddət «disabled» göstərir (push 403 alır) —
# repo yenidən əlçatan olana qədər gözlə və push-u bir neçə dəfə təkrarla (2026-12-22 hadisəsi).
for i in $(seq 1 12); do
  vis=$(gh repo view "$REPO" --json visibility -q .visibility 2>/dev/null || echo "?")
  [ "$vis" = "PUBLIC" ] && git ls-remote origin HEAD >/dev/null 2>&1 && break
  log "repo hələ hazır deyil ($vis) — gözlənilir..."; sleep 10
done
PUSHED=""
for i in 1 2 3 4 5 6; do
  if [ -n "${EMS_PR:-}" ]; then
    # Yalnız yoxlanmış commit birləşir; cavab itsə də PR-ın öz vəziyyətinə baxılır (iki dəfə birləşməsin).
    gh pr merge "$EMS_PR" -R "$REPO" --squash --admin --match-head-commit "$EMS_PR_HEAD" || true
    SHA=$(gh pr view "$EMS_PR" -R "$REPO" --json state,mergeCommit -q 'select(.state=="MERGED")|.mergeCommit.oid' 2>/dev/null || echo "")
    if [ -n "$SHA" ]; then PUSHED=1; break; fi
  elif git push origin "$PUSH_SRC:refs/heads/main"; then PUSHED=1; break; fi
  log "push alınmadı (cəhd $i) — 20 s sonra yenidən"; sleep 20
done
[ -n "$PUSHED" ] || { log "push alınmadı — pəncərə bağlanır"; exit 1; }

# 3) Yeni run-u tap — YALNIZ öz commit-imizin run-u. «Ən son run» sorğusu bəzən köhnə run qaytarır:
#    2026-12-25-də 6 günlük run «success» sayıldı, pəncərə 20 saniyəyə bağlandı, deploy isə olmadı.
RUN=""
for i in $(seq 1 45); do
  RUN=$(gh run list -R "$REPO" --workflow ci.yml --branch main --event push --commit "$SHA" -L 1 --json databaseId -q '.[0].databaseId' 2>/dev/null || echo "")
  [ -n "$RUN" ] && break
  sleep 4
done
[ -n "$RUN" ] || { log "$SHA üçün CI run tapılmadı — pəncərə bağlanır (run sonradan başlasa, ƏL İLƏ dayandır)"; exit 1; }
log "CI run $RUN izlənir: https://github.com/$REPO/actions/runs/$RUN"

# 4) CI + deploy bitənə qədər gözlə (maks MAX_WAIT)
s=$SECONDS
while :; do
  read -r status conclusion < <(gh run view "$RUN" -R "$REPO" --json status,conclusion -q '.status+" "+(.conclusion//"")' 2>/dev/null || echo "? ?")
  dep=$(gh run view "$RUN" -R "$REPO" --json jobs -q '.jobs[]|select(.name=="deploy-production")|.status+" "+(.conclusion//"")' 2>/dev/null || true)
  if [ "$status" = "completed" ]; then log "CI bitdi: $conclusion (deploy: ${dep:-yox})"; break; fi
  if [ "$dep" = "completed failure" ]; then log "deploy UĞURSUZ — köhnə versiya işləməyə davam edir (təhlükəsiz)"; break; fi
  if [ $((SECONDS-s)) -gt "$MAX_WAIT" ]; then log "TIMEOUT (${MAX_WAIT}s) — pəncərə TƏHLÜKƏSİZLİK üçün bağlanır"; break; fi
  sleep 20
done
# trap close_window avtomatik işə düşür
