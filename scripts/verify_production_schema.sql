-- ==============================================================================
-- EDCLIPSE — PRODUCTION HISTORICAL SCHEMA VERIFICATION SCRIPT
-- ==============================================================================
-- Purpose:
-- Read-only audit of all schema objects introduced by the first two historical
-- migrations (20261003000000_wallet_eras and 20261003120000_staff_operations_2_0).
--
-- Invariants:
-- 1. Strictly read-only: Enforced by BEGIN TRANSACTION READ ONLY.
-- 2. Zero modifications: Zero DDL, zero DML, zero temporary tables, zero views.
-- 3. Zero sensitive data: Only queries PostgreSQL system catalogs.
-- 4. Granular verification: Validates table existence, column data types,
--    exact foreign key source/target tables, columns, and ON DELETE actions,
--    table-bound unique constraints, and partial unique index predicates.
-- ==============================================================================

BEGIN TRANSACTION READ ONLY;

\pset pager off

WITH 
-- 1. EXPECTED TABLES (13 total)
expected_tables(migration, obj_type, tbl_name) AS (
    VALUES
    ('Migration 1 (Wallet Era)', 'TABLE', 'WalletEra'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'StaffBranch'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'StaffRole'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'StaffTeam'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'StaffTeamMembership'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'TemporaryPermissionGrant'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'PermissionRequest'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'StaffDelegation'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'BreakGlassSession'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'SensitiveActionApproval'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'StaffAvailability'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'SavedSupportView'),
    ('Migration 2 (Staff RBAC)', 'TABLE', 'SlaPolicy')
),
audit_tables AS (
    SELECT 
        e.migration,
        e.obj_type,
        e.tbl_name AS object_name,
        CASE 
            WHEN t.table_name IS NOT NULL THEN 'MATCH' 
            ELSE 'MISSING' 
        END AS status,
        CASE 
            WHEN t.table_name IS NOT NULL THEN 'Table exists in public schema' 
            ELSE 'Table missing from public schema' 
        END AS details
    FROM expected_tables e
    LEFT JOIN information_schema.tables t 
        ON t.table_schema = 'public' AND t.table_name = e.tbl_name
),

-- 2. EXPECTED COLUMNS (27 total)
expected_columns(migration, obj_type, tbl_name, col_name, expected_type) AS (
    VALUES
    -- Migration 1 additions
    ('Migration 1 (Wallet Era)', 'COLUMN', 'WalletTransaction', 'walletEraId', 'text'),
    ('Migration 1 (Wallet Era)', 'COLUMN', 'Payment', 'walletEraId', 'text'),
    ('Migration 1 (Wallet Era)', 'COLUMN', 'SupportConversation', 'lastStudentReadAt', 'timestamp without time zone'),
    ('Migration 1 (Wallet Era)', 'COLUMN', 'SupportConversation', 'lastStaffReadAt', 'timestamp without time zone'),
    -- Migration 2 additions on User
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'User', 'staffBranchId', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'User', 'staffRoleId', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'User', 'staffStatus', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'User', 'staffRemovalReason', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'User', 'staffSuspensionReason', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'User', 'isBreakGlassEligible', 'boolean'),
    -- Migration 2 additions on PlatformInvitation
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'PlatformInvitation', 'branchCode', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'PlatformInvitation', 'primaryTeamCode', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'PlatformInvitation', 'revokedAt', 'timestamp without time zone'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'PlatformInvitation', 'revokedByAdminId', 'text'),
    -- Migration 2 additions on SupportConversation
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'teamId', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'firstResponseTarget', 'timestamp without time zone'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'resolutionTarget', 'timestamp without time zone'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'firstResponseAt', 'timestamp without time zone'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'slaStatus', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'handoverSummary', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'lastHandoverAt', 'timestamp without time zone'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SupportConversation', 'lastHandoverByStaffId', 'text'),
    -- Migration 2 additions on created tables
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'StaffRole', 'parentRoleId', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'StaffTeam', 'assignmentStrategy', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'StaffTeam', 'roundRobinCursor', 'integer'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SavedSupportView', 'teamId', 'text'),
    ('Migration 2 (Staff RBAC)', 'COLUMN', 'SavedSupportView', 'scope', 'text')
),
audit_columns AS (
    SELECT 
        e.migration,
        e.obj_type,
        e.tbl_name || '.' || e.col_name AS object_name,
        CASE 
            WHEN c.column_name IS NULL THEN 'MISSING'
            WHEN c.data_type = e.expected_type OR (e.expected_type LIKE 'timestamp%' AND c.data_type LIKE 'timestamp%') THEN 'MATCH'
            ELSE 'CONFLICT'
        END AS status,
        CASE 
            WHEN c.column_name IS NULL THEN 'Column missing on table ' || e.tbl_name
            WHEN c.data_type = e.expected_type OR (e.expected_type LIKE 'timestamp%' AND c.data_type LIKE 'timestamp%') THEN 'Type: ' || c.data_type || ', Nullable: ' || c.is_nullable
            ELSE 'Type mismatch: expected ' || e.expected_type || ', found ' || c.data_type
        END AS details
    FROM expected_columns e
    LEFT JOIN information_schema.columns c 
        ON c.table_schema = 'public' AND c.table_name = e.tbl_name AND c.column_name = e.col_name
),

-- 3. EXPECTED UNIQUE CONSTRAINTS (7 total, table-bound)
expected_uniques(migration, obj_type, con_name, tbl_name) AS (
    VALUES
    ('Migration 1 (Wallet Era)', 'UNIQUE CONSTRAINT', 'WalletEra_userId_eraNumber_key', 'WalletEra'),
    ('Migration 2 (Staff RBAC)', 'UNIQUE CONSTRAINT', 'StaffBranch_code_key', 'StaffBranch'),
    ('Migration 2 (Staff RBAC)', 'UNIQUE CONSTRAINT', 'StaffRole_code_key', 'StaffRole'),
    ('Migration 2 (Staff RBAC)', 'UNIQUE CONSTRAINT', 'StaffTeam_code_key', 'StaffTeam'),
    ('Migration 2 (Staff RBAC)', 'UNIQUE CONSTRAINT', 'StaffTeamMembership_userId_teamId_key', 'StaffTeamMembership'),
    ('Migration 2 (Staff RBAC)', 'UNIQUE CONSTRAINT', 'StaffAvailability_userId_key', 'StaffAvailability'),
    ('Migration 2 (Staff RBAC)', 'UNIQUE CONSTRAINT', 'SlaPolicy_priority_key', 'SlaPolicy')
),
audit_uniques AS (
    SELECT 
        e.migration,
        e.obj_type,
        e.con_name AS object_name,
        CASE 
            WHEN con.conname IS NULL THEN 'MISSING'
            WHEN con.tbl_name = e.tbl_name THEN 'MATCH'
            ELSE 'CONFLICT'
        END AS status,
        CASE 
            WHEN con.conname IS NULL THEN 'Unique constraint missing on table ' || e.tbl_name
            WHEN con.tbl_name = e.tbl_name THEN 'Enforced on table ' || e.tbl_name
            ELSE 'Constraint exists on unexpected table: ' || con.tbl_name || ' (expected ' || e.tbl_name || ')'
        END AS details
    FROM expected_uniques e
    LEFT JOIN (
        SELECT 
            c.conname,
            r.relname AS tbl_name
        FROM pg_constraint c
        JOIN pg_class r ON r.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = r.relnamespace AND n.nspname = 'public'
        WHERE c.contype = 'u'
    ) con ON con.conname = e.con_name
),

-- 4. EXPECTED INDEXES (22 total, table-bound, strict partial uniqueness & predicate check)
expected_indexes(migration, obj_type, idx_name, tbl_name, is_partial_check) AS (
    VALUES
    -- Migration 1
    ('Migration 1 (Wallet Era)', 'INDEX', 'WalletEra_userId_idx', 'WalletEra', false),
    ('Migration 1 (Wallet Era)', 'INDEX', 'WalletEra_userId_eraNumber_idx', 'WalletEra', false),
    ('Migration 1 (Wallet Era)', 'INDEX', 'WalletEra_userId_active_unique_idx', 'WalletEra', true),
    ('Migration 1 (Wallet Era)', 'INDEX', 'WalletTransaction_walletEraId_idx', 'WalletTransaction', false),
    ('Migration 1 (Wallet Era)', 'INDEX', 'Payment_walletEraId_idx', 'Payment', false),
    -- Migration 2
    ('Migration 2 (Staff RBAC)', 'INDEX', 'StaffRole_branchId_idx', 'StaffRole', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'StaffRole_parentRoleId_idx', 'StaffRole', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'StaffTeam_branchId_idx', 'StaffTeam', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'StaffTeamMembership_userId_idx', 'StaffTeamMembership', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'StaffTeamMembership_teamId_idx', 'StaffTeamMembership', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'TemporaryPermissionGrant_userId_status_idx', 'TemporaryPermissionGrant', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'TemporaryPermissionGrant_expiresAt_idx', 'TemporaryPermissionGrant', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'PermissionRequest_userId_status_idx', 'PermissionRequest', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'PermissionRequest_status_idx', 'PermissionRequest', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'StaffDelegation_delegateId_status_idx', 'StaffDelegation', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'StaffDelegation_expiresAt_idx', 'StaffDelegation', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'BreakGlassSession_userId_idx', 'BreakGlassSession', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'SensitiveActionApproval_status_idx', 'SensitiveActionApproval', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'SavedSupportView_userId_idx', 'SavedSupportView', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'SavedSupportView_teamId_idx', 'SavedSupportView', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'SupportConversation_teamId_idx', 'SupportConversation', false),
    ('Migration 2 (Staff RBAC)', 'INDEX', 'SupportConversation_slaStatus_idx', 'SupportConversation', false)
),
audit_indexes AS (
    SELECT 
        e.migration,
        e.obj_type,
        e.idx_name AS object_name,
        CASE 
            WHEN idx.index_name IS NULL THEN 'MISSING'
            WHEN e.is_partial_check AND (NOT idx.is_unique OR idx.predicate NOT ILIKE '%closedAt%IS NULL%') THEN 'CONFLICT'
            ELSE 'MATCH'
        END AS status,
        CASE 
            WHEN idx.index_name IS NULL THEN 'Index missing on table ' || e.tbl_name
            WHEN e.is_partial_check AND NOT idx.is_unique THEN 'CONFLICT: Index exists on ' || e.tbl_name || ' but is NOT UNIQUE'
            WHEN e.is_partial_check AND idx.predicate NOT ILIKE '%closedAt%IS NULL%' THEN 'CONFLICT: Index exists but predicate mismatch: ' || COALESCE(idx.predicate, 'NO PREDICATE')
            WHEN e.is_partial_check THEN 'Verified UNIQUE partial index on ' || e.tbl_name || ' WHERE ' || idx.predicate
            ELSE 'Verified index on table ' || e.tbl_name
        END AS details
    FROM expected_indexes e
    LEFT JOIN (
        SELECT 
            i.relname AS index_name,
            t.relname AS tbl_name,
            idx.indisunique AS is_unique,
            pg_get_expr(idx.indpred, idx.indrelid) AS predicate
        FROM pg_index idx
        JOIN pg_class i ON i.oid = idx.indexrelid
        JOIN pg_class t ON t.oid = idx.indrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = 'public'
    ) idx ON idx.index_name = e.idx_name AND idx.tbl_name = e.tbl_name
),

-- 5. EXPECTED FOREIGN KEYS (25 total, source + target table, column & ON DELETE rule validation)
expected_fkeys(migration, obj_type, fkey_name, src_tbl, src_col, tgt_tbl, tgt_col, expected_del_rule) AS (
    VALUES
    -- Migration 1
    ('Migration 1 (Wallet Era)', 'FOREIGN KEY', 'WalletEra_userId_fkey', 'WalletEra', 'userId', 'User', 'id', 'c'),
    ('Migration 1 (Wallet Era)', 'FOREIGN KEY', 'WalletTransaction_walletEraId_fkey', 'WalletTransaction', 'walletEraId', 'WalletEra', 'id', 'n'),
    ('Migration 1 (Wallet Era)', 'FOREIGN KEY', 'Payment_walletEraId_fkey', 'Payment', 'walletEraId', 'WalletEra', 'id', 'n'),
    -- Migration 2
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'User_staffBranchId_fkey', 'User', 'staffBranchId', 'StaffBranch', 'id', 'n'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'User_staffRoleId_fkey', 'User', 'staffRoleId', 'StaffRole', 'id', 'n'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffRole_branchId_fkey', 'StaffRole', 'branchId', 'StaffBranch', 'id', 'r'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffRole_parentRoleId_fkey', 'StaffRole', 'parentRoleId', 'StaffRole', 'id', 'n'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffTeam_branchId_fkey', 'StaffTeam', 'branchId', 'StaffBranch', 'id', 'r'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffTeam_teamLeadId_fkey', 'StaffTeam', 'teamLeadId', 'User', 'id', 'n'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffTeamMembership_userId_fkey', 'StaffTeamMembership', 'userId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffTeamMembership_teamId_fkey', 'StaffTeamMembership', 'teamId', 'StaffTeam', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'TemporaryPermissionGrant_userId_fkey', 'TemporaryPermissionGrant', 'userId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'TemporaryPermissionGrant_grantorId_fkey', 'TemporaryPermissionGrant', 'grantorId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'TemporaryPermissionGrant_revokedById_fkey', 'TemporaryPermissionGrant', 'revokedById', 'User', 'id', 'n'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'PermissionRequest_userId_fkey', 'PermissionRequest', 'userId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'PermissionRequest_reviewedById_fkey', 'PermissionRequest', 'reviewedById', 'User', 'id', 'n'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffDelegation_delegatorId_fkey', 'StaffDelegation', 'delegatorId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffDelegation_delegateId_fkey', 'StaffDelegation', 'delegateId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'BreakGlassSession_userId_fkey', 'BreakGlassSession', 'userId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'SensitiveActionApproval_requesterId_fkey', 'SensitiveActionApproval', 'requesterId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'SensitiveActionApproval_approverId_fkey', 'SensitiveActionApproval', 'approverId', 'User', 'id', 'n'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'StaffAvailability_userId_fkey', 'StaffAvailability', 'userId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'SavedSupportView_userId_fkey', 'SavedSupportView', 'userId', 'User', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'SavedSupportView_teamId_fkey', 'SavedSupportView', 'teamId', 'StaffTeam', 'id', 'c'),
    ('Migration 2 (Staff RBAC)', 'FOREIGN KEY', 'SupportConversation_teamId_fkey', 'SupportConversation', 'teamId', 'StaffTeam', 'id', 'n')
),
audit_fkeys AS (
    SELECT 
        e.migration,
        e.obj_type,
        e.fkey_name AS object_name,
        CASE 
            WHEN fk.fkey_name IS NULL THEN 'MISSING'
            WHEN fk.src_tbl = e.src_tbl 
             AND fk.src_col = e.src_col 
             AND fk.tgt_tbl = e.tgt_tbl 
             AND fk.tgt_col = e.tgt_col 
             AND fk.del_rule = e.expected_del_rule THEN 'MATCH'
            ELSE 'CONFLICT'
        END AS status,
        CASE 
            WHEN fk.fkey_name IS NULL THEN 
                'FK not found: ' || e.src_tbl || '(' || e.src_col || ') -> ' || e.tgt_tbl || '(' || e.tgt_col || ')'
            WHEN fk.src_tbl = e.src_tbl 
             AND fk.src_col = e.src_col 
             AND fk.tgt_tbl = e.tgt_tbl 
             AND fk.tgt_col = e.tgt_col 
             AND fk.del_rule = e.expected_del_rule THEN 
                e.src_tbl || '(' || e.src_col || ') -> ' || e.tgt_tbl || '(' || e.tgt_col || ') [ON DELETE ' || 
                CASE fk.del_rule 
                    WHEN 'c' THEN 'CASCADE' 
                    WHEN 'n' THEN 'SET NULL' 
                    WHEN 'r' THEN 'RESTRICT' 
                    ELSE fk.del_rule::text 
                END || ']'
            ELSE 
                'Mismatch: found ' || fk.src_tbl || '(' || fk.src_col || ') -> ' || fk.tgt_tbl || '(' || fk.tgt_col || 
                ') [ON DELETE ' || fk.del_rule || '], expected ' || e.src_tbl || '(' || e.src_col || ') -> ' || 
                e.tgt_tbl || '(' || e.tgt_col || ') [ON DELETE ' || e.expected_del_rule || ']'
        END AS details
    FROM expected_fkeys e
    LEFT JOIN (
        SELECT 
            con.conname AS fkey_name,
            src.relname AS src_tbl,
            src_att.attname AS src_col,
            tgt.relname AS tgt_tbl,
            tgt_att.attname AS tgt_col,
            con.confdeltype AS del_rule
        FROM pg_constraint con
        JOIN pg_class src ON src.oid = con.conrelid
        JOIN pg_namespace src_nsp ON src_nsp.oid = src.relnamespace AND src_nsp.nspname = 'public'
        JOIN pg_class tgt ON tgt.oid = con.confrelid
        JOIN pg_namespace tgt_nsp ON tgt_nsp.oid = tgt.relnamespace AND tgt_nsp.nspname = 'public'
        JOIN pg_attribute src_att ON src_att.attrelid = con.conrelid AND src_att.attnum = con.conkey[1]
        JOIN pg_attribute tgt_att ON tgt_att.attrelid = con.confrelid AND tgt_att.attnum = con.confkey[1]
        WHERE con.contype = 'f'
    ) fk ON fk.fkey_name = e.fkey_name
),

-- COMBINE ALL 94 OBJECT CHECKS
all_checks AS (
    SELECT * FROM audit_tables
    UNION ALL
    SELECT * FROM audit_columns
    UNION ALL
    SELECT * FROM audit_uniques
    UNION ALL
    SELECT * FROM audit_indexes
    UNION ALL
    SELECT * FROM audit_fkeys
),

-- DETAILED ROWS
detail_rows AS (
    SELECT 
        migration, 
        obj_type, 
        object_name, 
        status, 
        details,
        CASE obj_type
            WHEN 'TABLE' THEN 1
            WHEN 'COLUMN' THEN 2
            WHEN 'UNIQUE CONSTRAINT' THEN 3
            WHEN 'INDEX' THEN 4
            WHEN 'FOREIGN KEY' THEN 5
        END AS sort_order
    FROM all_checks
),

-- SUMMARY ROWS PER MIGRATION
summary_rows AS (
    SELECT
        migration,
        '=== SUMMARY ===' AS obj_type,
        'TOTALS' AS object_name,
        CASE 
            WHEN count(*) FILTER (WHERE status = 'MATCH') = count(*) THEN 'FULLY APPLIED'
            WHEN count(*) FILTER (WHERE status = 'MATCH') > 0 THEN 'PARTIALLY APPLIED'
            ELSE 'NOT APPLIED'
        END AS status,
        'Matched: ' || count(*) FILTER (WHERE status = 'MATCH') ||
        ' | Missing: ' || count(*) FILTER (WHERE status = 'MISSING') ||
        ' | Conflicts: ' || count(*) FILTER (WHERE status = 'CONFLICT') ||
        ' | Total Objects: ' || count(*) AS details,
        99 AS sort_order
    FROM all_checks
    GROUP BY migration
),

-- GRAND TOTAL ROW ACROSS ENTIRE AUDIT
grand_summary AS (
    SELECT
        '=== OVERALL AUDIT ===' AS migration,
        '=== SUMMARY ===' AS obj_type,
        'GRAND TOTAL' AS object_name,
        CASE 
            WHEN count(*) FILTER (WHERE status = 'MATCH') = count(*) THEN 'ALL CHECKS PASSED'
            WHEN count(*) FILTER (WHERE status = 'MATCH') > 0 THEN 'ATTENTION: PARTIAL OR DRIFT'
            ELSE 'NO MIGRATIONS DETECTED'
        END AS status,
        'Total Matched: ' || count(*) FILTER (WHERE status = 'MATCH') ||
        ' | Total Missing: ' || count(*) FILTER (WHERE status = 'MISSING') ||
        ' | Total Conflicts: ' || count(*) FILTER (WHERE status = 'CONFLICT') ||
        ' | Total Objects Checked: ' || count(*) AS details,
        100 AS sort_order
    FROM all_checks
)

-- SINGLE FINAL RESULT SET
SELECT 
    migration, 
    obj_type, 
    object_name, 
    status, 
    details
FROM (
    SELECT * FROM detail_rows
    UNION ALL
    SELECT * FROM summary_rows
    UNION ALL
    SELECT * FROM grand_summary
) combined
ORDER BY 
    CASE migration
        WHEN 'Migration 1 (Wallet Era)' THEN 1
        WHEN 'Migration 2 (Staff RBAC)' THEN 2
        ELSE 3
    END,
    sort_order,
    object_name;

COMMIT;
