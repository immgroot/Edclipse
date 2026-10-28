#!/usr/bin/env python3
import subprocess
import json
import sys
from datetime import datetime, timezone

# Cutover timestamp: 2026-10-28 12:24:02 UTC = 1793190242 Unix epoch approx
# Let's check cutover epoch
cutover_dt = datetime(2026, 10, 28, 12, 24, 2, tzinfo=timezone.utc)
cutover_ts = cutover_dt.timestamp()

print(f"Auditing Caddy access logs since cutover {cutover_dt.isoformat()} (ts: {cutover_ts})...")

proc = subprocess.Popen(['docker', 'exec', 'edclipse_caddy', 'cat', '/var/log/caddy/access.log'], stdout=subprocess.PIPE, text=True)

post_cutover_counts = {}
all_time_counts = {}
post_cutover_5xx = []
total_post_cutover = 0
total_all_time = 0

for line in proc.stdout:
    line = line.strip()
    if not line:
        continue
    try:
        entry = json.loads(line)
        status = entry.get('status')
        ts = entry.get('ts')
        total_all_time += 1
        all_time_counts[status] = all_time_counts.get(status, 0) + 1
        
        if ts and ts >= cutover_ts:
            total_post_cutover += 1
            post_cutover_counts[status] = post_cutover_counts.get(status, 0) + 1
            if status and status >= 500:
                post_cutover_5xx.append(entry)
    except Exception as e:
        continue

print(f"\n--- ALL-TIME LOGGED REQUESTS IN /var/log/caddy/access.log ---")
print(f"Total Requests: {total_all_time}")
for status in sorted(all_time_counts.keys()):
    print(f"  HTTP {status}: {all_time_counts[status]}")

print(f"\n--- POST-CUTOVER REQUESTS (Since 12:24:02 UTC) ---")
print(f"Total Requests: {total_post_cutover}")
for status in sorted(post_cutover_counts.keys()):
    print(f"  HTTP {status}: {post_cutover_counts[status]}")

print(f"\n--- 5xx STATUS AUDIT (POST-CUTOVER) ---")
print(f"Total 5xx responses: {len(post_cutover_5xx)}")
if post_cutover_5xx:
    for err in post_cutover_5xx:
        print(f"  URI: {err.get('request', {}).get('uri')} | Status: {err.get('status')} | Duration: {err.get('duration')}s")
else:
    print("  CONFIRMED: Exactly ZERO (0) 5xx responses observed since v1.26.0 cutover!")
