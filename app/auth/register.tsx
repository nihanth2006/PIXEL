import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { TopBar } from '@/components/common/TopBar';
import { Button } from '@/components/common/Button';
import { BrandMark } from '@/components/common/BrandMark';
import { ManufacturerOnboardingWizard } from '@/components/manufacturer/ManufacturerOnboardingWizard';
import { useAppStore } from '@/store/useAppStore';
import {
  customerRegisterSchema,
  supplierRegisterSchema,
} from '@/services';
import { customerSupabaseRepository } from '@/data/repositories/customerSupabaseRepository';
import { PickedLocalFile, pickLocalFile, uploadCustomerMedia } from '@/lib/supabaseStorage';
import { PublicRole } from '@/types';

const PUBLIC_REGISTRATION_OPTIONS: {
  role: PublicRole;
  title: string;
  subtitle: string;
  requirements: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconBg: string;
  iconColor: string;
}[] = [
  {
    role: 'customer',
    title: 'Customer Account',
    subtitle: 'Shop authentic pickles, save taste preferences, and track jar deliveries.',
    requirements: 'Requires name, email, mobile & password',
    icon: 'cart-outline',
    iconBg: '#FFF0D5',
    iconColor: '#916116',
  },
  {
    role: 'supplier',
    title: 'FPO / Supplier Account',
    subtitle: 'Supply mangoes, chillies, spices, and cold-pressed oils to verified makers.',
    requirements: 'Requires organization details, Aadhaar verification & bank account',
    icon: 'cube-outline',
    iconBg: Colors.paleGreen,
    iconColor: Colors.primaryGreen,
  },
  {
    role: 'manufacturer',
    title: 'Manufacturer Account',
    subtitle: 'Register your food production plant, recipes, and pickle catalog.',
    requirements: 'Requires GST, PAN, FSSAI license, factory address & verification documents',
    icon: 'flask-outline',
    iconBg: '#FDE9E5',
    iconColor: Colors.chiliRed,
  },
];

const SUPPLIER_TYPES = [
  'Farmer Producer Organization',
  'Agricultural Cooperative',
  'Individual Farmer',
] as const;

export default function UnifiedRegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const insets = useSafeAreaInsets();

  const signIn = useAppStore((s) => s.signIn);
  const setCustomerUser = useAppStore((s) => s.setCustomerUser);
  const setSupplierProfile = useAppStore((s) => s.setSupplierProfile);
  const hydrateCustomerFromSupabase = useAppStore((s) => s.hydrateCustomerFromSupabase);
  const showToast = useAppStore((s) => s.showToast);

  const initialPublicRole: PublicRole | null =
    params.role === 'customer' || params.role === 'supplier' || params.role === 'manufacturer'
      ? params.role
      : null;

  const [selectedRole, setSelectedRole] = useState<PublicRole | null>(initialPublicRole);
  const [supplierStep, setSupplierStep] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showCustPass, setShowCustPass] = useState(false);
  const [showSupPass, setShowSupPass] = useState(false);
  const [aadhaarFile, setAadhaarFile] = useState<PickedLocalFile | null>(null);

  const customerForm = useForm({
    resolver: zodResolver(customerRegisterSchema),
    defaultValues: {
      fullName: '',
      mobile: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const supplierForm = useForm({
    resolver: zodResolver(supplierRegisterSchema),
    defaultValues: {
      orgName: '',
      supplierType: 'Farmer Producer Organization',
      contactPerson: '',
      mobile: '',
      email: '',
      aadhaarNumber: '',
      aadhaarConsent: false,
      accountHolderName: '',
      bankName: '',
      accountNumber: '',
      confirmAccountNumber: '',
      ifscCode: '',
      branchName: '',
      password: '',
      confirmPassword: '',
    },
  });

  const handleChoosePublicRole = (role: PublicRole) => {
    setFormError(null);
    setSupplierStep(1);
    setSelectedRole(role);
  };

  const handleCustomerSubmit = async (values: {
    fullName: string;
    mobile: string;
    email: string;
    password: string;
    confirmPassword: string;
  }) => {
    setFormError(null);
    if (!customerSupabaseRepository.isConfigured()) {
      setFormError('Authentication service is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await customerSupabaseRepository.signUpCustomer({
        fullName: values.fullName,
        mobile: values.mobile,
        email: values.email,
        password: values.password,
        role: 'customer',
      });
      if (res.error || !res.user) {
        setFormError(res.error ?? 'Unable to create customer account');
        return;
      }

      setCustomerUser(res.user);
      if (res.needsEmailConfirm) {
        showToast('Verification email sent. Confirm your email, then sign in.');
        router.replace('/auth/login');
        return;
      }

      await hydrateCustomerFromSupabase();
      signIn('customer');
      showToast('Customer account created');
      router.replace('/customer/(tabs)');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupplierStep1Next = async () => {
    setFormError(null);
    const valid = await supplierForm.trigger([
      'orgName',
      'supplierType',
      'contactPerson',
      'mobile',
      'email',
      'password',
      'confirmPassword',
    ]);
    if (!valid) return;
    setSupplierStep(2);
  };

  const handlePickAadhaarFile = async () => {
    const picked = await pickLocalFile('.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*');
    if (!picked) return;
    setAadhaarFile(picked);
    showToast(`Attached ${picked.name}`);
  };

  const handleSupplierSubmit = supplierForm.handleSubmit(async (vals) => {
    setFormError(null);
    if (!customerSupabaseRepository.isConfigured()) {
      setFormError('Authentication service is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await customerSupabaseRepository.signUpCustomer({
        email: vals.email,
        password: vals.password,
        fullName: vals.contactPerson,
        mobile: vals.mobile,
        role: 'supplier',
        orgName: vals.orgName,
      });

      if (res.error || !res.user) {
        setFormError(res.error ?? 'Unable to create supplier account');
        return;
      }

      setCustomerUser(res.user);

      if (res.needsEmailConfirm) {
        showToast('Confirm your email, then sign in to complete your supplier verification.');
        router.replace('/auth/login');
        return;
      }

      let aadhaarDocPath = '';
      if (aadhaarFile) {
        const uploaded = await uploadCustomerMedia({
          folder: 'supplier-aadhaar',
          file: aadhaarFile.blob,
          fileName: aadhaarFile.name,
          mimeType: aadhaarFile.mimeType,
        });
        if (uploaded.data?.path) {
          aadhaarDocPath = uploaded.data.path;
        }
      }

      const supSave = await customerSupabaseRepository.saveSupplierProfile({
        organizationName: vals.orgName,
        supplierType: vals.supplierType,
        contactPerson: vals.contactPerson,
        email: vals.email,
        mobile: vals.mobile,
        aadhaarNumber: vals.aadhaarNumber,
        aadhaarConsent: vals.aadhaarConsent,
        aadhaarDocPath,
        accountHolderName: vals.accountHolderName,
        bankName: vals.bankName,
        accountNumber: vals.accountNumber,
        ifscCode: vals.ifscCode,
        branchName: vals.branchName,
      });

      if (supSave.error) {
        showToast(`Account created · ${supSave.error}`);
      } else if (supSave.profile) {
        setSupplierProfile(supSave.profile);
      }

      await hydrateCustomerFromSupabase();
      signIn('supplier');
      showToast('Supplier account created & verification submitted');
      router.replace('/supplier/(tabs)');
    } finally {
      setSubmitting(false);
    }
  });

  // 1. Public Role Chooser Screen (ONLY 3 Public Roles)
  if (!selectedRole) {
    return (
      <View style={styles.flex}>
        <TopBar title="Create New Account" showBack onBack={() => router.replace('/auth/login')} />
        <ScrollView
          style={styles.root}
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: 18, paddingBottom: Math.max(insets.bottom, 28) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.chooserBrand}>
            <BrandMark />
          </View>

          <Text style={styles.kicker}>PUBLIC REGISTRATION</Text>
          <Text style={styles.title}>How will you join PicklePro?</Text>
          <Text style={styles.subtitle}>
            Select one of the three public registration tracks below to set up your account.
          </Text>

          <View style={styles.roleCards}>
            {PUBLIC_REGISTRATION_OPTIONS.map((item) => (
              <Pressable
                key={item.role}
                onPress={() => handleChoosePublicRole(item.role)}
                style={({ pressed }) => [styles.roleCard, pressed && styles.pressed]}
              >
                <View style={[styles.roleIconBox, { backgroundColor: item.iconBg }]}>
                  <Ionicons name={item.icon} size={22} color={item.iconColor} />
                </View>
                <View style={styles.roleCopy}>
                  <Text style={styles.roleTitle}>{item.title}</Text>
                  <Text style={styles.roleSub}>{item.subtitle}</Text>
                  <Text style={styles.roleMeta}>{item.requirements}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Colors.muted} />
              </Pressable>
            ))}
          </View>

          <View style={styles.inviteNotice}>
            <Ionicons name="shield-checkmark-outline" size={18} color={Colors.primaryGreen} />
            <Text style={styles.inviteNoticeText}>
              Verification Administrator & Super Admin roles are invitation-only and assigned strictly by an authorized Super Admin.
            </Text>
          </View>

          <View style={styles.signInRow}>
            <Text style={styles.signInLabel}>Already have an account? </Text>
            <Pressable onPress={() => router.replace('/auth/login')}>
              <Text style={styles.signInLink}>Sign In</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  // 2. Manufacturer Registration (Preserved 4-Step Wizard)
  if (selectedRole === 'manufacturer') {
    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TopBar
          title="Manufacturer Registration"
          showBack
          onBack={() => setSelectedRole(null)}
        />
        <ManufacturerOnboardingWizard />
      </KeyboardAvoidingView>
    );
  }

  // 3. Customer or Supplier Registration Forms
  const isSupplier = selectedRole === 'supplier';
  const supErrors = supplierForm.formState.errors;
  const custErrors = customerForm.formState.errors;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <TopBar
        title={isSupplier ? 'FPO / Supplier Registration' : 'Customer Registration'}
        showBack
        onBack={() => {
          if (isSupplier && supplierStep === 2) {
            setSupplierStep(1);
          } else {
            setSelectedRole(null);
          }
        }}
      />

      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, 24) + 90 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.selectedTrackBar}>
          <Text style={styles.selectedTrackText}>
            TRACK: {isSupplier ? 'FPO / SUPPLIER' : 'CUSTOMER'}
          </Text>
          <Pressable onPress={() => setSelectedRole(null)}>
            <Text style={styles.changeTrackLink}>Change role</Text>
          </Pressable>
        </View>

        {Boolean(formError) && (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle" size={18} color={Colors.chiliRedDark} />
            <Text style={styles.errorBannerText}>{formError}</Text>
          </View>
        )}

        {!isSupplier ? (
          <>
            <Text style={styles.title}>Create your customer account</Text>
            <Text style={styles.subtitle}>
              Enter your personal details to browse makers, save preferences, and track orders.
            </Text>

            <View style={styles.field}>
              <Text style={styles.label}>Full name *</Text>
              <Controller
                control={customerForm.control}
                name="fullName"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="e.g. Ananya Reddy"
                    placeholderTextColor={Colors.muted}
                    style={[styles.input, custErrors.fullName && styles.inputErr]}
                  />
                )}
              />
              {custErrors.fullName && (
                <Text style={styles.err}>{custErrors.fullName.message}</Text>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Email address *</Text>
              <Controller
                control={customerForm.control}
                name="email"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="you@example.in"
                    placeholderTextColor={Colors.muted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={[styles.input, custErrors.email && styles.inputErr]}
                  />
                )}
              />
              {custErrors.email && <Text style={styles.err}>{custErrors.email.message}</Text>}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Mobile number *</Text>
              <Controller
                control={customerForm.control}
                name="mobile"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="+91 98765 43210"
                    placeholderTextColor={Colors.muted}
                    keyboardType="phone-pad"
                    style={[styles.input, custErrors.mobile && styles.inputErr]}
                  />
                )}
              />
              {custErrors.mobile && (
                <Text style={styles.err}>{custErrors.mobile.message}</Text>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password *</Text>
              <View style={[styles.passwordBox, custErrors.password && styles.inputErr]}>
                <Controller
                  control={customerForm.control}
                  name="password"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      placeholder="Minimum 6 characters"
                      placeholderTextColor={Colors.muted}
                      secureTextEntry={!showCustPass}
                      style={styles.passwordInput}
                    />
                  )}
                />
                <Pressable onPress={() => setShowCustPass(!showCustPass)} hitSlop={8}>
                  <Text style={styles.showBtn}>{showCustPass ? 'Hide' : 'Show'}</Text>
                </Pressable>
              </View>
              {custErrors.password && (
                <Text style={styles.err}>{custErrors.password.message}</Text>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Confirm password *</Text>
              <Controller
                control={customerForm.control}
                name="confirmPassword"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="Re-enter your password"
                    placeholderTextColor={Colors.muted}
                    secureTextEntry={!showCustPass}
                    style={[styles.input, custErrors.confirmPassword && styles.inputErr]}
                  />
                )}
              />
              {custErrors.confirmPassword && (
                <Text style={styles.err}>{custErrors.confirmPassword.message}</Text>
              )}
            </View>
          </>
        ) : supplierStep === 1 ? (
          <>
            <View style={styles.progressWrap}>
              <Text style={styles.progressLabel}>STEP 1 OF 2 · ORGANIZATION & ACCOUNT</Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressSeg, styles.progressOn]} />
                <View style={styles.progressSeg} />
              </View>
            </View>

            <Text style={styles.title}>FPO / Supplier organization details</Text>
            <Text style={styles.subtitle}>
              Enter your FPO or farmer collective details. Next step verifies Aadhaar and payout bank details.
            </Text>

            <View style={styles.field}>
              <Text style={styles.label}>Supplier type *</Text>
              <Controller
                control={supplierForm.control}
                name="supplierType"
                render={({ field: { onChange, value } }) => (
                  <View style={styles.pillRow}>
                    {SUPPLIER_TYPES.map((type) => (
                      <Pressable
                        key={type}
                        onPress={() => onChange(type)}
                        style={[styles.typeChip, value === type && styles.typeChipOn]}
                      >
                        <Text style={[styles.typeText, value === type && styles.typeTextOn]}>
                          {type}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Organization name *</Text>
              <Controller
                control={supplierForm.control}
                name="orgName"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="e.g. GreenHarvest FPO"
                    placeholderTextColor={Colors.muted}
                    style={[styles.input, supErrors.orgName && styles.inputErr]}
                  />
                )}
              />
              {supErrors.orgName && <Text style={styles.err}>{supErrors.orgName.message}</Text>}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Contact person *</Text>
              <Controller
                control={supplierForm.control}
                name="contactPerson"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="e.g. Suresh Naidu"
                    placeholderTextColor={Colors.muted}
                    style={[styles.input, supErrors.contactPerson && styles.inputErr]}
                  />
                )}
              />
              {supErrors.contactPerson && (
                <Text style={styles.err}>{supErrors.contactPerson.message}</Text>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Email address *</Text>
              <Controller
                control={supplierForm.control}
                name="email"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="contact@fpo.in"
                    placeholderTextColor={Colors.muted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={[styles.input, supErrors.email && styles.inputErr]}
                  />
                )}
              />
              {supErrors.email && <Text style={styles.err}>{supErrors.email.message}</Text>}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Mobile number *</Text>
              <Controller
                control={supplierForm.control}
                name="mobile"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="+91 98765 44321"
                    placeholderTextColor={Colors.muted}
                    keyboardType="phone-pad"
                    style={[styles.input, supErrors.mobile && styles.inputErr]}
                  />
                )}
              />
              {supErrors.mobile && <Text style={styles.err}>{supErrors.mobile.message}</Text>}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password *</Text>
              <View style={[styles.passwordBox, supErrors.password && styles.inputErr]}>
                <Controller
                  control={supplierForm.control}
                  name="password"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      placeholder="Minimum 8 characters"
                      placeholderTextColor={Colors.muted}
                      secureTextEntry={!showSupPass}
                      style={styles.passwordInput}
                    />
                  )}
                />
                <Pressable onPress={() => setShowSupPass(!showSupPass)} hitSlop={8}>
                  <Text style={styles.showBtn}>{showSupPass ? 'Hide' : 'Show'}</Text>
                </Pressable>
              </View>
              {supErrors.password && <Text style={styles.err}>{supErrors.password.message}</Text>}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Confirm password *</Text>
              <Controller
                control={supplierForm.control}
                name="confirmPassword"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    placeholder="Re-enter password"
                    placeholderTextColor={Colors.muted}
                    secureTextEntry={!showSupPass}
                    style={[styles.input, supErrors.confirmPassword && styles.inputErr]}
                  />
                )}
              />
              {supErrors.confirmPassword && (
                <Text style={styles.err}>{supErrors.confirmPassword.message}</Text>
              )}
            </View>
          </>
        ) : (
          <>
            <View style={styles.progressWrap}>
              <Text style={styles.progressLabel}>
                STEP 2 OF 2 · AADHAAR VERIFICATION & BANK ACCOUNT DETAILS
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressSeg, styles.progressOn]} />
                <View style={[styles.progressSeg, styles.progressOn]} />
              </View>
            </View>

            <Text style={styles.title}>Aadhaar & bank verification</Text>
            <Text style={styles.subtitle}>
              Provide signatory Aadhaar verification and payout bank account details for supplier settlements.
            </Text>

            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="id-card-outline" size={18} color={Colors.primaryGreen} />
                <Text style={styles.sectionHeading}>Aadhaar Verification</Text>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>12-digit Aadhaar number *</Text>
                <Controller
                  control={supplierForm.control}
                  name="aadhaarNumber"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={(txt) => onChange(txt.replace(/[^0-9]/g, '').slice(0, 12))}
                      placeholder="Enter 12-digit Aadhaar number"
                      placeholderTextColor={Colors.muted}
                      keyboardType="number-pad"
                      maxLength={12}
                      style={[styles.input, supErrors.aadhaarNumber && styles.inputErr]}
                    />
                  )}
                />
                {supErrors.aadhaarNumber && (
                  <Text style={styles.err}>{supErrors.aadhaarNumber.message}</Text>
                )}
              </View>

              <Pressable onPress={handlePickAadhaarFile} style={styles.uploadCard}>
                <Ionicons name="document-text-outline" size={20} color={Colors.primaryGreen} />
                <View style={styles.uploadCopy}>
                  <Text style={styles.uploadTitle}>
                    {aadhaarFile ? aadhaarFile.name : 'Upload Aadhaar card copy (Optional)'}
                  </Text>
                  <Text style={styles.uploadSub}>PDF, JPG or PNG · Masked or full copy</Text>
                </View>
                <Ionicons
                  name={aadhaarFile ? 'checkmark-circle' : 'cloud-upload-outline'}
                  size={20}
                  color={Colors.primaryGreen}
                />
              </Pressable>

              <Controller
                control={supplierForm.control}
                name="aadhaarConsent"
                render={({ field: { onChange, value } }) => (
                  <Pressable onPress={() => onChange(!value)} style={styles.checkRow}>
                    <View style={[styles.checkbox, value && styles.checkboxOn]}>
                      {value && <Ionicons name="checkmark" size={14} color={Colors.white} />}
                    </View>
                    <Text style={styles.checkLabel}>
                      I confirm this Aadhaar belongs to the authorized FPO / Supplier signatory for KYC verification.
                    </Text>
                  </Pressable>
                )}
              />
              {supErrors.aadhaarConsent && (
                <Text style={styles.err}>{supErrors.aadhaarConsent.message}</Text>
              )}
            </View>

            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="business-outline" size={18} color={Colors.primaryGreen} />
                <Text style={styles.sectionHeading}>Bank Account Details</Text>
              </View>
              <Text style={styles.safeBankNote}>
                Only standard settlement details are collected. Never enter UPI PINs, ATM PINs, or net-banking passwords.
              </Text>

              <View style={styles.field}>
                <Text style={styles.label}>Account holder name *</Text>
                <Controller
                  control={supplierForm.control}
                  name="accountHolderName"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      placeholder="Name as on bank passbook"
                      placeholderTextColor={Colors.muted}
                      style={[styles.input, supErrors.accountHolderName && styles.inputErr]}
                    />
                  )}
                />
                {supErrors.accountHolderName && (
                  <Text style={styles.err}>{supErrors.accountHolderName.message}</Text>
                )}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Bank name *</Text>
                <Controller
                  control={supplierForm.control}
                  name="bankName"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      placeholder="e.g. State Bank of India"
                      placeholderTextColor={Colors.muted}
                      style={[styles.input, supErrors.bankName && styles.inputErr]}
                    />
                  )}
                />
                {supErrors.bankName && <Text style={styles.err}>{supErrors.bankName.message}</Text>}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Account number *</Text>
                <Controller
                  control={supplierForm.control}
                  name="accountNumber"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={(txt) => onChange(txt.replace(/[^0-9]/g, '').slice(0, 18))}
                      placeholder="9 to 18 digit account number"
                      placeholderTextColor={Colors.muted}
                      keyboardType="number-pad"
                      style={[styles.input, supErrors.accountNumber && styles.inputErr]}
                    />
                  )}
                />
                {supErrors.accountNumber && (
                  <Text style={styles.err}>{supErrors.accountNumber.message}</Text>
                )}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Confirm account number *</Text>
                <Controller
                  control={supplierForm.control}
                  name="confirmAccountNumber"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={(txt) => onChange(txt.replace(/[^0-9]/g, '').slice(0, 18))}
                      placeholder="Re-enter account number"
                      placeholderTextColor={Colors.muted}
                      keyboardType="number-pad"
                      style={[styles.input, supErrors.confirmAccountNumber && styles.inputErr]}
                    />
                  )}
                />
                {supErrors.confirmAccountNumber && (
                  <Text style={styles.err}>{supErrors.confirmAccountNumber.message}</Text>
                )}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>IFSC code *</Text>
                <Controller
                  control={supplierForm.control}
                  name="ifscCode"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={(txt) => onChange(txt.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 11))}
                      placeholder="e.g. SBIN0001234"
                      placeholderTextColor={Colors.muted}
                      autoCapitalize="characters"
                      maxLength={11}
                      style={[styles.input, supErrors.ifscCode && styles.inputErr]}
                    />
                  )}
                />
                {supErrors.ifscCode && <Text style={styles.err}>{supErrors.ifscCode.message}</Text>}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Branch name *</Text>
                <Controller
                  control={supplierForm.control}
                  name="branchName"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      value={value}
                      onChangeText={onChange}
                      placeholder="e.g. Chittoor Main Branch"
                      placeholderTextColor={Colors.muted}
                      style={[styles.input, supErrors.branchName && styles.inputErr]}
                    />
                  )}
                />
                {supErrors.branchName && (
                  <Text style={styles.err}>{supErrors.branchName.message}</Text>
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        {!isSupplier ? (
          <Button
            title="Create Customer Account"
            fullWidth
            loading={submitting}
            onPress={customerForm.handleSubmit(handleCustomerSubmit)}
          />
        ) : supplierStep === 1 ? (
          <Button
            title="Continue to Aadhaar & Bank Details"
            fullWidth
            onPress={handleSupplierStep1Next}
          />
        ) : (
          <View style={styles.footerRow}>
            <View style={styles.halfLeft}>
              <Button
                title="Back"
                variant="secondary"
                onPress={() => setSupplierStep(1)}
              />
            </View>
            <View style={styles.halfRight}>
              <Button
                title="Create Supplier Account"
                loading={submitting}
                onPress={handleSupplierSubmit}
              />
            </View>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: Colors.cream },
  scroll: { paddingHorizontal: 20 },
  chooserBrand: { alignItems: 'center', marginBottom: 20 },
  kicker: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: Colors.primaryGreen,
  },
  title: {
    fontFamily: Fonts.serif,
    fontSize: 27,
    lineHeight: 31,
    color: Colors.darkGreen,
    marginTop: 8,
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.muted,
    marginBottom: 16,
  },
  roleCards: { gap: 10 },
  roleCard: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: { opacity: 0.88 },
  roleIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleCopy: { flex: 1, gap: 3 },
  roleTitle: { fontFamily: Fonts.sansBold, fontSize: 14, color: Colors.ink },
  roleSub: { fontFamily: Fonts.sans, fontSize: 11, lineHeight: 16, color: Colors.muted },
  roleMeta: { fontFamily: Fonts.sansSemiBold, fontSize: 10, color: Colors.primaryGreen, marginTop: 2 },
  inviteNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.paleGreen,
    borderWidth: 1,
    borderColor: Colors.softGreenBorder,
    borderRadius: Radii.md,
    padding: 12,
    marginTop: 18,
  },
  inviteNoticeText: {
    flex: 1,
    fontFamily: Fonts.sans,
    fontSize: 11,
    lineHeight: 16,
    color: Colors.darkGreen,
  },
  signInRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
  },
  signInLabel: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.muted },
  signInLink: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.primaryGreen },
  selectedTrackBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.paleGreen,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 14,
    marginBottom: 8,
  },
  selectedTrackText: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 0.8,
    color: Colors.primaryGreen,
  },
  changeTrackLink: {
    fontFamily: Fonts.sansBold,
    fontSize: 11,
    color: Colors.primaryGreen,
  },
  progressWrap: { paddingTop: 8, paddingBottom: 4 },
  progressLabel: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: Colors.muted,
    marginBottom: 8,
  },
  progressTrack: { flexDirection: 'row', gap: 6 },
  progressSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: Colors.line },
  progressOn: { backgroundColor: Colors.primaryGreen },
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
    marginTop: 8,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: Fonts.sansSemiBold,
    fontSize: 12,
    color: Colors.chiliRedDark,
  },
  field: { marginBottom: 12 },
  label: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.ink, marginBottom: 6 },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    paddingHorizontal: 13,
    fontFamily: Fonts.sans,
    fontSize: 13,
    color: Colors.ink,
  },
  inputErr: { borderColor: Colors.chiliRed },
  passwordBox: {
    height: 46,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordInput: { flex: 1, fontFamily: Fonts.sans, fontSize: 13, color: Colors.ink },
  showBtn: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.primaryGreen, paddingLeft: 10 },
  err: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.chiliRed, marginTop: 4 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.white,
  },
  typeChipOn: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
  typeText: { fontFamily: Fonts.sansMedium, fontSize: 11, color: Colors.muted },
  typeTextOn: { color: Colors.white, fontFamily: Fonts.sansBold },
  sectionCard: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 14,
    marginBottom: 14,
    gap: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  sectionHeading: {
    fontFamily: Fonts.sansBold,
    fontSize: 14,
    color: Colors.darkGreen,
  },
  safeBankNote: {
    fontFamily: Fonts.sans,
    fontSize: 11,
    lineHeight: 16,
    color: Colors.muted,
    marginBottom: 8,
  },
  uploadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: Radii.md,
    backgroundColor: Colors.creamWarm,
    borderWidth: 1,
    borderColor: Colors.line,
    marginBottom: 10,
  },
  uploadCopy: { flex: 1, gap: 2 },
  uploadTitle: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.ink },
  uploadSub: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: Colors.primaryGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxOn: {
    backgroundColor: Colors.primaryGreen,
  },
  checkLabel: {
    flex: 1,
    fontFamily: Fonts.sans,
    fontSize: 11,
    lineHeight: 16,
    color: Colors.ink,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  footerRow: { flexDirection: 'row', gap: 10 },
  halfLeft: { flex: 1 },
  halfRight: { flex: 1.5 },
});
