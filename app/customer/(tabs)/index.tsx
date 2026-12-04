import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { IMAGES } from '@/data/mock/pickleData';
import { TopBar } from '@/components/common/TopBar';
import { Button } from '@/components/common/Button';
import { SectionTitle } from '@/components/common/SectionTitle';
import { ProductTile } from '@/components/cards/ProductTile';
import { useAppStore } from '@/store/useAppStore';
import { TRANSLATIONS } from '@/constants/i18n';

const CATEGORIES = [
  { emoji: '🥭', label: 'Mango' },
  { emoji: '🌿', label: 'Gongura' },
  { emoji: '🍋', label: 'Lemon' },
  { emoji: '🌶️', label: 'Chilli' },
  { emoji: '🍈', label: 'Amla' },
  { emoji: '🍅', label: 'Tomato' },
];

export default function CustomerHomeScreen() {
  const router = useRouter();
  const language = useAppStore((s) => s.language);
  const products = useAppStore((s) => s.customerProducts);
  const selectedAddress = useAppStore((s) => s.selectedAddress);
  const setAddress = useAppStore((s) => s.setAddress);
  const showToast = useAppStore((s) => s.showToast);

  const [addrModal, setAddrModal] = useState(false);
  const [addrDraft, setAddrDraft] = useState(selectedAddress);

  const t = TRANSLATIONS[language];

  const openAddrModal = () => {
    setAddrDraft(selectedAddress);
    setAddrModal(true);
  };

  return (
    <View style={styles.root}>
      <TopBar showCart />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.greetingBlock}>
          <Text style={styles.greeting}>{t.greeting}, Ananya</Text>
          <Pressable onPress={openAddrModal} style={styles.locBtn}>
            <Ionicons name="location-outline" size={14} color={Colors.muted} />
            <Text style={styles.locText} numberOfLines={1}>
              Delivering to {selectedAddress.split(',')[1]?.trim() || selectedAddress}
            </Text>
            <Ionicons name="chevron-forward" size={13} color={Colors.muted} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push('/customer/(tabs)/explore')}
          style={styles.searchTrigger}
        >
          <Ionicons name="search-outline" size={18} color={Colors.muted} />
          <Text style={styles.searchPlaceholder}>
            Search pickles, flavours and makers
          </Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Image source={{ uri: IMAGES.pickle }} style={styles.heroBg} contentFit="cover" />
          <View style={styles.heroScrim} />
          <View style={styles.heroInner}>
            <Text style={styles.heroKicker}>AUTHENTIC REGIONAL RECIPES</Text>
            <Text style={styles.heroTitle}>
              Taste tradition,{'\n'}
              <Text style={styles.heroEm}>one jar at a time.</Text>
            </Text>
            <Text style={styles.heroSub}>
              Discover small-batch pickles from across India.
            </Text>
            <Button
              title={t.explorePickles}
              variant="turmeric"
              compact
              onPress={() => router.push('/customer/(tabs)/explore')}
              style={styles.heroBtn}
            />
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
        >
          {CATEGORIES.map((cat) => (
            <Pressable
              key={cat.label}
              onPress={() =>
                router.push({
                  pathname: '/customer/(tabs)/explore',
                  params: { category: cat.label },
                })
              }
              style={styles.catItem}
            >
              <View style={styles.catCircle}>
                <Text style={styles.catEmoji}>{cat.emoji}</Text>
              </View>
              <Text style={styles.catLabel}>{cat.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Pressable
          onPress={() => router.push('/customer/taste')}
          style={({ pressed }) => [styles.tastePromo, pressed && styles.pressed]}
        >
          <View style={styles.tasteBadge}>
            <Text style={styles.tasteStar}>✦</Text>
          </View>
          <View style={styles.tasteCopy}>
            <Text style={styles.tasteKicker}>PERSONALISED FOR YOU</Text>
            <Text style={styles.tasteTitle}>Find your perfect pickle</Text>
            <Text style={styles.tasteSub}>6 quick taste questions</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.darkGreen} />
        </Pressable>

        <SectionTitle
          title={t.comboOffers}
          actionLabel="View all"
          onActionPress={() => router.push('/customer/(tabs)/explore')}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.favRow}
        >
          {products.map((prod) => (
            <ProductTile key={prod.id} product={prod} width={172} />
          ))}
        </ScrollView>

        <SectionTitle title="From Andhra kitchens" />

        <Pressable
          onPress={() => router.push('/customer/product/prod-avakaya')}
          style={styles.storyCard}
        >
          <Image source={{ uri: IMAGES.mango }} style={styles.heroBg} contentFit="cover" />
          <View style={styles.storyScrim} />
          <View style={styles.storyInner}>
            <Text style={styles.storyKicker}>KNOW YOUR PICKLE</Text>
            <Text style={styles.storyTitle}>
              Why Avakaya begins with the mango
            </Text>
            <Text style={styles.storyLink}>Read the story →</Text>
          </View>
        </Pressable>
      </ScrollView>

      <Modal visible={addrModal} transparent animationType="slide" onRequestClose={() => setAddrModal(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setAddrModal(false)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <Text style={styles.modalTitle}>Delivery address</Text>
              <TextInput
                value={addrDraft}
                onChangeText={setAddrDraft}
                placeholder="Enter full street address and PIN code"
                placeholderTextColor={Colors.muted}
                multiline
                style={styles.modalInput}
              />
              <Button
                title="Save address"
                fullWidth
                onPress={() => {
                  const trimmed = addrDraft.trim();
                  if (trimmed.length < 6) {
                    showToast('Please enter a valid delivery address');
                    return;
                  }
                  setAddress(trimmed);
                  setAddrModal(false);
                }}
              />
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  scroll: { paddingHorizontal: 18, paddingBottom: 28 },
  greetingBlock: { marginTop: 12, marginBottom: 14, gap: 4 },
  greeting: { fontFamily: Fonts.serif, fontSize: 24, color: Colors.ink },
  locBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locText: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.muted, flexShrink: 1 },
  searchTrigger: {
    height: 46,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    backgroundColor: Colors.white,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  searchPlaceholder: { fontFamily: Fonts.sans, fontSize: 13, color: Colors.muted },
  heroCard: {
    height: 248,
    borderRadius: Radii.xxl,
    overflow: 'hidden',
    marginTop: 14,
    backgroundColor: Colors.darkGreen,
    position: 'relative',
  },
  heroBg: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  heroScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(16, 42, 28, 0.72)' },
  heroInner: { flex: 1, padding: 20, justifyContent: 'center' },
  heroKicker: {
    fontFamily: Fonts.sansBold,
    fontSize: 9,
    letterSpacing: 1.2,
    color: Colors.goldLight,
  },
  heroTitle: {
    fontFamily: Fonts.serif,
    fontSize: 30,
    lineHeight: 33,
    color: Colors.white,
    marginTop: 8,
    marginBottom: 6,
  },
  heroEm: { color: Colors.goldLight, fontFamily: Fonts.serifItalic },
  heroSub: { fontFamily: Fonts.sans, fontSize: 12, color: '#D7E0DA', marginBottom: 14 },
  heroBtn: { alignSelf: 'flex-start' },
  catRow: { gap: 14, paddingTop: 18, paddingBottom: 4 },
  catItem: { alignItems: 'center', gap: 6 },
  catCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F0EADC',
    borderWidth: 1,
    borderColor: '#E4DDCE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catEmoji: { fontSize: 24 },
  catLabel: { fontFamily: Fonts.sansMedium, fontSize: 11, color: Colors.ink },
  tastePromo: {
    marginTop: 18,
    borderRadius: Radii.lg,
    backgroundColor: '#F2E5C6',
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: { opacity: 0.88 },
  tasteBadge: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: Colors.chiliRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tasteStar: { color: '#FFE5A7', fontSize: 20 },
  tasteCopy: { flex: 1, gap: 2 },
  tasteKicker: { fontFamily: Fonts.sansBold, fontSize: 9, letterSpacing: 1, color: '#8B622B' },
  tasteTitle: { fontFamily: Fonts.serif, fontSize: 17, color: Colors.darkGreen },
  tasteSub: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  favRow: { gap: 12, paddingVertical: 4 },
  storyCard: {
    height: 158,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    backgroundColor: Colors.darkGreen,
    position: 'relative',
  },
  storyScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(23, 39, 29, 0.76)' },
  storyInner: { flex: 1, padding: 18, justifyContent: 'center', maxWidth: '80%' },
  storyKicker: { fontFamily: Fonts.sansBold, fontSize: 9, letterSpacing: 1, color: '#F0BF55' },
  storyTitle: { fontFamily: Fonts.serif, fontSize: 21, lineHeight: 24, color: Colors.white, marginVertical: 8 },
  storyLink: { fontFamily: Fonts.sansBold, fontSize: 11, color: Colors.goldLight },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(23,62,41,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 14,
  },
  modalTitle: { fontFamily: Fonts.serif, fontSize: 21, color: Colors.ink },
  modalInput: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.md,
    padding: 12,
    fontFamily: Fonts.sans,
    fontSize: 13,
    color: Colors.ink,
  },
});
