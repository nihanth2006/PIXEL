-- ============================================================================
-- PICKLEPRO / MA INTI PACHALLU – UNIFIED ROLE-BASED AUTHENTICATION MIGRATION
-- Safe, additive, idempotent SQL migration.
-- Preserves all 56 customer_products, customer data, B2B data, and admin_users.
-- Run this script once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Ensure Platform Roles & User Role Assignments Exist
CREATE TABLE IF NOT EXISTS public.platform_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.platform_roles (id, name, description)
VALUES
  ('super_admin', 'Super Admin', 'Full platform governance, role assignment, and override controls'),
  ('verification_admin', 'Manufacturer Verification Admin', 'Inspects KYC/FSSAI records, reviews documents, and approves manufacturers'),
  ('manufacturer', 'Manufacturer', 'Pickle production workspace (requires approval)'),
  ('supplier', 'FPO / Supplier', 'FPO raw ingredient supply workspace'),
  ('customer', 'Customer', 'Pantry consumer shopping account')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_user_roles (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES public.platform_roles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_platform_user_roles_role
  ON public.platform_user_roles(role_id);

-- Backfill platform_user_roles safely (mapping legacy 'admin' -> 'super_admin')
INSERT INTO public.platform_user_roles (user_id, role_id)
SELECT user_id, 'super_admin'
FROM public.admin_users
ON CONFLICT (user_id, role_id) DO NOTHING;

INSERT INTO public.platform_user_roles (user_id, role_id)
SELECT
  id,
  CASE WHEN role = 'admin' THEN 'super_admin' ELSE role END
FROM public.customer_profiles
WHERE role IN ('customer', 'supplier', 'manufacturer', 'admin')
ON CONFLICT (user_id, role_id) DO NOTHING;

-- 2. Security Helper Functions
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.platform_user_roles WHERE user_id = auth.uid() AND role_id = 'super_admin')
    OR EXISTS (SELECT 1 FROM public.customer_profiles WHERE id = auth.uid() AND role = 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_verification_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM public.platform_user_roles WHERE user_id = auth.uid() AND role_id = 'verification_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_super_admin()
    OR public.is_verification_admin()
  );
$$;

-- Helper for RLS-verified supplier & B2B checks
CREATE OR REPLACE FUNCTION public.is_b2b_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.platform_user_roles
      WHERE user_id = auth.uid() AND role_id = 'supplier'
    )
    OR EXISTS (
      SELECT 1 FROM public.customer_profiles
      WHERE id = auth.uid() AND role IN ('supplier', 'admin')
    )
    OR (
      (
        EXISTS (
          SELECT 1 FROM public.platform_user_roles
          WHERE user_id = auth.uid() AND role_id = 'manufacturer'
        )
        OR EXISTS (
          SELECT 1 FROM public.customer_profiles
          WHERE id = auth.uid() AND role = 'manufacturer'
        )
      )
      AND EXISTS (
        SELECT 1 FROM public.manufacturer_profiles
        WHERE id = auth.uid() AND status = 'Approved'
      )
    )
  );
$$;

-- 3. Strict RLS on platform_roles & platform_user_roles
ALTER TABLE public.platform_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read platform_roles" ON public.platform_roles;
CREATE POLICY "Public read platform_roles"
  ON public.platform_roles FOR SELECT USING (true);

DROP POLICY IF EXISTS "Users read own roles or admin read all" ON public.platform_user_roles;
CREATE POLICY "Users read own roles or admin read all"
  ON public.platform_user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin() OR public.is_verification_admin());

DROP POLICY IF EXISTS "Super admins manage platform_user_roles" ON public.platform_user_roles;
CREATE POLICY "Super admins manage platform_user_roles"
  ON public.platform_user_roles FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (
    public.is_super_admin()
    AND NOT (auth.uid() = user_id AND role_id = 'super_admin')
  );

-- Prevent non-super-admin users from self-assigning privileged roles in platform_user_roles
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
    RAISE EXCEPTION 'Only an authorized Super Admin may assign or modify platform roles'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_platform_user_roles ON public.platform_user_roles;
CREATE TRIGGER trg_guard_platform_user_roles
  BEFORE INSERT OR UPDATE ON public.platform_user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_platform_user_roles();

-- 4. Supplier Registration Profiles (Aadhaar Verification & Bank Account Details — No PINs/Passwords)
CREATE TABLE IF NOT EXISTS public.supplier_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_name TEXT NOT NULL DEFAULT '',
  supplier_type TEXT NOT NULL DEFAULT 'Farmer Producer Organization',
  contact_person TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  aadhaar_number TEXT NOT NULL DEFAULT '',
  aadhaar_consent BOOLEAN NOT NULL DEFAULT false,
  aadhaar_verified BOOLEAN NOT NULL DEFAULT false,
  aadhaar_doc_path TEXT NOT NULL DEFAULT '',
  account_holder_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  ifsc_code TEXT NOT NULL DEFAULT '',
  branch_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (
    status IN ('Pending', 'Under Review', 'Approved', 'Rejected', 'Suspended')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_supplier_profiles ON public.supplier_profiles;
CREATE TRIGGER trg_touch_supplier_profiles
  BEFORE UPDATE ON public.supplier_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.guard_supplier_profile_status()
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

  IF is_client_caller AND NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'Pending';
      NEW.aadhaar_verified := false;
      RETURN NEW;
    END IF;
    NEW.status := OLD.status;
    NEW.aadhaar_verified := OLD.aadhaar_verified;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_supplier_profile_status ON public.supplier_profiles;
CREATE TRIGGER trg_guard_supplier_profile_status
  BEFORE INSERT OR UPDATE ON public.supplier_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_supplier_profile_status();

ALTER TABLE public.supplier_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Suppliers read own profile or admin read all" ON public.supplier_profiles;
CREATE POLICY "Suppliers read own profile or admin read all"
  ON public.supplier_profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Suppliers insert own profile" ON public.supplier_profiles;
CREATE POLICY "Suppliers insert own profile"
  ON public.supplier_profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Suppliers update own profile" ON public.supplier_profiles;
CREATE POLICY "Suppliers update own profile"
  ON public.supplier_profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage all supplier profiles" ON public.supplier_profiles;
CREATE POLICY "Admins manage all supplier profiles"
  ON public.supplier_profiles FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 5. Hardened Auth Signup Trigger: Never accept privileged roles from signup metadata
CREATE OR REPLACE FUNCTION public.handle_new_customer_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  safe_role TEXT;
BEGIN
  -- Strictly clamp client signup metadata to public self-registration roles only
  safe_role := CASE
    WHEN COALESCE(NEW.raw_user_meta_data->>'role', 'customer') IN ('supplier', 'manufacturer')
      THEN NEW.raw_user_meta_data->>'role'
    ELSE 'customer'
  END;

  INSERT INTO public.customer_profiles (id, full_name, email, mobile, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    COALESCE(NEW.email, ''),
    NEW.raw_user_meta_data->>'mobile',
    safe_role
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.platform_user_roles (user_id, role_id)
  VALUES (NEW.id, safe_role)
  ON CONFLICT (user_id, role_id) DO NOTHING;

  RETURN NEW;
END;
$$;

GRANT SELECT, INSERT, UPDATE ON public.supplier_profiles TO authenticated;
GRANT SELECT ON public.platform_roles, public.platform_user_roles TO authenticated;
