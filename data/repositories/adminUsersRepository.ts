import { supabase } from '@/lib/supabase';

export interface PlatformAdministratorRecord {
  userId: string;
  email: string;
  fullName: string;
  role: 'super_admin' | 'manufacturer_verification_admin';
  isSuperAdmin: boolean;
  isVerificationAdmin: boolean;
  status: 'Active' | 'Invite Pending';
  invitedAt?: string | null;
  lastSignInAt?: string | null;
  createdAt?: string | null;
}

async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: Record<string, unknown> } = {}
): Promise<{ data?: T; error?: string }> {
  const token = await getAccessToken();
  if (!token) {
    return { error: 'Your administrator session has expired. Please sign in again.' };
  }

  try {
    const res = await fetch(path, {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });

    const json = (await res.json().catch(() => null)) as
      | (T & { error?: string })
      | null;

    if (!res.ok) {
      return { error: json?.error ?? `Request failed (${res.status})` };
    }
    return { data: (json ?? undefined) as T };
  } catch (err: any) {
    return { error: err?.message ?? 'Unable to reach server administration endpoint' };
  }
}

export const adminUsersRepository = {
  async listAdministrators(): Promise<{
    administrators: PlatformAdministratorRecord[];
    serviceRoleConfigured: boolean;
    error?: string;
  }> {
    const res = await apiRequest<{
      administrators: PlatformAdministratorRecord[];
      serviceRoleConfigured: boolean;
    }>('/api/admin/verification-admins');

    if (res.error || !res.data) {
      return {
        administrators: [],
        serviceRoleConfigured: false,
        error: res.error,
      };
    }

    return {
      administrators: res.data.administrators ?? [],
      serviceRoleConfigured: Boolean(res.data.serviceRoleConfigured),
    };
  },

  async inviteVerificationAdmin(params: {
    fullName: string;
    email: string;
  }): Promise<{
    ok: boolean;
    message?: string;
    administrator?: PlatformAdministratorRecord;
    error?: string;
  }> {
    const res = await apiRequest<{
      ok: boolean;
      message?: string;
      administrator?: PlatformAdministratorRecord;
    }>('/api/admin/verification-admins/invite', {
      method: 'POST',
      body: {
        fullName: params.fullName.trim(),
        email: params.email.trim().toLowerCase(),
      },
    });

    if (res.error || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to send invitation' };
    }
    return {
      ok: true,
      message: res.data.message,
      administrator: res.data.administrator,
    };
  },

  async assignVerificationAdmin(params: {
    email?: string;
    userId?: string;
  }): Promise<{ ok: boolean; message?: string; error?: string }> {
    const res = await apiRequest<{ ok: boolean; message?: string }>(
      '/api/admin/verification-admins/assign',
      {
        method: 'POST',
        body: params,
      }
    );

    if (res.error || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to assign role' };
    }
    return { ok: true, message: res.data.message };
  },

  async revokeVerificationAdmin(userId: string): Promise<{
    ok: boolean;
    message?: string;
    error?: string;
  }> {
    const res = await apiRequest<{ ok: boolean; message?: string }>(
      '/api/admin/verification-admins/revoke',
      {
        method: 'POST',
        body: { userId },
      }
    );

    if (res.error || !res.data) {
      return { ok: false, error: res.error ?? 'Failed to revoke role' };
    }
    return { ok: true, message: res.data.message };
  },
};
