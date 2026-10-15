# EDCLIPSE DESKTOP — PHASE D3.3.4
## OFFICIAL PRODUCTION DEPLOYMENT PLAN

**Target Host:** Contabo Cloud VPS (Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, NVMe SSD)  
**Host Deployment Root:** `/home/edclipse/Edclipse`  
**Compose Configuration:** `docker-compose.prod.yml`  
**Containers:** `edclipse_web` (Next.js 15), `edclipse_postgres` (PostgreSQL 16), `edclipse_caddy` (Caddy 2.8)  
**Database Name:** `edclipse_prod` (User: `edclipse_admin`)  
**Network:** `edclipse_internal_net`  

---

## 1. PRE-DEPLOYMENT SAFETY CHECKLIST & READINESS GATE

Execute these commands via SSH on the Contabo VPS before initiating deployment:

```bash
# 1. SSH into production host
ssh deploy@edclipse-vps

# 2. Navigate to deployment root
cd /home/edclipse/Edclipse

# 3. Check disk space, memory, and system load
df -h /
free -m
uptime
# REQUIREMENT: Ensure '/' has at least 10 GB free disk space and >= 2 GB available RAM.

# 4. Confirm current container statuses
docker compose -f docker-compose.prod.yml ps
# REQUIREMENT: All containers (edclipse_web, edclipse_postgres, edclipse_caddy) must be 'healthy' / 'Up'.

# 5. Check live health endpoint
curl -fsS http://127.0.0.1:3000/api/health || { echo "CRITICAL: Live web container is unhealthy!"; exit 1; }
```

---

## 2. PRE-DEPLOYMENT BACKUP & ROLLBACK IMAGE PRESERVATION

Never deploy without preserving the active container image and taking an authoritative, verified database backup:

```bash
# 1. Capture current production commit SHA
CURRENT_COMMIT=$(git rev-parse --short HEAD)
echo "Current production commit: ${CURRENT_COMMIT}"

# 2. Preserve running web container image for instant rollback
docker tag edclipse-web:latest "edclipse-web:rollback-${CURRENT_COMMIT}"
echo "Tagged rollback image: edclipse-web:rollback-${CURRENT_COMMIT}"

# 3. Create verified PostgreSQL custom-format dump on host backup volume
mkdir -p /home/edclipse/edclipse-backups
BACKUP_FILE="/home/edclipse/edclipse-backups/edclipse_pre_d334_$(date +%Y%m%d_%H%M%S).dump"
docker exec edclipse_postgres pg_dump -U edclipse_admin -d edclipse_prod -Fc > "${BACKUP_FILE}"

# 4. Verify backup file size and table-of-contents integrity
ls -lh "${BACKUP_FILE}"
[ -s "${BACKUP_FILE}" ] || { echo "CRITICAL: Database dump is empty!"; exit 1; }
docker exec -i edclipse_postgres pg_restore --list < "${BACKUP_FILE}" | head -n 25 || { echo "CRITICAL: Backup archive corrupted!"; exit 1; }
echo "Authoritative database backup successfully verified: ${BACKUP_FILE}"
```

> [!CAUTION]
> **RESTRICTED RESTORE POLICY**: The database dump created above is an insurance policy against catastrophic NVMe storage failure. **DO NOT restore this dump to roll back application releases.** Application rollbacks are performed strictly via container swapping (see Rollback Plan).

---

## 3. STEP-BY-STEP DEPLOYMENT PROCEDURE

### Step 1: Pull Approved Git Release Commit
```bash
git fetch origin
git checkout main
git pull --ff-only origin main

# Confirm active SHA matches approved release commit
RELEASE_COMMIT=$(git rev-parse HEAD)
echo "Active release commit: ${RELEASE_COMMIT}"
```

### Step 2: Build the Next.js Production Docker Image
Building the Docker image before applying the database migration minimizes maintenance downtime:
```bash
docker compose -f docker-compose.prod.yml build --no-cache web
```

### Step 3: Apply Additive Database Migration
Apply the idempotent B-Tree index migration (`20261014120000_edclipse_7_0_phase_3_1_bunny_video_index`):
```bash
docker compose -f docker-compose.prod.yml run --rm migrate npx prisma migrate deploy
```
*Note: This creates index `Lecture_bunnyVideoId_idx` with `CREATE INDEX IF NOT EXISTS`. Zero locks, zero data mutation, 100% backward-compatible.*

### Step 4: Swap Application Container
Swap the running web container with the newly built release image:
```bash
docker compose -f docker-compose.prod.yml up -d --no-deps web
```
*Note: Next.js Node process boots in ~2-5 seconds. Caddy automatically proxies traffic as soon as port 3000 responds.*

---

## 4. POST-DEPLOYMENT VERIFICATION & HEALTH CHECKS

Execute these commands immediately after container recreation:

```bash
# 1. Verify container status (must be running / healthy)
docker compose -f docker-compose.prod.yml ps

# 2. Check local health endpoint
curl -fsS http://127.0.0.1:3000/api/health

# 3. Check public production domain through Caddy reverse proxy
curl -fsS https://edclipse.com/api/health

# 4. Verify Desktop Authorization Endpoint (must return HTTP 307 redirect with returnUrl)
curl -I "https://edclipse.com/auth/desktop-authorize?code_challenge=testchallenge123456789012345678901234567890&state=teststate12345678&redirect_uri=http%3A%2F%2F127.0.0.1%3A48201%2Fcallback"
# EXPECTED: HTTP/2 307 with location: /login?returnUrl=... (404 is PERMANENTLY RESOLVED)

# 5. Verify Unauthenticated Token Exchange (must return HTTP 400 Bad Request, NOT HTTP 401 Cookie Lockout)
curl -s -X POST https://edclipse.com/api/desktop/auth/token \
  -H "Content-Type: application/json" \
  -d '{"code":"test","code_verifier":"test"}' | grep "INVALID_REQUEST"
# EXPECTED: {"error":"INVALID_REQUEST","message":"Client device identifier is required."}

# 6. Check real-time application logs for any unexpected runtime anomalies
docker compose -f docker-compose.prod.yml logs --tail=50 web
```

---

## 5. RECOVERY & ABORT CRITERIA

If any of the following occur during post-deployment verification:
1. `https://edclipse.com/api/health` returns HTTP 5xx or fails to respond within 30 seconds.
2. `https://edclipse.com/auth/desktop-authorize` continues returning 404.
3. Unhandled runtime crashes or database connection exceptions appear in `docker compose logs web`.

**IMMEDIATELY EXECUTE THE APPLICATION-ONLY ROLLBACK PLAN.**
