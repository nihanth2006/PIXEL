const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY_BYTES = 32 * 1024;
const VERIFICATION_ROLE_IDS = ['manufacturer_verification_admin', 'verification_admin'];
const CANONICAL_VERIFICATION_ROLE = 'manufacturer_verification_admin';

let envLoaded = false;
function loadServerEnvOnce() {
  if (envLoaded) return;
  envLoaded = true;
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore missing/unreadable local .env file
  }
}

function getSupabaseServerConfig() {
  loadServerEnvOnce();
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.EXPO_PUBLIC_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  return {
    supabaseUrl,
    supabaseAnonKey,
    serviceRoleKey,
    hasPublicConfig: supabaseUrl.startsWith('http') && supabaseAnonKey.length > 20,
    hasServiceRole: supabaseUrl.startsWith('http') && serviceRoleKey.length > 20,
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(Object.assign(new Error('Expected a JSON object body'), { statusCode: 400 }));
          return;
        }
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 }));
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      reject(Object.assign(new Error('Failed to read request body'), { statusCode: 400 }));
    });
  });
}

function getSafeRedirectUrl(req) {
  const configuredOrigin = (
    process.env.APP_URL ||
    process.env.EXPO_PUBLIC_APP_URL ||
    ''
  ).trim();
  if (configuredOrigin.startsWith('http://') || configuredOrigin.startsWith('https://')) {
    return `${configuredOrigin.replace(/\/+$/, '')}/auth/login`;
  }

  const forwardedHost = Array.isArray(req.headers['x-forwarded-host'])
    ? req.headers['x-forwarded-host'][0]
    : req.headers['x-forwarded-host'];
  const rawHost = String(forwardedHost || req.headers.host || '').split(',')[0].trim();
  if (!/^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost)) {
    return undefined;
  }
  const protoHeader = Array.isArray(req.headers['x-forwarded-proto'])
    ? req.headers['x-forwarded-proto'][0]
    : req.headers['x-forwarded-proto'];
  const proto = String(protoHeader || '').toLowerCase() === 'https' ? 'https' : 'http';
  return `${proto}://${rawHost}/auth/login`;
}

function createAdminClient(cfg) {
  return createClient(cfg.supabaseUrl, cfg.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function createScopedUserClient(cfg, accessToken) {
  return createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

async function authenticateSuperAdmin(req, cfg) {
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(String(authHeader).trim());
  const token = match ? match[1].trim() : '';

  if (!token) {
    return { ok: false, status: 401, error: 'Authorization token is required' };
  }

  const callerClient = createScopedUserClient(cfg, token);
  const dbClient = cfg.hasServiceRole ? createAdminClient(cfg) : callerClient;

  const authCheck = cfg.hasServiceRole
    ? await dbClient.auth.getUser(token)
    : await callerClient.auth.getUser();

  if (authCheck.error || !authCheck.data?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired authentication session' };
  }

  const caller = authCheck.data.user;

  const [adminRowRes, roleRowRes, profileRowRes] = await Promise.all([
    dbClient.from('admin_users').select('user_id').eq('user_id', caller.id).maybeSingle(),
    dbClient
      .from('platform_user_roles')
      .select('role_id')
      .eq('user_id', caller.id)
      .eq('role_id', 'super_admin')
      .maybeSingle(),
    dbClient.from('customer_profiles').select('role').eq('id', caller.id).maybeSingle(),
  ]);

  const isSuperAdmin = Boolean(
    (!adminRowRes.error && adminRowRes.data?.user_id) ||
      (!roleRowRes.error && roleRowRes.data?.role_id === 'super_admin') ||
      (!profileRowRes.error && profileRowRes.data?.role === 'admin')
  );

  if (!isSuperAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'Only an authorized Super Admin may invite or manage administrators.',
    };
  }

  return {
    ok: true,
    caller,
    dbClient,
    adminClient: cfg.hasServiceRole ? dbClient : null,
  };
}

async function ensureCanonicalVerificationRole(adminClient) {
  const { data: canonicalRole } = await adminClient
    .from('platform_roles')
    .select('id')
    .eq('id', CANONICAL_VERIFICATION_ROLE)
    .maybeSingle();

  if (canonicalRole?.id) return;

  const { data: legacyRole } = await adminClient
    .from('platform_roles')
    .select('id, name')
    .eq('id', 'verification_admin')
    .maybeSingle();

  if (legacyRole?.name === 'Manufacturer Verification Admin') {
    await adminClient
      .from('platform_roles')
      .update({ name: 'Verification Admin (Legacy)' })
      .eq('id', 'verification_admin');
  }

  await adminClient.from('platform_roles').upsert(
    {
      id: CANONICAL_VERIFICATION_ROLE,
      name: 'Manufacturer Verification Admin',
      description:
        'Inspects KYC/FSSAI records, reviews manufacturer documents, and approves or rejects applications',
    },
    { onConflict: 'id' }
  );
}

async function listAllAuthUsersMap(adminClient) {
  const byId = new Map();
  const byEmail = new Map();
  let page = 1;
  const perPage = 200;

  while (page <= 10) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users?.length) break;
    for (const u of data.users) {
      byId.set(u.id, u);
      if (u.email) {
        byEmail.set(u.email.toLowerCase(), u);
      }
    }
    if (data.users.length < perPage) break;
    page += 1;
  }

  return { byId, byEmail };
}

async function buildAdministratorDirectory(authContext, cfg) {
  const { dbClient, adminClient } = authContext;

  const [rolesRes, adminUsersRes, profilesRes] = await Promise.all([
    dbClient
      .from('platform_user_roles')
      .select('user_id, role_id, assigned_by, created_at')
      .in('role_id', ['super_admin', ...VERIFICATION_ROLE_IDS]),
    dbClient.from('admin_users').select('user_id, email, notes, created_at'),
    dbClient.from('customer_profiles').select('id, full_name, email, role, created_at'),
  ]);

  if (rolesRes.error && adminUsersRes.error) {
    throw new Error(rolesRes.error.message || adminUsersRes.error.message);
  }

  const authMap = adminClient ? await listAllAuthUsersMap(adminClient) : { byId: new Map() };
  const profileMap = new Map();
  for (const p of profilesRes.data || []) {
    profileMap.set(p.id, p);
  }

  const merged = new Map();

  for (const row of adminUsersRes.data || []) {
    const authUser = authMap.byId.get(row.user_id);
    const prof = profileMap.get(row.user_id);
    merged.set(row.user_id, {
      userId: row.user_id,
      email: prof?.email || row.email || authUser?.email || '',
      fullName:
        prof?.full_name ||
        authUser?.user_metadata?.full_name ||
        (row.email ? row.email.split('@')[0] : 'Super Admin'),
      role: 'super_admin',
      isSuperAdmin: true,
      isVerificationAdmin: true,
      status: authUser
        ? authUser.email_confirmed_at || authUser.last_sign_in_at
          ? 'Active'
          : 'Invite Pending'
        : 'Active',
      invitedAt: authUser?.invited_at || row.created_at || null,
      lastSignInAt: authUser?.last_sign_in_at || null,
      createdAt: row.created_at || prof?.created_at || null,
    });
  }

  for (const row of rolesRes.data || []) {
    const isSuper = row.role_id === 'super_admin';
    const existing = merged.get(row.user_id);
    const authUser = authMap.byId.get(row.user_id);
    const prof = profileMap.get(row.user_id);

    if (existing) {
      if (isSuper) {
        existing.role = 'super_admin';
        existing.isSuperAdmin = true;
      } else {
        existing.isVerificationAdmin = true;
      }
      continue;
    }

    const email = prof?.email || authUser?.email || '';
    merged.set(row.user_id, {
      userId: row.user_id,
      email,
      fullName:
        prof?.full_name ||
        authUser?.user_metadata?.full_name ||
        (email ? email.split('@')[0] : 'Administrator'),
      role: isSuper ? 'super_admin' : CANONICAL_VERIFICATION_ROLE,
      isSuperAdmin: isSuper,
      isVerificationAdmin: true,
      status: authUser
        ? authUser.email_confirmed_at || authUser.last_sign_in_at
          ? 'Active'
          : 'Invite Pending'
        : 'Active',
      invitedAt: authUser?.invited_at || row.created_at || null,
      lastSignInAt: authUser?.last_sign_in_at || null,
      createdAt: row.created_at || prof?.created_at || null,
    });
  }

  const administrators = Array.from(merged.values()).sort((a, b) => {
    if (a.isSuperAdmin !== b.isSuperAdmin) return a.isSuperAdmin ? -1 : 1;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });

  return {
    serviceRoleConfigured: cfg.hasServiceRole,
    administrators,
  };
}

async function handleInviteVerificationAdmin(req, res, authContext, cfg) {
  if (!cfg.hasServiceRole || !authContext.adminClient) {
    return sendJson(res, 503, {
      error:
        'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured. Add SUPABASE_SERVICE_ROLE_KEY in your server environment / Secrets to create Auth accounts and send invitations.',
    });
  }

  const body = await readJsonBody(req);
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

  if (fullName.length < 2 || fullName.length > 120) {
    return sendJson(res, 400, {
      error: 'Enter the administrator’s full name (at least 2 characters).',
    });
  }
  if (!EMAIL_REGEX.test(email)) {
    return sendJson(res, 400, { error: 'Enter a valid email address.' });
  }

  const adminClient = authContext.adminClient;
  await ensureCanonicalVerificationRole(adminClient);

  const { byEmail } = await listAllAuthUsersMap(adminClient);
  let targetUser = byEmail.get(email) || null;
  let mode = 'invited';

  if (!targetUser) {
    const redirectTo = getSafeRedirectUrl(req);
    const inviteOptions = {
      data: {
        full_name: fullName,
        invited_role: CANONICAL_VERIFICATION_ROLE,
      },
      ...(redirectTo ? { redirectTo } : {}),
    };

    const { data: inviteData, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(
      email,
      inviteOptions
    );

    if (inviteErr) {
      // Handle race condition or user already registered
      const refreshed = await listAllAuthUsersMap(adminClient);
      targetUser = refreshed.byEmail.get(email) || null;
      if (!targetUser) {
        return sendJson(res, 400, {
          error: inviteErr.message || 'Unable to send Supabase Auth invitation.',
        });
      }
      mode = 'assigned_existing';
    } else {
      targetUser = inviteData?.user || null;
      mode = 'invited';
    }
  } else {
    mode = 'assigned_existing';
  }

  if (!targetUser?.id) {
    return sendJson(res, 500, { error: 'Supabase Auth user could not be resolved.' });
  }

  // Ensure profile exists and stores full name without violating customer_profiles.role CHECK constraint
  const { data: existingProfile } = await adminClient
    .from('customer_profiles')
    .select('id, full_name, role')
    .eq('id', targetUser.id)
    .maybeSingle();

  if (!existingProfile) {
    await adminClient.from('customer_profiles').upsert(
      {
        id: targetUser.id,
        full_name: fullName,
        email,
        role: 'customer',
      },
      { onConflict: 'id' }
    );
  } else if (!existingProfile.full_name || mode === 'invited') {
    await adminClient
      .from('customer_profiles')
      .update({ full_name: fullName, email })
      .eq('id', targetUser.id);
  }

  // For newly invited Verification Admins, remove auto-triggered 'customer' role so login routes straight to /manufacturer/admin-approvals
  if (mode === 'invited') {
    await adminClient
      .from('platform_user_roles')
      .delete()
      .eq('user_id', targetUser.id)
      .eq('role_id', 'customer');
  }

  const { error: roleErr } = await adminClient.from('platform_user_roles').upsert(
    {
      user_id: targetUser.id,
      role_id: CANONICAL_VERIFICATION_ROLE,
      assigned_by: authContext.caller.id,
    },
    { onConflict: 'user_id,role_id' }
  );

  if (roleErr) {
    return sendJson(res, 500, {
      error: roleErr.message || 'Failed to assign manufacturer_verification_admin role.',
    });
  }

  return sendJson(res, 200, {
    ok: true,
    mode,
    message:
      mode === 'invited'
        ? `Invitation sent to ${email} and manufacturer_verification_admin assigned.`
        : `${email} already has an account; manufacturer_verification_admin role assigned.`,
    administrator: {
      userId: targetUser.id,
      fullName,
      email,
      role: CANONICAL_VERIFICATION_ROLE,
      isSuperAdmin: false,
      isVerificationAdmin: true,
      status:
        targetUser.email_confirmed_at || targetUser.last_sign_in_at
          ? 'Active'
          : 'Invite Pending',
      invitedAt: targetUser.invited_at || new Date().toISOString(),
      lastSignInAt: targetUser.last_sign_in_at || null,
    },
  });
}

async function handleAssignVerificationAdmin(req, res, authContext, cfg) {
  const body = await readJsonBody(req);
  const rawUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
  const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

  let targetUserId = UUID_REGEX.test(rawUserId) ? rawUserId : '';
  let targetEmail = EMAIL_REGEX.test(rawEmail) ? rawEmail : '';

  if (!targetUserId && !targetEmail) {
    return sendJson(res, 400, { error: 'Provide a valid userId or email address.' });
  }

  if (cfg.hasServiceRole && authContext.adminClient) {
    await ensureCanonicalVerificationRole(authContext.adminClient);
    if (!targetUserId && targetEmail) {
      const { byEmail } = await listAllAuthUsersMap(authContext.adminClient);
      const found = byEmail.get(targetEmail);
      if (found) targetUserId = found.id;
    }
  }

  if (!targetUserId && targetEmail) {
    const { data: prof } = await authContext.dbClient
      .from('customer_profiles')
      .select('id, email')
      .ilike('email', targetEmail)
      .maybeSingle();
    if (prof?.id) targetUserId = prof.id;
  }

  if (!targetUserId) {
    return sendJson(res, 404, {
      error: 'No existing account found for that email. Send an invitation to create one.',
    });
  }

  // Try canonical role first, fallback to legacy 'verification_admin' only if canonical FK doesn't exist yet and service role isn't present
  let { error: assignErr } = await authContext.dbClient.from('platform_user_roles').upsert(
    {
      user_id: targetUserId,
      role_id: CANONICAL_VERIFICATION_ROLE,
      assigned_by: authContext.caller.id,
    },
    { onConflict: 'user_id,role_id' }
  );

  if (assignErr && assignErr.code === '23503') {
    const retry = await authContext.dbClient.from('platform_user_roles').upsert(
      {
        user_id: targetUserId,
        role_id: 'verification_admin',
        assigned_by: authContext.caller.id,
      },
      { onConflict: 'user_id,role_id' }
    );
    assignErr = retry.error;
  }

  if (assignErr) {
    return sendJson(res, 400, {
      error: assignErr.message || 'Unable to assign Verification Admin role.',
    });
  }

  return sendJson(res, 200, {
    ok: true,
    message: 'Assigned manufacturer_verification_admin role.',
  });
}

async function handleRevokeVerificationAdmin(req, res, authContext) {
  const body = await readJsonBody(req);
  const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';

  if (!UUID_REGEX.test(targetUserId)) {
    return sendJson(res, 400, { error: 'Valid administrator userId is required.' });
  }

  if (targetUserId === authContext.caller.id) {
    return sendJson(res, 400, { error: 'You cannot revoke your own administrator access.' });
  }

  const [adminCheck, superRoleCheck] = await Promise.all([
    authContext.dbClient
      .from('admin_users')
      .select('user_id')
      .eq('user_id', targetUserId)
      .maybeSingle(),
    authContext.dbClient
      .from('platform_user_roles')
      .select('role_id')
      .eq('user_id', targetUserId)
      .eq('role_id', 'super_admin')
      .maybeSingle(),
  ]);

  if (adminCheck.data?.user_id || superRoleCheck.data?.role_id === 'super_admin') {
    return sendJson(res, 400, {
      error: 'Super Admin accounts cannot be revoked from Verification Admin management.',
    });
  }

  const { error: delErr } = await authContext.dbClient
    .from('platform_user_roles')
    .delete()
    .eq('user_id', targetUserId)
    .in('role_id', VERIFICATION_ROLE_IDS);

  if (delErr) {
    return sendJson(res, 400, {
      error: delErr.message || 'Unable to revoke Verification Admin role.',
    });
  }

  return sendJson(res, 200, {
    ok: true,
    message: 'Verification Admin role revoked.',
  });
}

async function handleAdminApiRequest(req, res) {
  const urlStr = req.url || '/';
  let pathname = '/';
  try {
    pathname = new URL(urlStr, 'http://localhost').pathname;
  } catch {
    return false;
  }

  if (!pathname.startsWith('/api/admin/')) {
    return false;
  }

  const cfg = getSupabaseServerConfig();
  if (!cfg.hasPublicConfig) {
    sendJson(res, 503, { error: 'Supabase URL and anon key are not configured on the server.' });
    return true;
  }

  try {
    const authContext = await authenticateSuperAdmin(req, cfg);
    if (!authContext.ok) {
      sendJson(res, authContext.status, { error: authContext.error });
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/admin/verification-admins') {
      const directory = await buildAdministratorDirectory(authContext, cfg);
      sendJson(res, 200, directory);
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/verification-admins/invite') {
      await handleInviteVerificationAdmin(req, res, authContext, cfg);
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/verification-admins/assign') {
      await handleAssignVerificationAdmin(req, res, authContext, cfg);
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/admin/verification-admins/revoke') {
      await handleRevokeVerificationAdmin(req, res, authContext);
      return true;
    }

    sendJson(res, 404, { error: 'Admin API endpoint not found.' });
    return true;
  } catch (err) {
    const status = err && typeof err.statusCode === 'number' ? err.statusCode : 500;
    const message =
      err && typeof err.message === 'string' ? err.message : 'Unexpected server error.';
    sendJson(res, status, { error: message });
    return true;
  }
}

module.exports = {
  handleAdminApiRequest,
};
