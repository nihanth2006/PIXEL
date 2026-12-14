import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { BrandMark } from '@/components/common/BrandMark';
import { Button } from '@/components/common/Button';
import { useAppStore } from '@/store/useAppStore';
import { LoginFormValues, loginSchema } from '@/services';
import { customerSupabaseRepository } from '@/data/repositories/customerSupabaseRepository';
import { resolvePostLoginNavigation } from '@/lib/authRouting';
import { supabase } from '@/lib/supabase';

export default function UnifiedLoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const signIn = useAppStore((s) => s.signIn);
  const setCustomerUser = useAppStore((s) => s.setCustomerUser);
  const setSupplierProfile = useAppStore((s) => s.setSupplierProfile);
  const hydrateCustomerFromSupabase = useAppStore((s) => s.hydrateCustomerFromSupabase);
  const showToast = useAppStore((s) => s.showToast);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotFeedback, setForgotFeedback] = useState<string | null>(null);

  const [inviteSetupOpen, setInviteSetupOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [inviteSetupBusy, setInviteSetupBusy] = useState(false);
  const [inviteSetupError, setInviteSetupError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const hash = window.location.hash || '';
      const search = window.location.search || '';
      if (
        hash.includes('type=invite') ||
        hash.includes('type=recovery') ||
        search.includes('type=invite') ||
        search.includes('type=recovery')
      ) {
        setInviteSetupOpen(true);
      }
    }

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setInviteSetupOpen(true);
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setAuthError(null);
    if (!customerSupabaseRepository.isConfigured()) {
      setAuthError('Authentication service is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await customerSupabaseRepository.signInCustomer(
        values.identifier,
        values.password
      );
      if (res.error || !res.user) {
        setAuthError(res.error ?? 'Invalid email address or password.');
        return;
      }

      setCustomerUser(res.user);
      setSupplierProfile(res.supplierProfile ?? null);

      await hydrateCustomerFromSupabase();

      const latestState = useAppStore.getState();
      const latestUser = latestState.customerUser ?? res.user;
      const mfgStatus =
        latestState.manufacturerProfile?.status ?? latestUser.manufacturerStatus ?? null;

      const nav = resolvePostLoginNavigation({
        authorizedRoles: latestUser.authorizedRoles ?? ['customer'],
        manufacturerStatus: mfgStatus,
      });

      signIn(nav.primaryRole);
      showToast(`Signed in as ${latestUser.fullName}`);
      router.replace(nav.route as any);
    } finally {
      setSubmitting(false);
    }
  };

  const openForgotModal = () => {
    setForgotEmail(getValues('identifier') || '');
    setForgotFeedback(null);
    setForgotOpen(true);
  };

  const handleSendReset = async () => {
    setForgotFeedback(null);
    setForgotBusy(true);
    const res = await customerSupabaseRepository.resetPasswordForEmail(forgotEmail);
    setForgotBusy(false);
    if (!res.ok) {
      setForgotFeedback(res.error ?? 'Unable to send reset link.');
      return;
    }
    showToast('Password reset link sent to your email');
    setForgotOpen(false);
  };

  const handleCompleteInviteSetup = async () => {
    setInviteSetupError(null);
    if (!supabase) {
      setInviteSetupError('Authentication service is not configured.');
      return;
    }
    if (newPassword.length < 8) {
      setInviteSetupError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setInviteSetupError('Passwords do not match.');
      return;
    }

    setInviteSetupBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setInviteSetupError(error.message);
        return;
      }

      await hydrateCustomerFromSupabase();
      const latestState = useAppStore.getState();
      const latestUser = latestState.customerUser;
      const mfgStatus =
        latestState.manufacturerProfile?.status ?? latestUser?.manufacturerStatus ?? null;

      const nav = resolvePostLoginNavigation({
        authorizedRoles: latestUser?.authorizedRoles ?? ['customer'],
        manufacturerStatus: mfgStatus,
      });

      signIn(nav.primaryRole);
      setInviteSetupOpen(false);
      showToast('Account setup complete');
      router.replace(nav.route as any);
    } finally {
      setInviteSetupBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: Math.max(insets.top, 20) + 12, paddingBottom: Math.max(insets.bottom, 28) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandWrap}>
          <BrandMark />
        </View>

        <View style={styles.titleBlock}>
          <Text style={styles.kicker}>UNIFIED SIGN IN</Text>
          <Text style={styles.title}>Welcome back to PicklePro.</Text>
          <Text style={styles.subtitle}>
            Sign in with your registered email and password. You will be routed automatically to your authorized workspace.
          </Text>
        </View>

        {Boolean(authError) && (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle" size={18} color={Colors.chiliRedDark} />
            <Text style={styles.errorBannerText}>{authError}</Text>
          </View>
        )}

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Email address</Text>
          <Controller
            control={control}
            name="identifier"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextInput
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="name@company.in"
                placeholderTextColor={Colors.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                style={[styles.input, errors.identifier && styles.inputError]}
              />
            )}
          />
          {errors.identifier && (
            <Text style={styles.errorText}>{errors.identifier.message}</Text>
          )}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Password</Text>
          <View style={[styles.passwordBox, errors.password && styles.inputError]}>
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Enter your password"
                  placeholderTextColor={Colors.muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={styles.passwordInput}
                />
              )}
            />
            <Pressable
              onPress={() => setShowPassword(!showPassword)}
              hitSlop={8}
              style={styles.eyeBtn}
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={Colors.primaryGreen}
              />
              <Text style={styles.showBtn}>{showPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>
          {errors.password && (
            <Text style={styles.errorText}>{errors.password.message}</Text>
          )}
        </View>

        <Pressable onPress={openForgotModal} style={styles.forgotBtn}>
          <Text style={styles.forgotText}>Forgot password?</Text>
        </Pressable>

        <Button
          title="Sign In"
          fullWidth
          loading={submitting}
          onPress={handleSubmit(onSubmit)}
        />

        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerLabel}>NEW TO PICKLEPRO?</Text>
          <View style={styles.dividerLine} />
        </View>

        <Button
          title="Create New Account"
          variant="secondary"
          fullWidth
          onPress={() => router.push('/auth/register')}
        />

        <View style={styles.securityNote}>
          <Ionicons name="lock-closed-outline" size={14} color={Colors.muted} />
          <Text style={styles.securityNoteText}>
            Role access and manufacturer approvals are verified automatically after sign-in.
          </Text>
        </View>
      </ScrollView>

      <Modal
        visible={forgotOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setForgotOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setForgotOpen(false)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Reset password</Text>
              <Pressable onPress={() => setForgotOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </Pressable>
            </View>
            <Text style={styles.modalSub}>
              Enter your registered email address and we will send a password reset link.
            </Text>
            <TextInput
              value={forgotEmail}
              onChangeText={setForgotEmail}
              placeholder="name@company.in"
              placeholderTextColor={Colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.input}
            />
            {Boolean(forgotFeedback) && (
              <Text style={styles.errorText}>{forgotFeedback}</Text>
            )}
            <Button
              title="Send reset link"
              fullWidth
              loading={forgotBusy}
              onPress={handleSendReset}
              style={{ marginTop: 6 }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={inviteSetupOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setInviteSetupOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Set your password</Text>
              <Pressable onPress={() => setInviteSetupOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.ink} />
              </Pressable>
            </View>
            <Text style={styles.modalSub}>
              Welcome to PicklePro. Create your password to activate your account and open your assigned workspace.
            </Text>
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="New password (min 8 characters)"
              placeholderTextColor={Colors.muted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
            <TextInput
              value={confirmNewPassword}
              onChangeText={setConfirmNewPassword}
              placeholder="Confirm new password"
              placeholderTextColor={Colors.muted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
            {Boolean(inviteSetupError) && (
              <Text style={styles.errorText}>{inviteSetupError}</Text>
            )}
            <Button
              title="Save Password & Continue"
              fullWidth
              loading={inviteSetupBusy}
              onPress={handleCompleteInviteSetup}
              style={{ marginTop: 6 }}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: {
    flex: 1,
    backgroundColor: Colors.cream,
  },
  scroll: {
    paddingHorizontal: 22,
  },
  brandWrap: {
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 28,
  },
  titleBlock: {
    marginBottom: 22,
  },
  kicker: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1.3,
    color: Colors.primaryGreen,
  },
  title: {
    fontFamily: Fonts.serif,
    fontSize: 31,
    lineHeight: 35,
    color: Colors.darkGreen,
    marginTop: 6,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: Colors.muted,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.chiliRedSoft,
    borderWidth: 1,
    borderColor: '#F2C1BA',
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: Fonts.sansSemiBold,
    fontSize: 12,
    color: Colors.chiliRedDark,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  label: {
    fontFamily: Fonts.sansBold,
    fontSize: 12,
    color: Colors.ink,
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    paddingHorizontal: 13,
    fontFamily: Fonts.sans,
    fontSize: 13,
    color: Colors.ink,
  },
  passwordBox: {
    height: 48,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordInput: {
    flex: 1,
    fontFamily: Fonts.sans,
    fontSize: 13,
    color: Colors.ink,
  },
  eyeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
  },
  showBtn: {
    fontFamily: Fonts.sansBold,
    fontSize: 12,
    color: Colors.primaryGreen,
  },
  inputError: {
    borderColor: Colors.chiliRed,
  },
  errorText: {
    fontFamily: Fonts.sans,
    fontSize: 11,
    color: Colors.chiliRed,
    marginTop: 4,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    marginBottom: 20,
    paddingVertical: 4,
  },
  forgotText: {
    fontFamily: Fonts.sansBold,
    fontSize: 12,
    color: Colors.primaryGreen,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.line,
  },
  dividerLabel: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1,
    color: Colors.muted,
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20,
    paddingHorizontal: 8,
  },
  securityNoteText: {
    fontFamily: Fonts.sans,
    fontSize: 11,
    color: Colors.muted,
    textAlign: 'center',
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(23, 62, 41, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: Colors.cream,
    borderRadius: Radii.xl,
    padding: 20,
    gap: 10,
  },
  modalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontFamily: Fonts.serif,
    fontSize: 22,
    color: Colors.darkGreen,
  },
  modalSub: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.muted,
  },
});
