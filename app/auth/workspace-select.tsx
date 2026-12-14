import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { BrandMark } from '@/components/common/BrandMark';
import { Button } from '@/components/common/Button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { buildWorkspaceOptions, WorkspaceOption } from '@/lib/authRouting';
import { useAppStore } from '@/store/useAppStore';

export default function WorkspaceSelectScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const customerUser = useAppStore((s) => s.customerUser);
  const manufacturerProfile = useAppStore((s) => s.manufacturerProfile);
  const signIn = useAppStore((s) => s.signIn);
  const signOut = useAppStore((s) => s.signOut);

  useEffect(() => {
    if (!customerUser) {
      router.replace('/auth/login');
    }
  }, [customerUser, router]);

  if (!customerUser) {
    return null;
  }

  const mfgStatus = manufacturerProfile?.status ?? customerUser.manufacturerStatus;
  const options = buildWorkspaceOptions(customerUser.authorizedRoles ?? ['customer'], mfgStatus);

  const handleSelect = (opt: WorkspaceOption) => {
    signIn(opt.role);
    router.replace(opt.route as any);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.scroll,
        { paddingTop: Math.max(insets.top, 18) + 12, paddingBottom: Math.max(insets.bottom, 24) },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.brandWrap}>
        <BrandMark />
      </View>

      <View style={styles.headerBlock}>
        <Text style={styles.kicker}>AUTHORIZED WORKSPACES</Text>
        <Text style={styles.title}>Select a workspace to continue</Text>
        <Text style={styles.subtitle}>
          Signed in as {customerUser.fullName} ({customerUser.email}). Choose from the roles assigned to your account.
        </Text>
      </View>

      <View style={styles.list}>
        {options.map((opt) => (
          <Pressable
            key={opt.role}
            onPress={() => handleSelect(opt)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <View style={styles.iconBox}>
              <Ionicons name={opt.icon} size={22} color={Colors.primaryGreen} />
            </View>
            <View style={styles.copy}>
              <View style={styles.topRow}>
                <Text style={styles.cardTitle}>{opt.title}</Text>
                <StatusBadge
                  label={opt.badge}
                  tone={
                    opt.role === 'super_admin' ||
                    opt.role === 'manufacturer_verification_admin' ||
                    opt.role === 'verification_admin'
                      ? 'blue'
                      : 'green'
                  }
                />
              </View>
              <Text style={styles.cardSub}>{opt.subtitle}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.muted} />
          </Pressable>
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
        style={{ marginTop: 24 }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.cream,
  },
  scroll: {
    paddingHorizontal: 22,
  },
  brandWrap: {
    alignItems: 'center',
    marginBottom: 24,
  },
  headerBlock: {
    marginBottom: 20,
    gap: 6,
  },
  kicker: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: Colors.primaryGreen,
  },
  title: {
    fontFamily: Fonts.serif,
    fontSize: 28,
    lineHeight: 32,
    color: Colors.darkGreen,
  },
  subtitle: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.muted,
  },
  list: {
    gap: 12,
  },
  card: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: {
    opacity: 0.88,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.paleGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  cardTitle: {
    fontFamily: Fonts.sansBold,
    fontSize: 14,
    color: Colors.ink,
  },
  cardSub: {
    fontFamily: Fonts.sans,
    fontSize: 11,
    lineHeight: 16,
    color: Colors.muted,
  },
});
