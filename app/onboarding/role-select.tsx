import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts } from '@/constants/theme';
import { IMAGES } from '@/data/mock/pickleData';
import { BrandMark } from '@/components/common/BrandMark';
import { Button } from '@/components/common/Button';
import { useAppStore } from '@/store/useAppStore';
import { TRANSLATIONS } from '@/constants/i18n';

export default function UnifiedAuthEntryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const language = useAppStore((s) => s.language);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) }}
    >
      <View style={styles.visualHero}>
        <Image source={{ uri: IMAGES.pickle }} style={styles.heroImg} contentFit="cover" />
        <View style={styles.heroOverlay} />
        <View style={[styles.heroContent, { paddingTop: Math.max(insets.top, 16) + 10 }]}>
          <BrandMark light />
          <View style={styles.heroBottom}>
            <Text style={styles.kicker}>ONE CONNECTED ECOSYSTEM</Text>
            <Text style={styles.heroTitle}>
              From farm to jar,{'\n'}connected.
            </Text>
            <Text style={styles.heroSub}>{TRANSLATIONS[language].tagline}</Text>
          </View>
        </View>
      </View>

      <View style={styles.body}>
        <Text style={styles.sectionKicker}>UNIFIED ACCESS</Text>
        <Text style={styles.sectionTitle}>Sign in or create your account</Text>
        <Text style={styles.sectionSub}>
          Use one sign-in page for Customers, FPO Suppliers, Manufacturers, and authorized Administrators. Your workspace opens automatically based on your verified role.
        </Text>

        <View style={styles.actions}>
          <Button
            title="Sign In"
            fullWidth
            onPress={() => router.replace('/auth/login')}
          />
          <Button
            title="Create New Account"
            variant="secondary"
            fullWidth
            onPress={() => router.push('/auth/register')}
          />
          <Button
            title="Change app language"
            variant="ghost"
            fullWidth
            onPress={() => router.push('/onboarding/language')}
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.cream,
  },
  visualHero: {
    height: 320,
    backgroundColor: Colors.darkGreen,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
    position: 'relative',
  },
  heroImg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  heroOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(17, 45, 31, 0.68)',
  },
  heroContent: {
    flex: 1,
    paddingHorizontal: 22,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  heroBottom: {
    gap: 6,
  },
  kicker: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1.4,
    color: Colors.goldLight,
  },
  heroTitle: {
    fontFamily: Fonts.serif,
    fontSize: 34,
    lineHeight: 36,
    color: Colors.white,
  },
  heroSub: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    color: '#D2DDD5',
  },
  body: {
    paddingHorizontal: 22,
    paddingTop: 26,
  },
  sectionKicker: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 1,
    color: Colors.primaryGreen,
  },
  sectionTitle: {
    fontFamily: Fonts.serif,
    fontSize: 26,
    color: Colors.ink,
    marginTop: 6,
  },
  sectionSub: {
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.muted,
    marginTop: 6,
    marginBottom: 20,
  },
  actions: {
    gap: 10,
  },
});
