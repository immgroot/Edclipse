#!/usr/bin/env python3
"""
==============================================================================
EDCLIPSE CLASSIC — DIRECTIVE 80.1 AWS S3 MOCK INTEGRATION TEST BATTERY
Governance: Master Rules 17 & 18 Enforced
Scope: Mocked AWS S3 Object Lock, Versioning, and IAM Denial Simulation
==============================================================================
"""

import sys
import json
import hashlib

class MockS3Service:
    def __init__(self, compliance_retention_days=30):
        self.compliance_retention_days = compliance_retention_days
        self.objects = {}  # key -> list of versions
        self.version_counter = 1

    def put_object(self, key, data, iam_role="edclipse-backup-runner"):
        # Check IAM permission
        if iam_role not in ["edclipse-backup-runner", "admin"]:
            raise PermissionError("403 AccessDenied: IAM role lacks s3:PutObject")
        
        version_id = f"v{self.version_counter:04d}"
        self.version_counter += 1
        
        sha = hashlib.sha256(data).hexdigest()
        record = {
            "version_id": version_id,
            "data": data,
            "size": len(data),
            "sha256": sha,
            "retention_mode": "COMPLIANCE",
            "retention_days": self.compliance_retention_days,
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
        return self.objects[key][-1]  # latest

    def delete_object(self, key, version_id=None, iam_role="edclipse-backup-runner"):
        # 1. IAM Level check: edclipse-backup-runner has explicit Deny on s3:Delete*
        if iam_role == "edclipse-backup-runner":
            raise PermissionError("403 AccessDenied: User has explicit DENY on s3:DeleteObject")
        
        # 2. Object Lock Compliance Mode check: Even root/admin cannot delete locked version
        if key in self.objects:
            if version_id:
                for v in self.objects[key]:
                    if v["version_id"] == version_id and v["locked"]:
                        raise PermissionError(
                            "403 AccessDenied: Object is locked under S3 Object Lock COMPLIANCE mode. Cannot be deleted."
                        )
            else:
                # Without version_id, standard S3 creates a DeleteMarker, but in compliance mode,
                # deleting version is blocked.
                raise PermissionError("403 AccessDenied: Object Lock prevents unconditional purge")


def test_s3_mock_integration():
    print("=" * 80)
    print("RUNNING AWS S3 MOCK INTEGRATION TESTS (STAGE 5 PREPARATION)")
    print("=" * 80)
    s3 = MockS3Service(compliance_retention_days=30)

    # 1. Successful upload with Version-Id capture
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

    # 3. Test: Missing object detection
    try:
        s3.get_object("backups/non_existent.dump.age")
        assert False, "Should have raised 404 NoSuchKey"
    except FileNotFoundError as e:
        print(f"[PASS] Missing object detected: {e}")

    # 4. Test: Wrong version detection
    try:
        s3.get_object("backups/backup_20261110.dump.age", version_id="v9999")
        assert False, "Should have raised 404 NoSuchVersion"
    except FileNotFoundError as e:
        print(f"[PASS] Wrong version detected: {e}")

    # 5. Test: Unauthorized deletion by backup-runner IAM role
    try:
        s3.delete_object("backups/backup_20261110.dump.age", version_id=v_id, iam_role="edclipse-backup-runner")
        assert False, "Should have raised 403 AccessDenied from IAM"
    except PermissionError as e:
        print(f"[PASS] Unauthorized deletion blocked by IAM: {e}")

    # 6. Test: Deletion rejection by Compliance Mode WORM even for admin
    try:
        s3.delete_object("backups/backup_20261110.dump.age", version_id=v_id, iam_role="admin")
        assert False, "Should have raised 403 AccessDenied from Object Lock Compliance"
    except PermissionError as e:
        print(f"[PASS] Deletion blocked by S3 Object Lock COMPLIANCE Mode: {e}")

    # 7. Verification of downloaded content
    retrieved = s3.get_object("backups/backup_20261110.dump.age", version_id=v_id)
    assert retrieved["data"] == data
    assert retrieved["sha256"] == sha
    print("[PASS] Retrieved object verified matching original ciphertext bit-for-bit.")

    print("\n[+] All 7 AWS integration simulation assertions passed successfully.")
    return True


if __name__ == "__main__":
    if not test_s3_mock_integration():
        sys.exit(1)
