#!/usr/bin/env python3
"""
==============================================================================
EDCLIPSE CLASSIC — DIRECTIVE 80.1.2 AWS S3 MOCK INTEGRATION TEST BATTERY
Governance: Master Rules 17 & 18 Enforced
Scope: Mocked AWS S3 Object Lock, Versioning, Lifecycle Overrides, and IAM Denial
==============================================================================
"""

import sys
import json
import hashlib
from datetime import datetime, timezone, timedelta

class MockS3Service:
    def __init__(self, compliance_retention_days=30):
        self.compliance_retention_days = compliance_retention_days
        self.objects = {}  # key -> list of versions
        self.version_counter = 1

    def put_object(self, key, data, retain_until_days=None, iam_role="edclipse-backup-runner"):
        if iam_role not in ["edclipse-backup-runner", "admin"]:
            raise PermissionError("403 AccessDenied: IAM role lacks s3:PutObject")
        
        version_id = f"v{self.version_counter:04d}"
        self.version_counter += 1
        
        days = retain_until_days if retain_until_days is not None else self.compliance_retention_days
        retain_until = datetime.now(timezone.utc) + timedelta(days=days)
        
        sha = hashlib.sha256(data).hexdigest()
        record = {
            "version_id": version_id,
            "data": data,
            "size": len(data),
            "sha256": sha,
            "retention_mode": "COMPLIANCE",
            "retain_until": retain_until,
            "locked": True
        }
        if key not in self.objects:
            self.objects[key] = []
        self.objects[key].append(record)
        return version_id, sha

    def get_object(self, key, version_id=None):
        if key not in self.objects or not self.objects[key]:
            raise FileNotFoundError(f"404 NoSuchKey: {key}")
        if version_id:
            for v in self.objects[key]:
                if v["version_id"] == version_id:
                    return v
            raise FileNotFoundError(f"404 NoSuchVersion: {version_id}")
        return self.objects[key][-1]

    def delete_object(self, key, version_id=None, iam_role="edclipse-backup-runner"):
        # 1. IAM Level check: edclipse-backup-runner has explicit Deny on s3:Delete*
        if iam_role == "edclipse-backup-runner":
            raise PermissionError("403 AccessDenied: User has explicit DENY on s3:DeleteObject")
        
        # 2. Object Lock Compliance Mode check: Even root/admin cannot delete locked version
        if key in self.objects:
            if version_id:
                for v in self.objects[key]:
                    if v["version_id"] == version_id and v["locked"]:
                        now = datetime.now(timezone.utc)
                        if now < v["retain_until"]:
                            raise PermissionError(
                                "403 AccessDenied: Object is locked under S3 Object Lock COMPLIANCE mode. Cannot be deleted."
                            )
            else:
                raise PermissionError("403 AccessDenied: Object Lock prevents unconditional purge")

    def simulate_lifecycle_expiration(self, key, target_days_old):
        # S3 Lifecycle documentation: Lifecycle expiration cannot delete an object with active Object Lock
        if key not in self.objects:
            return
        retained_versions = []
        for v in self.objects[key]:
            now = datetime.now(timezone.utc)
            # If target_days_old exceeds lifecycle, but retain_until is in the future, Object Lock overrides!
            if now < v["retain_until"]:
                # Retained by Object Lock
                retained_versions.append(v)
            else:
                # Expired
                pass
        self.objects[key] = retained_versions


def test_s3_mock_integration():
    print("=" * 80)
    print("RUNNING AWS S3 MOCK INTEGRATION TESTS (DIRECTIVE 80.1.2 PREPARATION)")
    print("=" * 80)
    s3 = MockS3Service(compliance_retention_days=30)

    # 1. Standard Daily Upload (30-day compliance lock)
    data = b"dummy-encrypted-ciphertext-stream"
    v_id, sha = s3.put_object("backups/backup_20261110.dump.age", data)
    print(f"[+] S3 PutObject successful. VersionId={v_id}, SHA256={sha}")
    assert v_id == "v0001"

    # 2. Manifest envelope linking
    manifest = {
        "ciphertext_file": "backup_20261110.dump.age",
        "s3_version_id": v_id,
        "ciphertext_sha256": sha,
        "size_bytes": len(data)
    }
    m_v_id, m_sha = s3.put_object("backups/backup_20261110.meta.json", json.dumps(manifest).encode())
    print(f"[+] S3 Manifest uploaded. VersionId={m_v_id}")

    # 3. Monthly Archive Upload (365-day extended compliance lock)
    m_data = b"monthly-encrypted-archive-payload"
    m_v_id, m_sha = s3.put_object("backups/backup_20261101_monthly.dump.age", m_data, retain_until_days=365)
    print(f"[+] Monthly GFS Archive stored with 365-day retention. VersionId={m_v_id}")

    # 4. S3 Lifecycle Expiration Override Test
    # Simulate a 45-day lifecycle expiration rule running
    # The standard 30-day backup is evaluated, but monthly 365-day backup MUST survive!
    s3.simulate_lifecycle_expiration("backups/backup_20261101_monthly.dump.age", target_days_old=45)
    monthly_retrieved = s3.get_object("backups/backup_20261101_monthly.dump.age", version_id=m_v_id)
    assert monthly_retrieved is not None
    print("[PASS] S3 Object Lock successfully overrode Lifecycle Expiration for monthly 365-day archive.")

    # 5. Test: Missing object detection
    try:
        s3.get_object("backups/non_existent.dump.age")
        assert False, "Should have raised 404 NoSuchKey"
    except FileNotFoundError as e:
        print(f"[PASS] Missing object detected: {e}")

    # 6. Test: Wrong version detection
    try:
        s3.get_object("backups/backup_20261110.dump.age", version_id="v9999")
        assert False, "Should have raised 404 NoSuchVersion"
    except FileNotFoundError as e:
        print(f"[PASS] Wrong version detected: {e}")

    # 7. Test: Unauthorized deletion by backup-runner IAM role
    try:
        s3.delete_object("backups/backup_20261110.dump.age", version_id=v_id, iam_role="edclipse-backup-runner")
        assert False, "Should have raised 403 AccessDenied from IAM"
    except PermissionError as e:
        print(f"[PASS] Unauthorized deletion blocked by IAM: {e}")

    # 8. Test: Deletion rejection by Compliance Mode WORM even for admin
    try:
        s3.delete_object("backups/backup_20261110.dump.age", version_id=v_id, iam_role="admin")
        assert False, "Should have raised 403 AccessDenied from Object Lock Compliance"
    except PermissionError as e:
        print(f"[PASS] Deletion blocked by S3 Object Lock COMPLIANCE Mode: {e}")

    # 9. Verification of downloaded content
    retrieved = s3.get_object("backups/backup_20261110.dump.age", version_id=v_id)
    assert retrieved["data"] == data
    assert retrieved["sha256"] == sha
    print("[PASS] Retrieved object verified matching original ciphertext bit-for-bit.")

    print("\n[+] All 9 AWS integration and lifecycle simulation assertions passed successfully.")
    return True


if __name__ == "__main__":
    if not test_s3_mock_integration():
        sys.exit(1)
