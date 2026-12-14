import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { TopBar } from '@/components/common/TopBar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/common/Button';
import { useAppStore } from '@/store/useAppStore';

function maskTail(val?: string): string {
  if (!val) return '—';
  if (val.length <= 4) return val;
  return `${'•'.repeat(val.length - 4)}${val.slice(-4)}`;
}

export default function SupplierProfileScreen() {
  const router = useRouter();
  const signOut = useAppStore((s) => s.signOut);
  const showToast = useAppStore((s) => s.showToast);
  const supplierProfile = useAppStore((s) => s.supplierProfile);
  const customerUser = useAppStore((s) => s.customerUser);

  const [orgName, setOrgName] = useState(
    supplierProfile?.organizationName || 'GreenHarvest FPO'
  );
  const [contact, setContact] = useState(
    supplierProfile
      ? `${supplierProfile.contactPerson} · ${supplierProfile.mobile}`
      : customerUser?.fullName
      ? `${customerUser.fullName} · ${customerUser.mobile ?? ''}`
      : 'Suresh Naidu · +91 98480 22190'
  );
  const [editModal, setEditModal] = useState(false);

  const initials =
    orgName
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'SP';

  return (
    <View style={styles.root}>
      <TopBar title="Supplier Profile" showBack avatarText={initials} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.name}>{orgName}</Text>
          <Text style={styles.sub}>{contact}</Text>
          <View style={{ marginTop: 8 }}>
            <StatusBadge
              label={
                supplierProfile?.status
                  ? `${supplierProfile.status.toUpperCase()} SUPPLIER`
                  : 'VERIFIED FPO SUPPLIER'
              }
              tone={supplierProfile?.status === 'Approved' || !supplierProfile ? 'green' : 'amber'}
            />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>Supplier & verification details</Text>
            <Pressable onPress={() => setEditModal(true)}>
              <Text style={styles.editLink}>Edit</Text>
            </Pressable>
          </View>
          {[
            ['Supplier Type', supplierProfile?.supplierType || 'Farmer Producer Organization'],
            ['Email', supplierProfile?.email || customerUser?.email || 'contact@greenharvest.in'],
            [
              'Aadhaar Verification',
              supplierProfile?.aadhaarNumber
                ? `${maskTail(supplierProfile.aadhaarNumber)} (${
                    supplierProfile.aadhaarVerified ? 'Verified' : 'Submitted'
                  })`
                : 'Awaiting KYC submission',
            ],
            ['Bank Name', supplierProfile?.bankName || 'State Bank of India'],
            ['Account No.', maskTail(supplierProfile?.accountNumber) || '••••••••2190'],
            ['IFSC & Branch', supplierProfile?.ifscCode ? `${supplierProfile.ifscCode} · ${supplierProfile.branchName}` : 'Chittoor Main Branch'],
          ].map(([k, v], idx, arr) => (
            <View key={k} style={[styles.row, idx === arr.length - 1 && styles.rowLast]}>
              <Text style={styles.lbl}>{k}</Text>
              <Text style={styles.val}>{v}</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>KYC & payout readiness</Text>
          {[
            'Aadhaar Identity Verification',
            'Bank Settlement Account (IFSC)',
          ].map((doc) => (
            <View key={doc} style={styles.docRow}>
              <Ionicons name="checkmark-circle" size={18} color={Colors.primaryGreen} />
              <Text style={styles.docText}>{doc}</Text>
              <StatusBadge
                label={supplierProfile?.aadhaarNumber ? 'SUBMITTED' : 'VERIFIED'}
                tone="green"
              />
            </View>
          ))}
        </View>

        <Button
          title="Sign out"
          variant="secondary"
          fullWidth
          onPress={() => {
            signOut();
            router.replace('/auth/login');
          }}
          style={{ marginTop: 14 }}
        />
      </ScrollView>

      <Modal visible={editModal} transparent animationType="slide" onRequestClose={() => setEditModal(false)}>
        <Pressable style={styles.backdrop} onPress={() => setEditModal(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>Edit FPO profile</Text>
            <TextInput value={orgName} onChangeText={setOrgName} style={styles.input} />
            <TextInput value={contact} onChangeText={setContact} style={styles.input} />
            <Button
              title="Save changes"
              fullWidth
              onPress={() => {
                setEditModal(false);
                showToast('FPO profile details updated');
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  scroll: { paddingHorizontal: 18, paddingBottom: 32 },
  header: { alignItems: 'center', paddingVertical: 18 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: Colors.primaryGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  avatarText: { fontFamily: Fonts.serif, fontSize: 24, color: Colors.white },
  name: { fontFamily: Fonts.serif, fontSize: 24, color: Colors.ink },
  sub: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.muted, marginTop: 3 },
  card: {
    marginTop: 12,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 15,
    gap: 8,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.ink },
  editLink: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.primaryGreen },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.line,
  },
  rowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  lbl: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.muted },
  val: { fontFamily: Fonts.sansSemiBold, fontSize: 12, color: Colors.ink },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  docText: { fontFamily: Fonts.sansMedium, fontSize: 12, color: Colors.ink, flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(23,62,41,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontFamily: Fonts.serif, fontSize: 21, color: Colors.ink },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    fontFamily: Fonts.sans,
    fontSize: 13,
    color: Colors.ink,
  },
});
