-- Row-level security for admin API endpoints (Issue #2099).
--
-- Enables RLS on tables that admin endpoints read/write and scopes every row
-- to the requesting tenant via the `app.current_tenant` session variable.
-- The application sets this variable on each request (from the resolved
-- tenantId) before issuing queries, so a tenant can never see another
-- tenant's rows.

-- Enable RLS.
ALTER TABLE "Claim" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Policy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Vote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AdminAuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantConfigAuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;

-- Policies: a row is visible/modifiable only when its tenant matches the
-- current session tenant (or the row's tenantId is NULL, meaning shared/
-- single-tenant data accessible to all tenants).
CREATE POLICY "tenant_isolation_claim" ON "Claim"
    USING ("tenantId" IS NULL OR "tenantId" = current_setting('app.current_tenant', true));

CREATE POLICY "tenant_isolation_policy" ON "Policy"
    USING ("tenantId" IS NULL OR "tenantId" = current_setting('app.current_tenant', true));

CREATE POLICY "tenant_isolation_vote" ON "Vote"
    USING ("tenantId" IS NULL OR "tenantId" = current_setting('app.current_tenant', true));

CREATE POLICY "tenant_isolation_admin_audit_log" ON "AdminAuditLog"
    USING ("tenantId" IS NULL OR "tenantId" = current_setting('app.current_tenant', true));

CREATE POLICY "tenant_isolation_tenant_config_audit_log" ON "TenantConfigAuditLog"
    USING ("tenantId" = current_setting('app.current_tenant', true));

CREATE POLICY "tenant_isolation_tenant" ON "Tenant"
    USING ("id" = current_setting('app.current_tenant', true));

-- Force RLS for table owners too (defense in depth).
ALTER TABLE "Claim" FORCE ROW LEVEL SECURITY;
ALTER TABLE "Policy" FORCE ROW LEVEL SECURITY;
ALTER TABLE "Vote" FORCE ROW LEVEL SECURITY;
ALTER TABLE "AdminAuditLog" FORCE ROW LEVEL SECURITY;
ALTER TABLE "TenantConfigAuditLog" FORCE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" FORCE ROW LEVEL SECURITY;
