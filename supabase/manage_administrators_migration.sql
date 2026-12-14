-- ============================================================================
-- PICKLEPRO / MA INTI PACHALLU – MANAGE ADMINISTRATORS & VERIFICATION ADMIN INVITES
-- Safe, additive, idempotent SQL migration.
-- Preserves all 56 customer_products, existing customer/B2B data, and admin_users.
-- Run this script once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Ensure canonical 'manufacturer_verification_admin' role exists in public.platform_roles
--    Safely avoid UNIQUE(name) conflict if legacy 'verification_admin' holds the same label.
UPDATE public.platform_roles
SET name = 'Verification Admin (Legacy)'
WHERE id = 'verification_admin'
  AND name = 'Manufacturer Verification Admin'
  AND NOT EXISTS (
    SELECT 1 FROM public.platform_roles WHERE id = 'manufacturer_verification_admin'
  );

INSERT INTO public.platform_roles (id, name, description)
VALUES (
  'manufacturer_verification_admin',
  'Manufacturer Verification Admin',
  'Inspects KYC/FSSAI records, reviews manufacturer documents, and approves or rejects applications'
)
ON CONFLICT (id) DO NOTHING;

-- Migrate any legacy 'verification_admin' assignments to 'manufacturer_verification_admin'
INSERT INTO public.platform_user_roles (user_id, role_id, assigned_by, created_at)
SELECT user_id, 'manufacturer_verification_admin', assigned_by, created_at
FROM public.platform_user_roles
WHERE role_id = 'verification_admin'
ON CONFLICT (user_id, role_id) DO NOTHING;

-- 2. Update Verification Admin helper so both canonical and legacy IDs are honored
CREATE OR REPLACE FUNCTION public.is_verification_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.platform_user_roles
      WHERE user_id = auth.uid()
        AND role_id IN ('manufacturer_verification_admin', 'verification_admin')
    )
  );
$$;

-- 3. Strengthen platform_user_roles write guard across INSERT, UPDATE, and DELETE
--    Only Super Admin (via authenticated session) or server-side service_role may assign/revoke roles.
CREATE OR REPLACE FUNCTION public.guard_platform_user_roles()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  is_client_caller BOOLEAN;
BEGIN
  is_client_caller :=
    current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
    OR COALESCE(auth.role(), '') IN ('authenticated', 'anon');

  IF is_client_caller AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only an authorized Super Admin may assign, modify, or revoke platform roles'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF is_client_caller AND auth.uid() = OLD.user_id AND OLD.role_id = 'super_admin' THEN
      RAISE EXCEPTION 'Super Admin cannot revoke their own super_admin role'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF is_client_caller AND auth.uid() = NEW.user_id AND NEW.role_id = 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin cannot self-modify super_admin assignment'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_platform_user_roles ON public.platform_user_roles;
CREATE TRIGGER trg_guard_platform_user_roles
  BEFORE INSERT OR UPDATE OR DELETE ON public.platform_user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_platform_user_roles();

-- Ensure Super Admins have full SELECT/INSERT/UPDATE/DELETE privileges on platform_user_roles
DROP POLICY IF EXISTS "Super admins manage platform_user_roles" ON public.platform_user_roles;
CREATE POLICY "Super admins manage platform_user_roles"
  ON public.platform_user_roles FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (
    public.is_super_admin()
    AND NOT (auth.uid() = user_id AND role_id = 'super_admin')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_user_roles TO authenticated;
GRANT SELECT ON public.platform_roles TO authenticated;
