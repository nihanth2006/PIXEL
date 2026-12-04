import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { TopBar } from '@/components/common/TopBar';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { useAppStore } from '@/store/useAppStore';
import { formatINR } from '@/utils/format';

export default function CustomerCartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cart = useAppStore((s) => s.cart);
  const promoCode = useAppStore((s) => s.promoCode);
  const updateCartQty = useAppStore((s) => s.updateCartQty);
  const removeFromCart = useAppStore((s) => s.removeFromCart);
  const applyPromoCode = useAppStore((s) => s.applyPromoCode);
  const clearPromoCode = useAppStore((s) => s.clearPromoCode);

  const [promoInput, setPromoInput] = useState(promoCode);
  const [showPromoBox, setShowPromoBox] = useState(false);

  useEffect(() => {
    setPromoInput(promoCode);
  }, [promoCode]);

  const subtotal = cart.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const discount = promoCode ? Math.round(subtotal * 0.1) : 0;
  const tax = Math.round((subtotal - discount) * 0.085);
  const total = subtotal - discount + tax;

  return (
    <View style={styles.root}>
      <TopBar title="Your cart" showBack />
      {cart.length === 0 ? (
        <EmptyState
          icon="cart-outline"
          title="Your cart is empty"
          description="Add small-batch Andhra, Lemon, or Gongura pickles to get started."
          actionLabel="Explore pickles"
          onAction={() => router.replace('/customer/(tabs)/explore')}
        />
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {cart.map((item) => (
              <View key={`${item.productId}-${item.sizeLabel}`} style={styles.cartRow}>
                <Image source={{ uri: item.image }} style={styles.thumb} contentFit="cover" />
                <View style={styles.itemCopy}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.itemMeta}>{item.sizeLabel} · {item.maker}</Text>
                  <Text style={styles.itemPrice}>
                    {formatINR(item.unitPrice * item.quantity)}
                  </Text>
                </View>
                <View style={styles.qtyColumn}>
                  <Pressable
                    onPress={() => removeFromCart(item.productId, item.sizeLabel)}
                    hitSlop={8}
                  >
                    <Ionicons name="trash-outline" size={16} color={Colors.muted} />
                  </Pressable>
                  <View style={styles.stepper}>
                    <Pressable
                      onPress={() => updateCartQty(item.productId, item.sizeLabel, -1)}
                      style={styles.stepBtn}
                    >
                      <Text style={styles.stepSymbol}>−</Text>
                    </Pressable>
                    <Text style={styles.qtyText}>{item.quantity}</Text>
                    <Pressable
                      onPress={() => updateCartQty(item.productId, item.sizeLabel, 1)}
                      style={styles.stepBtn}
                    >
                      <Text style={styles.stepSymbol}>+</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ))}

            <Pressable
              onPress={() => setShowPromoBox(!showPromoBox)}
              style={styles.couponLine}
            >
              <View style={styles.couponBadge}>
                <Text style={styles.couponPct}>％</Text>
              </View>
              <Text style={styles.couponText}>
                {promoCode ? `Promo applied: ${promoCode}` : 'Apply a promo code (try AVAKAYA10)'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
            </Pressable>

            {showPromoBox && (
              <View style={styles.promoBox}>
                <TextInput
                  value={promoInput}
                  onChangeText={setPromoInput}
                  placeholder="Enter AVAKAYA10"
                  placeholderTextColor={Colors.muted}
                  autoCapitalize="characters"
                  style={styles.promoInput}
                />
                {promoCode ? (
                  <Button
                    title="Remove"
                    variant="secondary"
                    compact
                    onPress={() => {
                      clearPromoCode();
                      setPromoInput('');
                    }}
                  />
                ) : null}
                <Button
                  title="Apply"
                  compact
                  onPress={() => applyPromoCode(promoInput)}
                />
              </View>
            )}

            <View style={styles.summaryCard}>
              <Text style={styles.summaryHeading}>Price details</Text>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>Subtotal</Text>
                <Text style={styles.priceValue}>{formatINR(subtotal)}</Text>
              </View>
              {discount > 0 && (
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>Promo discount (10%)</Text>
                  <Text style={[styles.priceValue, styles.greenText]}>
                    −{formatINR(discount)}
                  </Text>
                </View>
              )}
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>Delivery</Text>
                <Text style={[styles.priceValue, styles.greenText]}>FREE</Text>
              </View>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>Applicable tax (GST)</Text>
                <Text style={styles.priceValue}>{formatINR(tax)}</Text>
              </View>
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total payable</Text>
                <Text style={styles.totalValue}>{formatINR(total)}</Text>
              </View>
            </View>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View>
              <Text style={styles.footerSmall}>Total</Text>
              <Text style={styles.footerTotal}>{formatINR(total)}</Text>
            </View>
            <View style={styles.checkoutBtn}>
              <Button
                title="Proceed to checkout"
                fullWidth
                onPress={() => router.push('/customer/checkout')}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  scroll: { paddingHorizontal: 18, paddingBottom: 110 },
  cartRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  thumb: { width: 76, height: 84, borderRadius: 10 },
  itemCopy: { flex: 1, justifyContent: 'center', gap: 4 },
  itemName: { fontFamily: Fonts.serif, fontSize: 16, color: Colors.ink },
  itemMeta: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  itemPrice: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.ink },
  qtyColumn: { alignItems: 'flex-end', justifyContent: 'space-between' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: 9,
    backgroundColor: Colors.white,
    height: 32,
  },
  stepBtn: { width: 28, height: '100%', alignItems: 'center', justifyContent: 'center' },
  stepSymbol: { fontFamily: Fonts.sansBold, fontSize: 15, color: Colors.ink },
  qtyText: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.ink, minWidth: 18, textAlign: 'center' },
  couponLine: {
    height: 56,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  couponBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F2E5C6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  couponPct: { fontFamily: Fonts.sansBold, fontSize: 14, color: '#845D18' },
  couponText: { flex: 1, fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.ink },
  promoBox: { flexDirection: 'row', gap: 8, paddingVertical: 10 },
  promoInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: 10,
    backgroundColor: Colors.white,
    paddingHorizontal: 12,
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
  summaryCard: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radii.lg,
    padding: 15,
    marginTop: 16,
    gap: 8,
  },
  summaryHeading: { fontFamily: Fonts.serif, fontSize: 18, color: Colors.ink, marginBottom: 4 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  priceLabel: { fontFamily: Fonts.sans, fontSize: 12, color: Colors.muted },
  priceValue: { fontFamily: Fonts.sansBold, fontSize: 12, color: Colors.ink },
  greenText: { color: Colors.primaryGreen },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    paddingTop: 10,
    marginTop: 4,
  },
  totalLabel: { fontFamily: Fonts.sansBold, fontSize: 13, color: Colors.ink },
  totalValue: { fontFamily: Fonts.serif, fontSize: 21, color: Colors.ink },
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  footerSmall: { fontFamily: Fonts.sans, fontSize: 11, color: Colors.muted },
  footerTotal: { fontFamily: Fonts.serif, fontSize: 20, color: Colors.ink },
  checkoutBtn: { flex: 1 },
});
