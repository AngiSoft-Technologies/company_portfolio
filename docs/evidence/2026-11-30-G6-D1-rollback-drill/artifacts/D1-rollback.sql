-- D1 rollback. Restores the exact pre-seed snapshot captured 2026-11-29 on production:
-- 16 permissions, 8 roles, 53 role grants, 0 HR tables, 0 HR migration rows.
-- Run in a single transaction; verify with docs/release/VERIFICATION_QUERIES.md.
BEGIN;
DELETE FROM "RolePermission" AS rp
WHERE NOT EXISTS (
  SELECT 1 FROM (VALUES
  ('ADMIN', 'analytics.view'),
  ('ADMIN', 'blog.manage'),
  ('ADMIN', 'careers.manage'),
  ('ADMIN', 'content.delete'),
  ('ADMIN', 'content.manage'),
  ('ADMIN', 'content.publish'),
  ('ADMIN', 'content.view'),
  ('ADMIN', 'products.manage'),
  ('ADMIN', 'roles.view'),
  ('ADMIN', 'services.manage'),
  ('ADMIN', 'settings.manage'),
  ('ADMIN', 'settings.view'),
  ('ADMIN', 'staff.manage'),
  ('ADMIN', 'staff.profile.manage'),
  ('ADMIN', 'staff.view'),
  ('BLOG_MANAGER', 'blog.manage'),
  ('BLOG_MANAGER', 'content.publish'),
  ('BLOG_MANAGER', 'content.view'),
  ('CONTENT_CREATOR', 'blog.manage'),
  ('CONTENT_CREATOR', 'content.manage'),
  ('CONTENT_CREATOR', 'content.view'),
  ('CONTENT_CREATOR', 'settings.view'),
  ('DEVELOPER', 'content.view'),
  ('DEVELOPER', 'staff.profile.manage'),
  ('HR', 'careers.manage'),
  ('HR', 'staff.manage'),
  ('HR', 'staff.profile.manage'),
  ('HR', 'staff.view'),
  ('MARKETING', 'analytics.view'),
  ('MARKETING', 'blog.manage'),
  ('MARKETING', 'content.manage'),
  ('MARKETING', 'content.publish'),
  ('MARKETING', 'content.view'),
  ('MARKETING', 'products.manage'),
  ('MARKETING', 'services.manage'),
  ('MARKETING', 'settings.view'),
  ('STAFF', 'staff.profile.manage'),
  ('SUPER_ADMIN', 'analytics.view'),
  ('SUPER_ADMIN', 'blog.manage'),
  ('SUPER_ADMIN', 'careers.manage'),
  ('SUPER_ADMIN', 'content.delete'),
  ('SUPER_ADMIN', 'content.manage'),
  ('SUPER_ADMIN', 'content.publish'),
  ('SUPER_ADMIN', 'content.view'),
  ('SUPER_ADMIN', 'products.manage'),
  ('SUPER_ADMIN', 'roles.manage'),
  ('SUPER_ADMIN', 'roles.view'),
  ('SUPER_ADMIN', 'services.manage'),
  ('SUPER_ADMIN', 'settings.manage'),
  ('SUPER_ADMIN', 'settings.view'),
  ('SUPER_ADMIN', 'staff.manage'),
  ('SUPER_ADMIN', 'staff.profile.manage'),
  ('SUPER_ADMIN', 'staff.view')
  ) AS v(role_key, perm_key)
  JOIN "AppRole" r ON r.key = v.role_key
  JOIN "Permission" p ON p.key = v.perm_key
  WHERE r.id = rp."roleId" AND p.id = rp."permissionId"
);
DELETE FROM "Permission" WHERE key NOT IN ('analytics.view', 'blog.manage', 'careers.manage', 'content.delete', 'content.manage', 'content.publish', 'content.view', 'products.manage', 'roles.manage', 'roles.view', 'services.manage', 'settings.manage', 'settings.view', 'staff.manage', 'staff.profile.manage', 'staff.view');
DELETE FROM _prisma_migrations WHERE migration_name = '20261123040000_hr_recruiting_contracts_orders';
DROP TABLE IF EXISTS "SalesOrderLineItem", "SalesOrder", "Contract", "Offer", "Candidate", "JobRequisition";
COMMIT;
