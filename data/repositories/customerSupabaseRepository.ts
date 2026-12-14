import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  CartItem,
  CategoryRecord,
  ComplaintRecord,
  CustomerOrder,
  CustomerProduct,
  DeliveryAddress,
  ManufacturerApplicationStatus,
  PlatformRole,
  ProductImageRecord,
  PublicRole,
  ReturnRequest,
  SupplierProfile,
  TasteProfile,
} from '@/types';

export interface CustomerAuthUser {
  id: string;
  email: string;
  fullName: string;
  mobile?: string;
  role?:
    | 'customer'
    | 'supplier'
    | 'manufacturer'
    | 'admin'
    | 'manufacturer_verification_admin'
    | 'verification_admin'
    | 'super_admin';
  authorizedRoles: PlatformRole[];
  isAdmin?: boolean;
  isVerificationAdmin?: boolean;
  isSuperAdmin?: boolean;
  manufacturerStatus?: ManufacturerApplicationStatus | null;
}

export interface CustomerSyncPayload {
  user: CustomerAuthUser | null;
  supplierProfile?: SupplierProfile | null;
  categories?: CategoryRecord[];
  products?: CustomerProduct[];
  tasteProfile?: TasteProfile;
  addresses?: DeliveryAddress[];
  wishlistIds?: string[];
  cart?: CartItem[];
  orders?: CustomerOrder[];
  returns?: ReturnRequest[];
  complaints?: ComplaintRecord[];
}

function mapSupplierProfileRow(r: any): SupplierProfile {
  return {
    id: r.id,
    organizationName: r.organization_name ?? '',
    supplierType: r.supplier_type ?? 'Farmer Producer Organization',
    contactPerson: r.contact_person ?? '',
    email: r.email ?? '',
    mobile: r.mobile ?? '',
    aadhaarNumber: r.aadhaar_number ?? '',
    aadhaarConsent: Boolean(r.aadhaar_consent),
    aadhaarVerified: Boolean(r.aadhaar_verified),
    aadhaarDocPath: r.aadhaar_doc_path ?? '',
    accountHolderName: r.account_holder_name ?? '',
    bankName: r.bank_name ?? '',
    accountNumber: r.account_number ?? '',
    ifscCode: r.ifsc_code ?? '',
    branchName: r.branch_name ?? '',
    status: r.status ?? 'Pending',
    updatedAt: r.updated_at ?? undefined,
  };
}

function normalizeDbRole(raw?: string | null): PlatformRole | null {
  if (!raw) return null;
  if (raw === 'admin' || raw === 'super_admin') return 'super_admin';
  if (raw === 'manufacturer_verification_admin' || raw === 'verification_admin') {
    return 'manufacturer_verification_admin';
  }
  if (raw === 'manufacturer') return 'manufacturer';
  if (raw === 'supplier') return 'supplier';
  if (raw === 'customer') return 'customer';
  return null;
}

async function resolveDatabaseAuthorization(userId: string): Promise<{
  profile: any;
  supplierProfile: SupplierProfile | null;
  authorizedRoles: PlatformRole[];
  isSuperAdmin: boolean;
  isVerificationAdmin: boolean;
  isAdmin: boolean;
  manufacturerStatus: ManufacturerApplicationStatus | null;
}> {
  if (!supabase) {
    return {
      profile: null,
      supplierProfile: null,
      authorizedRoles: ['customer'],
      isSuperAdmin: false,
      isVerificationAdmin: false,
      isAdmin: false,
      manufacturerStatus: null,
    };
  }

  const [profileRes, adminRes, userRolesRes, mfgRes, supplierRes] = await Promise.all([
    supabase.from('customer_profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('admin_users').select('user_id').eq('user_id', userId).maybeSingle(),
    supabase.from('platform_user_roles').select('role_id').eq('user_id', userId),
    supabase.from('manufacturer_profiles').select('status').eq('id', userId).maybeSingle(),
    supabase.from('supplier_profiles').select('*').eq('id', userId).maybeSingle(),
  ]);

  const profile = !profileRes.error ? profileRes.data : null;
  const supplierProfile =
    !supplierRes.error && supplierRes.data ? mapSupplierProfileRow(supplierRes.data) : null;
  const manufacturerStatus =
    !mfgRes.error && mfgRes.data
      ? ((mfgRes.data.status as ManufacturerApplicationStatus) ?? 'Draft')
      : null;

  const roleSet = new Set<PlatformRole>();

  if (!adminRes.error && adminRes.data?.user_id) {
    roleSet.add('super_admin');
  }

  let hasExplicitPlatformRoles = false;
  if (!userRolesRes.error && Array.isArray(userRolesRes.data) && userRolesRes.data.length > 0) {
    for (const row of userRolesRes.data as { role_id?: string }[]) {
      const normalized = normalizeDbRole(row.role_id);
      if (normalized) {
        roleSet.add(normalized);
        hasExplicitPlatformRoles = true;
      }
    }
  }

  // Only fall back to customer_profiles.role when platform_user_roles has no entries for this user
  if (!hasExplicitPlatformRoles) {
    const profileRole = normalizeDbRole(profile?.role);
    if (profileRole) {
      roleSet.add(profileRole);
    }
  }

  if (manufacturerStatus) {
    roleSet.add('manufacturer');
  }
  if (supplierProfile) {
    roleSet.add('supplier');
  }

  if (roleSet.size === 0) {
    roleSet.add('customer');
  }

  // Order workspaces by privilege / operational priority
  const priorityOrder: PlatformRole[] = [
    'super_admin',
    'manufacturer_verification_admin',
    'verification_admin',
    'manufacturer',
    'supplier',
    'customer',
  ];
  const authorizedRoles = priorityOrder.filter((r) => roleSet.has(r));

  const isSuperAdmin = roleSet.has('super_admin');
  const isVerificationAdmin =
    isSuperAdmin ||
    roleSet.has('manufacturer_verification_admin') ||
    roleSet.has('verification_admin');
  const isAdmin = isSuperAdmin || isVerificationAdmin;

  return {
    profile,
    supplierProfile,
    authorizedRoles,
    isSuperAdmin,
    isVerificationAdmin,
    isAdmin,
    manufacturerStatus,
  };
}

function mapCategoryRow(row: any): CategoryRecord {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    displayOrder: Number(row.display_order ?? 0),
  };
}

function mapProductImageRow(row: any): ProductImageRecord {
  return {
    id: row.id,
    productId: row.product_id,
    imageUrl: row.image_url,
    label: row.label ?? 'Product jar',
    sortOrder: Number(row.sort_order ?? 0),
    isPrimary: Boolean(row.is_primary),
  };
}

function mapProductRow(row: any, imagesByProduct?: Map<string, ProductImageRecord[]>): CustomerProduct {
  const gallery = imagesByProduct?.get(row.id);
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle,
    category: row.category,
    categoryId: row.category_id ?? undefined,
    spiceLevel: row.spice_level,
    tangyLevel: row.tangy_level,
    price: Number(row.price),
    weightLabel: row.weight_label,
    rating: Number(row.rating),
    reviewsCount: Number(row.reviews_count),
    maker: row.maker,
    origin: row.origin,
    fssai: row.fssai,
    image: row.image,
    description: row.description,
    ingredients: row.ingredients,
    storage: row.storage,
    allergens: row.allergens,
    traceability: row.traceability,
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    isAvailable: Boolean(row.is_available),
    galleryImages: gallery && gallery.length > 0 ? gallery : undefined,
  };
}

function mapAddressRow(row: any): DeliveryAddress {
  return {
    id: row.id,
    label: row.label,
    line1: row.line1,
    line2: row.line2 ?? '',
    isDefault: Boolean(row.is_default),
  };
}

function mapCartRow(row: any): CartItem {
  return {
    productId: row.product_id,
    name: row.name,
    maker: row.maker,
    sizeLabel: row.size_label,
    unitPrice: Number(row.unit_price),
    quantity: Number(row.quantity),
    image: row.image,
  };
}

function mapOrderRow(row: any, orderItemsMap?: Map<string, CartItem[]>): CustomerOrder {
  const normalizedItems = orderItemsMap?.get(row.id);
  return {
    id: row.id,
    date: row.date_label,
    status: row.status,
    expectedDate: row.expected_date,
    items:
      normalizedItems && normalizedItems.length > 0
        ? normalizedItems
        : Array.isArray(row.items)
        ? row.items
        : [],
    subtotal: Number(row.subtotal),
    discount: Number(row.discount ?? 0),
    tax: Number(row.tax ?? 0),
    total: Number(row.total),
    address: row.address,
    paymentMethod: row.payment_method,
    timeline: Array.isArray(row.timeline) ? row.timeline : [],
  };
}

function mapReturnRow(row: any): ReturnRequest {
  return {
    id: row.id,
    orderId: row.order_id,
    productName: row.product_name,
    reason: row.reason,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at_label,
    image: row.image ?? undefined,
  };
}

function mapComplaintRow(row: any): ComplaintRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    productName: row.product_name,
    category: row.category,
    batchRef: row.batch_ref ?? undefined,
    description: row.description,
    status: row.status,
    createdAt: row.created_at_label,
  };
}

async function getAuthenticatedUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

export const customerSupabaseRepository = {
  isConfigured(): boolean {
    return isSupabaseConfigured();
  },

  async signInCustomer(
    email: string,
    password: string
  ): Promise<{ user: CustomerAuthUser | null; supplierProfile?: SupplierProfile | null; error?: string }> {
    if (!supabase) {
      return { user: null, error: 'Supabase is not configured' };
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      return { user: null, error: error?.message ?? 'Invalid email or password' };
    }

    const meta = data.user.user_metadata ?? {};
    const authz = await resolveDatabaseAuthorization(data.user.id);
    const primaryRole = authz.authorizedRoles[0] ?? 'customer';

    return {
      user: {
        id: data.user.id,
        email: authz.profile?.email ?? data.user.email ?? email.trim(),
        fullName:
          authz.profile?.full_name ??
          authz.supplierProfile?.contactPerson ??
          meta.full_name ??
          (data.user.email?.split('@')[0] || 'User'),
        mobile: authz.profile?.mobile ?? authz.supplierProfile?.mobile ?? meta.mobile,
        role: authz.isSuperAdmin
          ? 'admin'
          : authz.isVerificationAdmin
          ? 'manufacturer_verification_admin'
          : (primaryRole as CustomerAuthUser['role']),
        authorizedRoles: authz.authorizedRoles,
        isAdmin: authz.isAdmin,
        isVerificationAdmin: authz.isVerificationAdmin,
        isSuperAdmin: authz.isSuperAdmin,
        manufacturerStatus: authz.manufacturerStatus,
      },
      supplierProfile: authz.supplierProfile,
    };
  },

  async resetPasswordForEmail(email: string): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) {
      return { ok: false, error: 'Supabase is not configured' };
    }
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      return { ok: false, error: 'Enter your registered email address first' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  },

  async signUpCustomer(params: {
    email: string;
    password: string;
    fullName: string;
    mobile: string;
    role?: PublicRole;
    fssaiNumber?: string;
    orgName?: string;
    productionScale?: string;
  }): Promise<{ user: CustomerAuthUser | null; error?: string; needsEmailConfirm?: boolean }> {
    if (!supabase) {
      return { user: null, error: 'Supabase is not configured' };
    }
    // Strictly restrict public signup to public roles only (never admin/verification_admin)
    const requestedRole: PublicRole =
      params.role === 'supplier' || params.role === 'manufacturer' ? params.role : 'customer';

    const { data, error } = await supabase.auth.signUp({
      email: params.email.trim(),
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          mobile: params.mobile.trim(),
          role: requestedRole,
          ...(params.fssaiNumber ? { fssai_number: params.fssaiNumber.trim() } : {}),
          ...(params.orgName ? { org_name: params.orgName.trim() } : {}),
          ...(params.productionScale ? { production_scale: params.productionScale } : {}),
        },
      },
    });
    if (error) {
      return { user: null, error: error.message };
    }
    if (!data.user) {
      return { user: null, error: 'Unable to create account' };
    }
    if (data.session) {
      await supabase.from('customer_profiles').upsert(
        {
          id: data.user.id,
          full_name: params.fullName.trim(),
          email: params.email.trim(),
          mobile: params.mobile.trim(),
          role: requestedRole,
        },
        { onConflict: 'id' }
      );
    }
    return {
      user: {
        id: data.user.id,
        email: data.user.email ?? params.email.trim(),
        fullName: params.fullName.trim(),
        mobile: params.mobile.trim(),
        role: requestedRole,
        authorizedRoles: [requestedRole],
        isAdmin: false,
        isVerificationAdmin: false,
        isSuperAdmin: false,
        manufacturerStatus: requestedRole === 'manufacturer' ? 'Draft' : null,
      },
      needsEmailConfirm: !data.session,
    };
  },

  async saveSupplierProfile(input: {
    organizationName: string;
    supplierType: string;
    contactPerson: string;
    email: string;
    mobile: string;
    aadhaarNumber: string;
    aadhaarConsent: boolean;
    aadhaarDocPath?: string;
    accountHolderName: string;
    bankName: string;
    accountNumber: string;
    ifscCode: string;
    branchName: string;
  }): Promise<{ profile: SupplierProfile | null; error?: string }> {
    if (!supabase) return { profile: null, error: 'Supabase is not configured' };
    const userId = await getAuthenticatedUserId();
    if (!userId) return { profile: null, error: 'Authenticated session required' };

    const { data, error } = await supabase
      .from('supplier_profiles')
      .upsert(
        {
          id: userId,
          organization_name: input.organizationName.trim(),
          supplier_type: input.supplierType.trim(),
          contact_person: input.contactPerson.trim(),
          email: input.email.trim(),
          mobile: input.mobile.trim(),
          aadhaar_number: input.aadhaarNumber.replace(/\s+/g, '').trim(),
          aadhaar_consent: Boolean(input.aadhaarConsent),
          aadhaar_doc_path: input.aadhaarDocPath?.trim() ?? '',
          account_holder_name: input.accountHolderName.trim(),
          bank_name: input.bankName.trim(),
          account_number: input.accountNumber.trim(),
          ifsc_code: input.ifscCode.trim().toUpperCase(),
          branch_name: input.branchName.trim(),
          status: 'Pending',
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (error || !data) {
      return { profile: null, error: error?.message ?? 'Unable to save supplier details' };
    }
    return { profile: mapSupplierProfileRow(data) };
  },

  async signOutCustomer(): Promise<void> {
    if (!supabase) return;
    await supabase.auth.signOut();
  },

  async fetchCategories(): Promise<CategoryRecord[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('display_order', { ascending: true });
      if (error || !data) return null;
      return data.map(mapCategoryRow);
    } catch {
      return null;
    }
  },

  async fetchPublicProducts(): Promise<CustomerProduct[] | null> {
    if (!supabase) return null;
    try {
      const [prodRes, imgRes] = await Promise.all([
        supabase
          .from('customer_products')
          .select('*')
          .order('reviews_count', { ascending: false }),
        supabase
          .from('product_images')
          .select('*')
          .order('sort_order', { ascending: true }),
      ]);
      if (prodRes.error || !prodRes.data || prodRes.data.length === 0) return null;

      const imagesByProduct = new Map<string, ProductImageRecord[]>();
      if (!imgRes.error && imgRes.data) {
        for (const row of imgRes.data) {
          const rec = mapProductImageRow(row);
          const list = imagesByProduct.get(rec.productId) ?? [];
          list.push(rec);
          imagesByProduct.set(rec.productId, list);
        }
      }

      return prodRes.data.map((row) => mapProductRow(row, imagesByProduct));
    } catch {
      return null;
    }
  },

  async hydrateCustomerState(): Promise<CustomerSyncPayload> {
    if (!supabase) return { user: null };
    try {
      const [products, categories] = await Promise.all([
        this.fetchPublicProducts(),
        this.fetchCategories(),
      ]);
      const { data: userRes } = await supabase.auth.getUser();
      const authUser = userRes.user;
      if (!authUser) {
        return {
          user: null,
          products: products ?? undefined,
          categories: categories ?? undefined,
        };
      }

      const [
        authz,
        addressesRes,
        wishlistRes,
        cartRes,
        ordersRes,
        returnsRes,
        complaintsRes,
      ] = await Promise.all([
        resolveDatabaseAuthorization(authUser.id),
        supabase
          .from('customer_addresses')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: true }),
        supabase.from('customer_wishlist').select('product_id').eq('user_id', authUser.id),
        supabase
          .from('customer_cart_items')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('customer_orders')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('customer_returns')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('customer_complaints')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false }),
      ]);

      // Fetch normalized order_items for customer orders when available
      const orderItemsMap = new Map<string, CartItem[]>();
      const orderIds = (!ordersRes.error && ordersRes.data ? ordersRes.data : []).map((o: any) => o.id);
      if (orderIds.length > 0) {
        const itemsRes = await supabase
          .from('order_items')
          .select('*')
          .in('order_id', orderIds);
        if (!itemsRes.error && itemsRes.data) {
          for (const row of itemsRes.data) {
            const list = orderItemsMap.get(row.order_id) ?? [];
            list.push({
              productId: row.product_id,
              name: row.product_name,
              maker: row.maker ?? '',
              sizeLabel: row.size_label,
              unitPrice: Number(row.unit_price),
              quantity: Number(row.quantity),
              image: row.image ?? '',
            });
            orderItemsMap.set(row.order_id, list);
          }
        }
      }

      const meta = authUser.user_metadata ?? {};
      const profile = authz.profile;
      const primaryRole = authz.authorizedRoles[0] ?? 'customer';

      return {
        user: {
          id: authUser.id,
          email: profile?.email ?? authUser.email ?? '',
          fullName:
            profile?.full_name ??
            authz.supplierProfile?.contactPerson ??
            meta.full_name ??
            'Customer',
          mobile: profile?.mobile ?? authz.supplierProfile?.mobile ?? meta.mobile,
          role: authz.isSuperAdmin
            ? 'admin'
            : authz.isVerificationAdmin
            ? 'manufacturer_verification_admin'
            : (primaryRole as CustomerAuthUser['role']),
          authorizedRoles: authz.authorizedRoles,
          isAdmin: authz.isAdmin,
          isVerificationAdmin: authz.isVerificationAdmin,
          isSuperAdmin: authz.isSuperAdmin,
          manufacturerStatus: authz.manufacturerStatus,
        },
        supplierProfile: authz.supplierProfile,
        categories: categories ?? undefined,
        products: products ?? undefined,
        tasteProfile: profile?.taste_profile as TasteProfile | undefined,
        addresses:
          !addressesRes.error && addressesRes.data
            ? addressesRes.data.map(mapAddressRow)
            : undefined,
        wishlistIds:
          !wishlistRes.error && wishlistRes.data
            ? wishlistRes.data.map((w: any) => w.product_id)
            : undefined,
        cart:
          !cartRes.error && cartRes.data
            ? cartRes.data.map(mapCartRow)
            : undefined,
        orders:
          !ordersRes.error && ordersRes.data
            ? ordersRes.data.map((row: any) => mapOrderRow(row, orderItemsMap))
            : undefined,
        returns:
          !returnsRes.error && returnsRes.data
            ? returnsRes.data.map(mapReturnRow)
            : undefined,
        complaints:
          !complaintsRes.error && complaintsRes.data
            ? complaintsRes.data.map(mapComplaintRow)
            : undefined,
      };
    } catch {
      return { user: null };
    }
  },

  async saveTasteProfile(profile: TasteProfile): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase
      .from('customer_profiles')
      .update({ taste_profile: profile, updated_at: new Date().toISOString() })
      .eq('id', userId);
  },

  async updateCustomerProfile(patch: {
    fullName?: string;
    mobile?: string;
    avatarUrl?: string;
  }): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.fullName !== undefined) updatePayload.full_name = patch.fullName.trim();
    if (patch.mobile !== undefined) updatePayload.mobile = patch.mobile.trim();
    if (patch.avatarUrl !== undefined) updatePayload.avatar_url = patch.avatarUrl;
    await supabase.from('customer_profiles').update(updatePayload).eq('id', userId);
  },

  async upsertCartItem(item: CartItem): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase.from('customer_cart_items').upsert(
      {
        user_id: userId,
        product_id: item.productId,
        name: item.name,
        maker: item.maker,
        size_label: item.sizeLabel,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        image: item.image,
      },
      { onConflict: 'user_id,product_id,size_label' }
    );
  },

  async removeCartItem(productId: string, sizeLabel: string): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase
      .from('customer_cart_items')
      .delete()
      .eq('user_id', userId)
      .eq('product_id', productId)
      .eq('size_label', sizeLabel);
  },

  async clearCart(): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase.from('customer_cart_items').delete().eq('user_id', userId);
  },

  async setWishlistItem(productId: string, saved: boolean): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    if (saved) {
      await supabase
        .from('customer_wishlist')
        .upsert({ user_id: userId, product_id: productId }, { onConflict: 'user_id,product_id' });
    } else {
      await supabase
        .from('customer_wishlist')
        .delete()
        .eq('user_id', userId)
        .eq('product_id', productId);
    }
  },

  async syncAddresses(addresses: DeliveryAddress[]): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase.from('customer_addresses').delete().eq('user_id', userId);
    if (addresses.length > 0) {
      await supabase.from('customer_addresses').insert(
        addresses.map((a) => ({
          id: a.id,
          user_id: userId,
          label: a.label,
          line1: a.line1,
          line2: a.line2,
          is_default: a.isDefault,
        }))
      );
    }
  },

  async createOrder(order: CustomerOrder): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    const { error } = await supabase.from('customer_orders').insert({
      id: order.id,
      user_id: userId,
      date_label: order.date,
      status: order.status,
      expected_date: order.expectedDate,
      items: order.items,
      subtotal: order.subtotal,
      discount: order.discount,
      tax: order.tax,
      total: order.total,
      address: order.address,
      payment_method: order.paymentMethod,
      timeline: order.timeline,
    });
    if (!error && order.items.length > 0) {
      await supabase.from('order_items').upsert(
        order.items.map((item) => ({
          order_id: order.id,
          product_id: item.productId,
          product_name: item.name,
          maker: item.maker,
          size_label: item.sizeLabel,
          unit_price: item.unitPrice,
          quantity: item.quantity,
          image: item.image,
        })),
        { onConflict: 'order_id,product_id,size_label' }
      );
    }
  },

  async updateOrder(order: CustomerOrder): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase
      .from('customer_orders')
      .update({
        status: order.status,
        expected_date: order.expectedDate,
        timeline: order.timeline,
      })
      .eq('id', order.id)
      .eq('user_id', userId);
  },

  async createReturnRequest(entry: ReturnRequest): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase.from('customer_returns').insert({
      id: entry.id,
      user_id: userId,
      order_id: entry.orderId,
      product_name: entry.productName,
      reason: entry.reason,
      notes: entry.notes,
      status: entry.status,
      image: entry.image ?? null,
      created_at_label: entry.createdAt,
    });
  },

  async createComplaint(entry: ComplaintRecord & { attachmentUrl?: string }): Promise<void> {
    const userId = await getAuthenticatedUserId();
    if (!supabase || !userId) return;
    await supabase.from('customer_complaints').insert({
      id: entry.id,
      user_id: userId,
      order_id: entry.orderId,
      product_name: entry.productName,
      category: entry.category,
      batch_ref: entry.batchRef ?? null,
      description: entry.description,
      status: entry.status,
      attachment_url: entry.attachmentUrl ?? null,
      created_at_label: entry.createdAt,
    });
  },

  // Admin-guarded operations (enforced server-side by RLS is_admin())
  async adminUpsertProduct(product: CustomerProduct): Promise<{ error?: string }> {
    if (!supabase) return { error: 'Supabase is not configured' };
    const { error } = await supabase.from('customer_products').upsert({
      id: product.id,
      name: product.name,
      subtitle: product.subtitle,
      category: product.category,
      category_id: product.categoryId ?? null,
      spice_level: product.spiceLevel,
      tangy_level: product.tangyLevel,
      price: product.price,
      weight_label: product.weightLabel,
      rating: product.rating,
      reviews_count: product.reviewsCount,
      maker: product.maker,
      origin: product.origin,
      fssai: product.fssai,
      image: product.image,
      description: product.description,
      ingredients: product.ingredients,
      storage: product.storage,
      allergens: product.allergens,
      traceability: product.traceability,
      sizes: product.sizes,
      is_available: product.isAvailable,
    });
    return error ? { error: error.message } : {};
  },

  async adminDeleteProduct(productId: string): Promise<{ error?: string }> {
    if (!supabase) return { error: 'Supabase is not configured' };
    const { error } = await supabase.from('customer_products').delete().eq('id', productId);
    return error ? { error: error.message } : {};
  },

  async adminUpdateOrderStatus(
    orderId: string,
    status: CustomerOrder['status'],
    expectedDate?: string
  ): Promise<{ error?: string }> {
    if (!supabase) return { error: 'Supabase is not configured' };
    const patch: Record<string, unknown> = { status };
    if (expectedDate) patch.expected_date = expectedDate;
    const { error } = await supabase.from('customer_orders').update(patch).eq('id', orderId);
    return error ? { error: error.message } : {};
  },

  async adminUpdateReturnStatus(
    returnId: string,
    status: ReturnRequest['status']
  ): Promise<{ error?: string }> {
    if (!supabase) return { error: 'Supabase is not configured' };
    const { error } = await supabase
      .from('customer_returns')
      .update({ status })
      .eq('id', returnId);
    return error ? { error: error.message } : {};
  },

  async adminUpdateComplaintStatus(
    complaintId: string,
    status: ComplaintRecord['status']
  ): Promise<{ error?: string }> {
    if (!supabase) return { error: 'Supabase is not configured' };
    const { error } = await supabase
      .from('customer_complaints')
      .update({ status })
      .eq('id', complaintId);
    return error ? { error: error.message } : {};
  },
};
