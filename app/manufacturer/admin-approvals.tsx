import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii, StatusTone } from '@/constants/theme';
import { TopBar } from '@/components/common/TopBar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/common/Button';
import { manufacturerSupabaseRepository } from '@/data/repositories/manufacturerSupabaseRepository';
import {
  adminUsersRepository,
  PlatformAdministratorRecord,
} from '@/data/repositories/adminUsersRepository';
import { useAppStore } from '@/store/useAppStore';
import {
  ManufacturerApplicationDetail,
  ManufacturerApplicationStatus,
  ManufacturerDocument,
  ManufacturerProfile,
} from '@/types';

const STATUS_FILTERS: (ManufacturerApplicationStatus | 'All')[] = [
  'All',
  'Pending',
  'Under Review',
  'Approved',
  'Rejected',
  'Suspended',
  'Draft',
];

function toneForStatus(status: ManufacturerApplicationStatus): StatusTone {
  switch (status) {
    case 'Approved':
      return 'green';
    case 'Rejected':
    case 'Suspended':
      return 'red';
    case 'Under Review':
      return 'blue';
    case 'Pending':
      return 'amber';
    default:
      return 'grey';
  }
}

function maskAccountNumber(num?: string): string {
  if (!num) return '—';
  if (num.length <= 4) return num;
  return `${'•'.repeat(num.length - 4)}${num.slice(-4)}`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminManufacturerApprovalsScreen() {
  const router = useRouter();
  const customerUser = useAppStore((s) => s.customerUser);
  const showToast = useAppStore((s) => s.showToast);
  const signOut = useAppStore((s) => s.signOut);

  const isSuperAdmin = Boolean(
    customerUser?.isSuperAdmin ||
      customerUser?.role === 'admin' ||
      customerUser?.role === 'super_admin' ||
      customerUser?.authorizedRoles?.includes('super_admin')
  );
  const isAdmin = Boolean(
    isSuperAdmin ||
      customerUser?.isAdmin ||
      customerUser?.isVerificationAdmin ||
      customerUser?.role === 'manufacturer_verification_admin' ||
      customerUser?.role === 'verification_admin' ||
      customerUser?.authorizedRoles?.includes('manufacturer_verification_admin') ||
      customerUser?.authorizedRoles?.includes('verification_admin')
  );
  const canSwitchWorkspaces = (customerUser?.authorizedRoles?.length ?? 0) > 1;

  const [activeTab, setActiveTab] = useState<'queue' | 'admins'>('queue');
  const [filterStatus, setFilterStatus] = useState<ManufacturerApplicationStatus | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [allApplications, setAllApplications] = useState<ManufacturerProfile[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [adminsLoading, setAdminsLoading] = useState(false);
  const [administrators, setAdministrators] = useState<PlatformAdministratorRecord[]>([]);
  const [adminsError, setAdminsError] = useState<string | null>(null);
  const [serviceRoleConfigured, setServiceRoleConfigured] = useState(true);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PlatformAdministratorRecord | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<ManufacturerApplicationDetail | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [showFullBank, setShowFullBank] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{
    doc: ManufacturerDocument;
    signedUrl: string;
  } | null>(null);

  const loadList = async () => {
    if (!isAdmin) return;
    setLoading(true);
    setLoadError(null);
    const res = await manufacturerSupabaseRepository.adminListApplications('All');
    setLoading(false);
    if (res.error) {
      setLoadError(res.error);
      return;
    }
    setAllApplications(res.applications);
  };

  const loadAdministrators = async () => {
    if (!isSuperAdmin) return;
    setAdminsLoading(true);
    setAdminsError(null);
    const res = await adminUsersRepository.listAdministrators();
    setAdminsLoading(false);
    setServiceRoleConfigured(res.serviceRoleConfigured);
    if (res.error) {
      setAdminsError(res.error);
      return;
    }
    setAdministrators(res.administrators);
  };

  useEffect(() => {
    loadList();
  }, [isAdmin]);

  useEffect(() => {
    if (isSuperAdmin) {
      loadAdministrators();
    }
  }, [isSuperAdmin]);

  const statusCounts = useMemo(() => {
    return {
      total: allApplications.length,
      pending: allApplications.filter((a) => a.status === 'Pending').length,
      underReview: allApplications.filter((a) => a.status === 'Under Review').length,
      approved: allApplications.filter((a) => a.status === 'Approved').length,
      rejected: allApplications.filter((a) => a.status === 'Rejected').length,
      suspended: allApplications.filter((a) => a.status === 'Suspended').length,
    };
  }, [allApplications]);

  const applications = useMemo(() => {
    if (filterStatus === 'All') return allApplications;
    return allApplications.filter((a) => a.status === filterStatus);
  }, [allApplications, filterStatus]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return applications;
    return applications.filter(
      (a) =>
        a.companyName.toLowerCase().includes(q) ||
        a.fullName.toLowerCase().includes(q) ||
        a.businessEmail.toLowerCase().includes(q) ||
        a.fssaiNumber.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q)
    );
  }, [applications, searchQuery]);

  const openApplication = async (manufacturerId: string) => {
    setDetailLoading(true);
    setActionReason('');
    setShowFullBank(false);
    const res = await manufacturerSupabaseRepository.adminGetApplicationDetail(manufacturerId);
    setDetailLoading(false);
    if (res.error || !res.detail) {
      showToast(res.error ?? 'Unable to load application details');
      return;
    }
    setAdminNotes(res.detail.profile.adminNotes);
    setSelectedDetail(res.detail);
  };

  const handleAdminAction = async (
    action: 'start_review' | 'approve' | 'reject' | 'request_docs' | 'suspend' | 'reactivate'
  ) => {
    if (!selectedDetail) return;
    if ((action === 'reject' || action === 'suspend' || action === 'request_docs') && !actionReason.trim()) {
      showToast('Enter a clear reason or document request note first');
      return;
    }
    setActionBusy(true);
    const res = await manufacturerSupabaseRepository.adminUpdateApplicationStatus({
      manufacturerId: selectedDetail.profile.id,
      action,
      note: actionReason,
      adminNotes,
    });
    setActionBusy(false);

    if (res.error || !res.profile) {
      showToast(res.error ?? 'Action failed');
      return;
    }

    showToast(`Manufacturer status updated to ${res.profile.status}`);
    setActionReason('');
    await openApplication(selectedDetail.profile.id);
    await loadList();
  };

  const handleOpenDoc = async (doc: ManufacturerDocument) => {
    const res = await manufacturerSupabaseRepository.adminGetSignedDocUrl(doc.storagePath);
    if (res.error || !res.url) {
      showToast(res.error ?? 'Unable to generate secure document preview URL');
      return;
    }
    setPreviewDoc({ doc, signedUrl: res.url });
  };

  const handleMarkDocStatus = async (
    doc: ManufacturerDocument,
    status: 'Verified' | 'Needs Resubmission'
  ) => {
    const res = await manufacturerSupabaseRepository.adminUpdateDocumentStatus(
      doc.id,
      status,
      actionReason
    );
    if (res.error || !res.document) {
      showToast(res.error ?? 'Could not update document badge');
      return;
    }
    showToast(`${doc.fileName} marked ${status}`);
    if (selectedDetail) {
      await openApplication(selectedDetail.profile.id);
    }
  };

  const handleInviteVerificationAdmin = async () => {
    setInviteFeedback(null);
    const trimmedName = inviteName.trim();
    const trimmedEmail = inviteEmail.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setInviteFeedback({
        type: 'error',
        text: 'Enter the verification administrator’s full name.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setInviteFeedback({
        type: 'error',
        text: 'Enter a valid email address.',
      });
      return;
    }

    setInviteBusy(true);
    const res = await adminUsersRepository.inviteVerificationAdmin({
      fullName: trimmedName,
      email: trimmedEmail,
    });
    setInviteBusy(false);

    if (!res.ok) {
      setInviteFeedback({
        type: 'error',
        text: res.error ?? 'Could not send invitation.',
      });
      return;
    }

    setInviteName('');
    setInviteEmail('');
    setInviteFeedback({
      type: 'success',
      text:
        res.message ??
        `Invitation sent to ${trimmedEmail} with manufacturer_verification_admin access.`,
    });
    showToast('Verification Admin invited');
    await loadAdministrators();
  };

  const confirmRevokeAdmin = async () => {
    if (!revokeTarget) return;
    setRevokeBusy(true);
    const res = await adminUsersRepository.revokeVerificationAdmin(revokeTarget.userId);
    setRevokeBusy(false);

    if (!res.ok) {
      showToast(res.error ?? 'Unable to revoke administrator role');
      setRevokeTarget(null);
      return;
    }

    showToast(`Revoked Verification Admin access for ${revokeTarget.fullName}`);
    setRevokeTarget(null);
    await loadAdministrators();
  };

  if (!isAdmin) {
    return (
      <View style={styles.root}>
        <TopBar title="Admin Approvals" showBack avatarText="SL" />
        <View style={styles.centerLock}>
          <Ionicons name="shield-outline" size={32} color={Colors.chiliRedDark} />
          <Text style={styles.lockTitle}>Administrator Access Required</Text>
          <Text style={styles.lockSub}>
            Only authorized PicklePro Verification Administrators or Super Admins may inspect manufacturer verification files and manage approvals.
          </Text>
          <Button title="Return" onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <TopBar
        title={isSuperAdmin ? 'Super Admin Dashboard' : 'Verification Admin Queue'}
        showBack={canSwitchWorkspaces}
        avatarText={isSuperAdmin ? 'SA' : 'VA'}
      />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.innerColumn}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {isSuperAdmin ? 'Super Admin Console' : 'Verification Dashboard'}
              </Text>
              <Text style={styles.sub}>
                {isSuperAdmin
                  ? 'Manage verification administrators, inspect KYC & FSSAI records, and oversee approvals'
                  : 'Inspect KYC, FSSAI certificates, plant info, and manage manufacturer approvals'}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button
                title="Refresh"
                variant="secondary"
                compact
                loading={activeTab === 'admins' ? adminsLoading : loading}
                onPress={() => (activeTab === 'admins' ? loadAdministrators() : loadList())}
              />
              {canSwitchWorkspaces && (
                <Button
                  title="Workspaces"
                  variant="secondary"
                  compact
                  onPress={() => router.replace('/auth/workspace-select')}
                />
              )}
              <Button
                title="Sign out"
                variant="ghost"
                compact
                onPress={() => {
                  signOut();
                  router.replace('/auth/login');
                }}
              />
            </View>
          </View>

          {isSuperAdmin && (
            <View style={styles.adminTabBar}>
              <Pressable
                onPress={() => setActiveTab('queue')}
                style={[styles.adminTabBtn, activeTab === 'queue' && styles.adminTabBtnActive]}
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={16}
                  color={activeTab === 'queue' ? Colors.white : Colors.darkGreen}
                />
                <Text
                  style={[styles.adminTabText, activeTab === 'queue' && styles.adminTabTextActive]}
                >
                  Verification Queue ({statusCounts.pending + statusCounts.underReview})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setActiveTab('admins');
                  loadAdministrators();
                }}
                style={[styles.adminTabBtn, activeTab === 'admins' && styles.adminTabBtnActive]}
              >
                <Ionicons
                  name="people-outline"
                  size={16}
                  color={activeTab === 'admins' ? Colors.white : Colors.darkGreen}
                />
                <Text
                  style={[styles.adminTabText, activeTab === 'admins' && styles.adminTabTextActive]}
                >
                  Manage Administrators ({administrators.length})
                </Text>
              </Pressable>
            </View>
          )}

          {isSuperAdmin && activeTab === 'admins' ? (
            <View style={{ gap: 12 }}>
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.adminSectionKicker}>MANAGE ADMINISTRATORS</Text>
                    <Text style={styles.adminSectionTitle}>Invite Verification Admin</Text>
                  </View>
                  <StatusBadge label="SUPER ADMIN ONLY" tone="blue" />
                </View>

                <Text style={styles.adminSectionSub}>
                  Enter the administrator’s name and email to create a Supabase Auth account, send an invitation email, and assign the manufacturer_verification_admin role in platform_user_roles.
                </Text>

                {!serviceRoleConfigured && (
                  <View style={styles.warnBanner}>
                    <Ionicons name="key-outline" size={16} color={Colors.turmericText} />
                    <Text style={styles.warnBannerText}>
                      Add SUPABASE_SERVICE_ROLE_KEY in server environment Secrets to send Supabase Auth invitation emails.
                    </Text>
                  </View>
                )}

                {inviteFeedback && (
                  <View
                    style={[
                      styles.feedbackBanner,
                      inviteFeedback.type === 'success'
                        ? styles.feedbackSuccess
                        : styles.feedbackError,
                    ]}
                  >
                    <Ionicons
                      name={
                        inviteFeedback.type === 'success'
                          ? 'checkmark-circle'
                          : 'alert-circle'
                      }
                      size={16}
                      color={
                        inviteFeedback.type === 'success'
                          ? Colors.primaryGreen
                          : Colors.chiliRedDark
                      }
                    />
                    <Text
                      style={[
                        styles.feedbackText,
                        {
                          color:
                            inviteFeedback.type === 'success'
                              ? Colors.darkGreen
                              : Colors.chiliRedDark,
                        },
                      ]}
                    >
                      {inviteFeedback.text}
                    </Text>
                  </View>
                )}

                <View style={styles.inviteFields}>
                  <View style={{ gap: 5 }}>
                    <Text style={styles.fieldLbl}>Full Name</Text>
                    <TextInput
                      value={inviteName}
                      onChangeText={setInviteName}
                      placeholder="e.g. Priya Sharma"
                      placeholderTextColor={Colors.muted}
                      style={styles.input}
                    />
                  </View>

                  <View style={{ gap: 5 }}>
                    <Text style={styles.fieldLbl}>Work Email Address</Text>
                    <TextInput
                      value={inviteEmail}
                      onChangeText={setInviteEmail}
                      placeholder="priya@picklepro.in"
                      placeholderTextColor={Colors.muted}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoComplete="email"
                      style={styles.input}
                    />
                  </View>

                  <Button
                    title="Send Invitation"
                    fullWidth
                    loading={inviteBusy}
                    onPress={handleInviteVerificationAdmin}
                  />
                </View>
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>
                    Authorized Administrators ({administrators.length})
                  </Text>
                  <Button
                    title="Reload"
                    variant="ghost"
                    compact
                    loading={adminsLoading}
                    onPress={loadAdministrators}
                  />
                </View>

                {adminsError && <Text style={styles.errText}>{adminsError}</Text>}

                {adminsLoading && administrators.length === 0 ? (
                  <View style={styles.loadingBox}>
                    <ActivityIndicator color={Colors.primaryGreen} />
                  </View>
                ) : administrators.length === 0 ? (
                  <Text style={styles.emptySub}>No administrators loaded yet.</Text>
                ) : (
                  administrators.map((adm) => {
                    const isSelf = adm.userId === customerUser?.id;
                    return (
                      <View key={adm.userId} style={styles.adminRow}>
                        <View style={styles.adminAvatar}>
                          <Text style={styles.adminAvatarText}>
                            {(adm.fullName || adm.email || 'A')
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((w) => w[0]?.toUpperCase() ?? '')
                              .join('') || 'A'}
                          </Text>
                        </View>
                        <View style={{ flex: 1, gap: 3 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.docFile}>{adm.fullName || 'Administrator'}</Text>
                            <StatusBadge
                              label={adm.isSuperAdmin ? 'SUPER ADMIN' : 'VERIFICATION ADMIN'}
                              tone={adm.isSuperAdmin ? 'blue' : 'green'}
                            />
                            <StatusBadge
                              label={adm.status.toUpperCase()}
                              tone={adm.status === 'Active' ? 'green' : 'amber'}
                            />
                          </View>
                          <Text style={styles.docMeta}>{adm.email || adm.userId}</Text>
                          <Text style={styles.docMeta}>
                            Role ID: {adm.role}
                            {adm.lastSignInAt
                              ? ` · Last sign in: ${formatDateTime(adm.lastSignInAt)}`
                              : adm.invitedAt
                              ? ` · Invited: ${formatDateTime(adm.invitedAt)}`
                              : ''}
                          </Text>
                        </View>
                        {!adm.isSuperAdmin && !isSelf && (
                          <Button
                            title="Revoke"
                            variant="danger"
                            compact
                            onPress={() => setRevokeTarget(adm)}
                          />
                        )}
                      </View>
                    );
                  })
                )}
              </View>
            </View>
          ) : (
            <>
              <View style={styles.kpiGrid}>
                {[
                  { label: 'Total', count: statusCounts.total, filter: 'All' as const, tone: Colors.ink },
                  { label: 'Pending', count: statusCounts.pending, filter: 'Pending' as const, tone: Colors.turmericText },
                  { label: 'Under Review', count: statusCounts.underReview, filter: 'Under Review' as const, tone: Colors.blue },
                  { label: 'Approved', count: statusCounts.approved, filter: 'Approved' as const, tone: Colors.primaryGreen },
                  { label: 'Rejected', count: statusCounts.rejected, filter: 'Rejected' as const, tone: Colors.chiliRedDark },
                  { label: 'Suspended', count: statusCounts.suspended, filter: 'Suspended' as const, tone: Colors.chiliRedDark },
                ].map((kpi) => (
                  <Pressable
                    key={kpi.label}
                    onPress={() => setFilterStatus(kpi.filter)}
                    style={[styles.kpiCard, filterStatus === kpi.filter && styles.kpiCardActive]}
                  >
                    <Text style={[styles.kpiValue, { color: kpi.tone }]}>{kpi.count}</Text>
                    <Text style={styles.kpiLabel}>{kpi.label}</Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search company, owner, email, FSSAI or city..."
                placeholderTextColor={Colors.muted}
                style={styles.searchInput}
              />

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {STATUS_FILTERS.map((st) => (
                  <Pressable
                    key={st}
                    onPress={() => setFilterStatus(st)}
                    style={[styles.filterChip, filterStatus === st && styles.filterChipOn]}
                  >
                    <Text style={[styles.filterTxt, filterStatus === st && styles.filterTxtOn]}>
                      {st}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              {loadError && <Text style={styles.errText}>{loadError}</Text>}

              {loading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color={Colors.primaryGreen} />
                </View>
              ) : filteredApplications.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>No applications match this filter</Text>
                  <Text style={styles.emptySub}>
                    New manufacturer registrations submitted through Step 4 appear here immediately.
                  </Text>
                </View>
              ) : (
                filteredApplications.map((app) => (
                  <Pressable
                    key={app.id}
                    onPress={() => openApplication(app.id)}
                    style={({ pressed }) => [styles.appCard, pressed && styles.pressed]}
                  >
                    <View style={styles.appTop}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.appCompany}>
                          {app.companyName || app.fullName || 'Unnamed Applicant'}
                        </Text>
                        <Text style={styles.appMeta}>
                          {app.fullName} · {app.businessType} · {[app.city, app.state].filter(Boolean).join(', ') || 'Location pending'}
                        </Text>
                      </View>
                      <StatusBadge label={app.status.toUpperCase()} tone={toneForStatus(app.status)} />
                    </View>

                    <View style={styles.appBottom}>
                      <Text style={styles.appMeta}>
                        FSSAI: {app.fssaiNumber || '—'} · Submitted: {formatDateTime(app.submittedAt)}
                      </Text>
                      <Text style={styles.inspectLink}>Inspect →</Text>
                    </View>
                  </Pressable>
                ))
              )}
            </>
          )}
        </View>
      </ScrollView>

      {/* Application Detail Modal */}
      <Modal
        visible={Boolean(selectedDetail) || detailLoading}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedDetail(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedDetail?.profile.companyName || 'Application Inspection'}
              </Text>
              <Pressable onPress={() => setSelectedDetail(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </Pressable>
            </View>

            {detailLoading || !selectedDetail ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={Colors.primaryGreen} />
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
                <View style={styles.detailBanner}>
                  <StatusBadge
                    label={selectedDetail.profile.status.toUpperCase()}
                    tone={toneForStatus(selectedDetail.profile.status)}
                  />
                  <Text style={styles.detailBannerMeta}>
                    Submitted: {formatDateTime(selectedDetail.profile.submittedAt)} · Reviewed: {formatDateTime(selectedDetail.profile.reviewedAt)}
                  </Text>
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>Owner & Business Profile</Text>
                  {[
                    ['Owner Name', selectedDetail.profile.fullName],
                    ['Business Email', `${selectedDetail.profile.businessEmail} (${selectedDetail.profile.emailVerified ? 'Verified' : 'Unverified'})`],
                    ['Mobile', `${selectedDetail.profile.mobileNumber} (${selectedDetail.profile.mobileVerified ? 'Verified' : 'Unverified'})`],
                    ['Business Type', selectedDetail.profile.businessType],
                    ['PAN / GSTIN', `${selectedDetail.profile.panNumber || '—'} · ${selectedDetail.profile.gstin || '—'}`],
                    ['Reg. No. / Est.', `${selectedDetail.profile.businessRegNumber || '—'} · ${selectedDetail.profile.yearOfEstablishment || '—'}`],
                    ['Business Address', `${selectedDetail.profile.businessAddress}, ${selectedDetail.profile.city}, ${selectedDetail.profile.district}, ${selectedDetail.profile.state} ${selectedDetail.profile.pinCode}`],
                    ['Plant Address', selectedDetail.profile.manufacturingUnitAddress],
                    ['Contact Person', `${selectedDetail.profile.contactPersonName} (${selectedDetail.profile.designation})`],
                  ].map(([k, v]) => (
                    <View key={k} style={styles.kvRow}>
                      <Text style={styles.kvLbl}>{k}</Text>
                      <Text style={styles.kvVal}>{v || '—'}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>Manufacturing & FSSAI Credentials</Text>
                  {[
                    ['FSSAI License No.', selectedDetail.profile.fssaiNumber],
                    ['FSSAI Expiry', selectedDetail.profile.fssaiExpiryDate],
                    ['Production Capacity', selectedDetail.profile.productionCapacity],
                    ['Pickle Categories', selectedDetail.profile.pickleTypes.join(', ')],
                    ['Packaging Types', selectedDetail.profile.packagingTypes.join(', ')],
                    ['Shelf-Life Standards', selectedDetail.profile.shelfLifeStandards],
                    ['Raw Material Sources', selectedDetail.profile.rawMaterialSources],
                    ['Hygiene Certifications', selectedDetail.profile.hygieneCertifications || 'None listed'],
                  ].map(([k, v]) => (
                    <View key={k} style={styles.kvRow}>
                      <Text style={styles.kvLbl}>{k}</Text>
                      <Text style={styles.kvVal}>{v || '—'}</Text>
                    </View>
                  ))}
                </View>

                {selectedDetail.bankDetails && (
                  <View style={styles.sectionCard}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.sectionTitle}>Payout Bank Details</Text>
                      <Pressable onPress={() => setShowFullBank(!showFullBank)}>
                        <Text style={styles.inspectLink}>{showFullBank ? 'Mask' : 'Reveal'}</Text>
                      </Pressable>
                    </View>
                    {[
                      ['Account Holder', selectedDetail.bankDetails.accountHolderName],
                      ['Bank & Branch', `${selectedDetail.bankDetails.bankName} · ${selectedDetail.bankDetails.branchName}`],
                      ['Account No.', showFullBank ? selectedDetail.bankDetails.accountNumber : maskAccountNumber(selectedDetail.bankDetails.accountNumber)],
                      ['IFSC Code', selectedDetail.bankDetails.ifscCode],
                    ].map(([k, v]) => (
                      <View key={k} style={styles.kvRow}>
                        <Text style={styles.kvLbl}>{k}</Text>
                        <Text style={styles.kvVal}>{v || '—'}</Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>
                    Submitted Verification Documents ({selectedDetail.documents.length})
                  </Text>
                  {selectedDetail.documents.length === 0 ? (
                    <Text style={styles.emptySub}>No documents uploaded yet.</Text>
                  ) : (
                    selectedDetail.documents.map((doc) => (
                      <View key={doc.id} style={styles.docInspectRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.docFile}>{doc.fileName}</Text>
                          <Text style={styles.docMeta}>
                            {doc.docType.replace(/_/g, ' ').toUpperCase()} · {doc.verificationStatus}
                          </Text>
                        </View>
                        <View style={styles.docBtns}>
                          <Button title="View" variant="secondary" compact onPress={() => handleOpenDoc(doc)} />
                          <Button
                            title="Verify"
                            compact
                            onPress={() => handleMarkDocStatus(doc, 'Verified')}
                          />
                          <Button
                            title="Flag"
                            variant="danger"
                            compact
                            onPress={() => handleMarkDocStatus(doc, 'Needs Resubmission')}
                          />
                        </View>
                      </View>
                    ))
                  )}
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>Admin Review Decision</Text>
                  <TextInput
                    value={adminNotes}
                    onChangeText={setAdminNotes}
                    placeholder="Internal compliance notes..."
                    placeholderTextColor={Colors.muted}
                    style={styles.input}
                  />
                  <TextInput
                    value={actionReason}
                    onChangeText={setActionReason}
                    placeholder="Reason for rejection, document request, or suspension (shown to applicant)"
                    placeholderTextColor={Colors.muted}
                    multiline
                    style={[styles.input, { minHeight: 66, paddingTop: 10, textAlignVertical: 'top' }]}
                  />

                  <View style={styles.decisionGrid}>
                    <Button
                      title="Mark Under Review"
                      variant="secondary"
                      compact
                      loading={actionBusy}
                      onPress={() => handleAdminAction('start_review')}
                    />
                    <Button
                      title="Approve Manufacturer"
                      compact
                      loading={actionBusy}
                      onPress={() => handleAdminAction('approve')}
                    />
                    <Button
                      title="Request More Docs"
                      variant="turmeric"
                      compact
                      loading={actionBusy}
                      onPress={() => handleAdminAction('request_docs')}
                    />
                    <Button
                      title="Reject"
                      variant="danger"
                      compact
                      loading={actionBusy}
                      onPress={() => handleAdminAction('reject')}
                    />
                    {selectedDetail.profile.status === 'Suspended' ? (
                      <Button
                        title="Reactivate Account"
                        variant="secondary"
                        compact
                        loading={actionBusy}
                        onPress={() => handleAdminAction('reactivate')}
                      />
                    ) : (
                      <Button
                        title="Suspend Account"
                        variant="danger"
                        compact
                        loading={actionBusy}
                        onPress={() => handleAdminAction('suspend')}
                      />
                    )}
                  </View>
                </View>

                {selectedDetail.auditLogs.length > 0 && (
                  <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>Audit Trail</Text>
                    {selectedDetail.auditLogs.map((log) => (
                      <View key={log.id} style={styles.auditRow}>
                        <Text style={styles.docFile}>{log.action}</Text>
                        <Text style={styles.docMeta}>
                          {log.actorRole.toUpperCase()} · {formatDateTime(log.createdAt)}
                          {log.note ? ` · ${log.note}` : ''}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Signed URL Document Preview Modal */}
      <Modal
        visible={Boolean(previewDoc)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '85%' }]}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {previewDoc?.doc.fileName}
              </Text>
              <Pressable onPress={() => setPreviewDoc(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </Pressable>
            </View>
            {previewDoc &&
              (previewDoc.doc.mimeType.startsWith('image/') ? (
                <Image
                  source={{ uri: previewDoc.signedUrl }}
                  style={styles.previewImage}
                  resizeMode="contain"
                />
              ) : Platform.OS === 'web' ? (
                <View style={styles.pdfFrame}>
                  {React.createElement('iframe', {
                    src: previewDoc.signedUrl,
                    title: previewDoc.doc.fileName,
                    style: { width: '100%', height: 420, border: 'none', borderRadius: 10 },
                  })}
                </View>
              ) : (
                <View style={{ padding: 16 }}>
                  <Text style={styles.emptySub}>
                    Document signed URL generated securely for PDF inspection.
                  </Text>
                </View>
              ))}
          </View>
        </View>
      </Modal>

      {/* Revoke Verification Admin Confirmation Modal */}
      <Modal
        visible={Boolean(revokeTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setRevokeTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxWidth: 440 }]}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Revoke Verification Role?</Text>
              <Pressable onPress={() => setRevokeTarget(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </Pressable>
            </View>
            <Text style={styles.emptySub}>
              Remove manufacturer_verification_admin privileges from {revokeTarget?.fullName} ({revokeTarget?.email})? They will immediately lose access to the Verification Admin dashboard.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
              <Button
                title="Cancel"
                variant="secondary"
                compact
                onPress={() => setRevokeTarget(null)}
              />
              <Button
                title="Revoke Role"
                variant="danger"
                compact
                loading={revokeBusy}
                onPress={confirmRevokeAdmin}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  scroll: { paddingHorizontal: 18, paddingBottom: 34, paddingTop: 14 },
  innerColumn: { width: '100%', maxWidth: 820, alignSelf: 'center', gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  title: { fontFamily: Fonts.serif, fontSize: 24, color: Colors.darkGreen },
  sub: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.muted },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiCard: {
    minWidth: '30%',
    flexGrow: 1,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  kpiCardActive: {
    borderColor: Colors.primaryGreen,
    borderWidth: 1.5,
    backgroundColor: Colors.paleGreen,
  },
  kpiValue: { fontFamily: Fonts.serif, fontSize: 22 },
  kpiLabel: { fontFamily: Fonts.sansBold, fontSize: 10, color: Colors.muted, marginTop: 2 },
  searchInput: {
    height: 44,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    paddingHorizontal: 13,
    fontFamily: Fonts.sans,
    fontSize: 13,
    color: Colors.ink,
  },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.white,
  },
  filterChipOn: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
  filterTxt: { fontFamily: Fonts.sansMedium, fontSize: 11, color: Colors.muted },
  filterTxtOn: { color: Colors.white, fontFamily: Fonts.sansBold },
  appCard: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 15,
    gap: 8,
  },
  pressed: { opacity: 0.9 },
  appTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  appCompany: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.ink },
  appMeta: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  appBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inspectLink: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.primaryGreen },
  loadingBox: { padding: 30, alignItems: 'center' },
  emptyCard: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 22,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontFamily: Fonts.serif, fontSize: 19, color: Colors.ink },
  emptySub: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.muted, textAlign: 'center' },
  errText: { fontFamily: Fonts.sansSemiBold, fontSize: 12, color: Colors.chiliRedDark },
  centerLock: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 10 },
  lockTitle: { fontFamily: Fonts.serif, fontSize: 22, color: Colors.ink },
  lockSub: { fontFamily: Fonts.sans, fontSize: 12, lineHeight: 18, color: Colors.muted, textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(23, 62, 41, 0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 740,
    maxHeight: '90%',
    alignSelf: 'center',
    backgroundColor: Colors.cream,
    borderRadius: Radii.xl,
    padding: 18,
    gap: 12,
  },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  modalTitle: { flex: 1, fontFamily: Fonts.serif, fontSize: 22, color: Colors.darkGreen },
  detailBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.line,
    padding: 12,
  },
  detailBannerMeta: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  sectionCard: {
    backgroundColor: Colors.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    padding: 14,
    gap: 8,
  },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.ink },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.line,
  },
  kvLbl: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  kvVal: { fontFamily: Fonts.sansSemiBold, fontSize: 11, color: Colors.ink, flex: 1, textAlign: 'right' },
  docInspectRow: {
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.line,
  },
  docFile: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.ink },
  docMeta: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  docBtns: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    backgroundColor: Colors.creamWarm,
    paddingHorizontal: 12,
    fontFamily: Fonts.sans,
    fontSize: 12,
    color: Colors.ink,
  },
  decisionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  auditRow: {
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.line,
  },
  previewImage: { width: '100%', height: 420, borderRadius: Radii.md, backgroundColor: Colors.white },
  pdfFrame: { width: '100%', height: 420, backgroundColor: Colors.white, borderRadius: Radii.md },
  adminTabBar: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 5,
  },
  adminTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
  },
  adminTabBtnActive: {
    backgroundColor: Colors.primaryGreen,
  },
  adminTabText: {
    fontFamily: Fonts.sansBold,
    fontSize: 12,
    color: Colors.darkGreen,
  },
  adminTabTextActive: {
    color: Colors.white,
  },
  adminSectionKicker: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: Colors.primaryGreen,
  },
  adminSectionTitle: {
    fontFamily: Fonts.serif,
    fontSize: 20,
    color: Colors.darkGreen,
    marginTop: 2,
  },
  adminSectionSub: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.muted,
  },
  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFF7DF',
    borderWidth: 1,
    borderColor: '#F3D89A',
    borderRadius: Radii.md,
    padding: 10,
  },
  warnBannerText: {
    flex: 1,
    fontFamily: Fonts.sansMedium,
    fontSize: 11,
    lineHeight: 16,
    color: Colors.turmericText,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: 10,
  },
  feedbackSuccess: {
    backgroundColor: Colors.paleGreen,
    borderColor: Colors.softGreenBorder,
  },
  feedbackError: {
    backgroundColor: Colors.chiliRedSoft,
    borderColor: '#F2C1BA',
  },
  feedbackText: {
    flex: 1,
    fontFamily: Fonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 17,
  },
  inviteFields: {
    gap: 10,
    marginTop: 4,
  },
  fieldLbl: {
    fontFamily: Fonts.sansBold,
    fontSize: 11,
    color: Colors.ink,
  },
  adminRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.line,
  },
  adminAvatar: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.paleGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminAvatarText: {
    fontFamily: Fonts.serif,
    fontSize: 15,
    color: Colors.primaryGreen,
  },
});
