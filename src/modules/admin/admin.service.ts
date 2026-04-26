import { supabase } from '../../config/supabase';
import { logger } from '../../config/logger';
import { parsePagination, buildPaginationMeta, getOffset } from '../../utils/pagination';

export class AdminService {
  // ─── Users ─────────────────────────────────────────────────────────────────

  async listUsers(params: {
    role?: string;
    is_active?: string | boolean;
    search?: string;
    sort?: string;
    order?: string;
    page?: string | number;
    limit?: string | number;
  }) {
    const { role, search, sort = 'created_at', order = 'desc' } = params;
    const isActive =
      params.is_active === 'true' ? true
      : params.is_active === 'false' ? false
      : typeof params.is_active === 'boolean' ? params.is_active
      : undefined;

    const { page, limit } = parsePagination(params.page, params.limit);
    const offset = getOffset(page, limit);

    let query = supabase
      .from('users')
      .select(
        'id, auth_id, email, phone, full_name, role, avatar_url, is_active, preferences, created_at, updated_at',
        { count: 'exact' }
      )
      .order(sort, { ascending: order === 'asc' });

    if (role) query = query.eq('role', role);
    if (isActive !== undefined) query = query.eq('is_active', isActive);
    if (search) {
      query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
    }

    const { data, count, error } = await query.range(offset, offset + limit - 1);

    if (error) {
      logger.error({ error }, 'Admin listUsers error');
      throw Object.assign(new Error('Failed to fetch users'), { statusCode: 500 });
    }

    return { data: data || [], meta: buildPaginationMeta(count ?? 0, page, limit) };
  }

  async updateUser(
    adminAuthId: string,
    userId: string,
    updates: { role?: string; is_active?: boolean }
  ) {
    // Resolve the admin's own profile ID to guard against self-demotion
    const { data: adminUser } = await supabase
      .from('users')
      .select('id')
      .eq('auth_id', adminAuthId)
      .single();

    // Prevent an admin from changing their own role
    if (adminUser?.id === userId && updates.role && updates.role !== 'admin') {
      throw Object.assign(
        new Error('Admins cannot change their own role'),
        { statusCode: 400 }
      );
    }

    // Verify the target user actually exists before attempting update
    const { data: target, error: findErr } = await supabase
      .from('users')
      .select('id')
      .eq('id', userId)
      .maybeSingle();

    if (findErr || !target) {
      throw Object.assign(new Error('User not found'), { statusCode: 404 });
    }

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', userId)
      .select('id, email, full_name, role, is_active, created_at, updated_at')
      .single();

    if (error) {
      logger.error({ error }, 'Admin updateUser failed');
      throw Object.assign(new Error('Failed to update user'), { statusCode: 500 });
    }

    return data;
  }

  // ─── Pharmacies ────────────────────────────────────────────────────────────

  async listPharmacies(params: {
    status?: string;
    city?: string;
    search?: string;
    page?: string | number;
    limit?: string | number;
  }) {
    const { status, city, search } = params;
    const { page, limit } = parsePagination(params.page, params.limit);
    const offset = getOffset(page, limit);

    let query = supabase
      .from('pharmacies')
      .select(
        `id, name, slug, address, city, state, country, latitude, longitude,
         phone, email, website, operating_hours, logo_url, status,
         rejection_reason, approved_at, is_active, created_at, updated_at,
         owner:users(id, full_name, email, phone)`,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false });

    if (status) query = query.eq('status', status);
    if (city) query = query.ilike('city', `%${city}%`);
    if (search) {
      query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
    }

    const { data, count, error } = await query.range(offset, offset + limit - 1);

    if (error) {
      logger.error({ error }, 'Admin listPharmacies error');
      throw Object.assign(new Error('Failed to fetch pharmacies'), { statusCode: 500 });
    }

    return { data: data || [], meta: buildPaginationMeta(count ?? 0, page, limit) };
  }

  async approvePharmacy(adminAuthId: string, pharmacyId: string) {
    // Resolve admin user ID to record who approved
    const { data: adminUser } = await supabase
      .from('users')
      .select('id')
      .eq('auth_id', adminAuthId)
      .single();

    const { data: pharmacy, error: findErr } = await supabase
      .from('pharmacies')
      .select('id, status, owner_id, name')
      .eq('id', pharmacyId)
      .single();

    if (findErr || !pharmacy) {
      throw Object.assign(new Error('Pharmacy not found'), { statusCode: 404 });
    }

    if (pharmacy.status !== 'pending') {
      throw Object.assign(
        new Error(
          `Cannot approve pharmacy with status '${pharmacy.status}' — must be 'pending'`
        ),
        { statusCode: 422 }
      );
    }

    const approvedAt = new Date().toISOString();

    const { data, error } = await supabase
      .from('pharmacies')
      .update({
        status: 'approved',
        approved_by: adminUser?.id ?? null,
        approved_at: approvedAt,
      })
      .eq('id', pharmacyId)
      .select('id, status, approved_at, approved_by')
      .single();

    if (error) {
      logger.error({ error }, 'Pharmacy approval failed');
      throw Object.assign(new Error('Failed to approve pharmacy'), { statusCode: 500 });
    }

    await this.notifyOwner(pharmacy.owner_id, 'pharmacy_approved', {
      title: 'Pharmacy Approved!',
      body: `Your pharmacy "${pharmacy.name}" has been approved and is now live on Smart Pharmacy.`,
      data: { pharmacy_id: pharmacyId },
    });

    return data;
  }

  async rejectPharmacy(pharmacyId: string, reason: string) {
    const { data: pharmacy, error: findErr } = await supabase
      .from('pharmacies')
      .select('id, status, owner_id, name')
      .eq('id', pharmacyId)
      .single();

    if (findErr || !pharmacy) {
      throw Object.assign(new Error('Pharmacy not found'), { statusCode: 404 });
    }

    // Per spec: only 'pending' pharmacies can be rejected.
    // Approved pharmacies must be suspended via the /suspend endpoint instead.
    if (pharmacy.status !== 'pending') {
      throw Object.assign(
        new Error(
          `Cannot reject pharmacy with status '${pharmacy.status}' — only 'pending' pharmacies can be rejected`
        ),
        { statusCode: 422 }
      );
    }

    const { data, error } = await supabase
      .from('pharmacies')
      .update({ status: 'rejected', rejection_reason: reason })
      .eq('id', pharmacyId)
      .select('id, status, rejection_reason')
      .single();

    if (error) {
      logger.error({ error }, 'Pharmacy rejection failed');
      throw Object.assign(new Error('Failed to reject pharmacy'), { statusCode: 500 });
    }

    await this.notifyOwner(pharmacy.owner_id, 'pharmacy_rejected', {
      title: 'Pharmacy Registration Rejected',
      body: `Your pharmacy "${pharmacy.name}" was not approved. Reason: ${reason}`,
      data: { pharmacy_id: pharmacyId, reason },
    });

    return data;
  }

  async suspendPharmacy(pharmacyId: string, reason: string) {
    const { data: pharmacy, error: findErr } = await supabase
      .from('pharmacies')
      .select('id, status, owner_id, name')
      .eq('id', pharmacyId)
      .single();

    if (findErr || !pharmacy) {
      throw Object.assign(new Error('Pharmacy not found'), { statusCode: 404 });
    }

    if (pharmacy.status === 'suspended') {
      throw Object.assign(new Error('Pharmacy is already suspended'), { statusCode: 422 });
    }

    const { data, error } = await supabase
      .from('pharmacies')
      .update({ status: 'suspended', rejection_reason: reason })
      .eq('id', pharmacyId)
      .select('id, status')
      .single();

    if (error) {
      logger.error({ error }, 'Pharmacy suspension failed');
      throw Object.assign(new Error('Failed to suspend pharmacy'), { statusCode: 500 });
    }

    await this.notifyOwner(pharmacy.owner_id, 'system', {
      title: 'Pharmacy Suspended',
      body: `Your pharmacy "${pharmacy.name}" has been suspended. Reason: ${reason}. Contact support to appeal.`,
      data: { pharmacy_id: pharmacyId, reason },
    });

    return data;
  }

  // ─── Medicines ─────────────────────────────────────────────────────────────

  async listMedicines(params: {
    is_active?: boolean | string;
    page?: string | number;
    limit?: string | number;
  }) {
    const isActive =
      params.is_active === 'false' || params.is_active === false ? false : true;

    const { page, limit } = parsePagination(params.page, params.limit);
    const offset = getOffset(page, limit);

    const { data, count, error } = await supabase
      .from('medicines')
      .select(
        `id, name, generic_name, brand_names, dosage_form, strength,
         requires_rx, nafdac_number, image_url, is_active, created_at, updated_at,
         category:medicine_categories(id, name, slug)`,
        { count: 'exact' }
      )
      .eq('is_active', isActive)
      .order('name', { ascending: true })
      .range(offset, offset + limit - 1);

    if (error) {
      logger.error({ error }, 'Admin listMedicines error');
      throw Object.assign(new Error('Failed to fetch medicines'), { statusCode: 500 });
    }

    return { data: data || [], meta: buildPaginationMeta(count ?? 0, page, limit) };
  }

  async createMedicine(input: {
    name: string;
    generic_name?: string;
    brand_names?: string[];
    category_id: string;
    description?: string;
    usage_info?: string;
    side_effects?: string;
    manufacturer?: string;
    dosage_form?: string;
    strength?: string;
    requires_rx?: boolean;
    nafdac_number?: string;
  }) {
    // Guard against duplicate names (case-insensitive check)
    const { data: existing } = await supabase
      .from('medicines')
      .select('id')
      .ilike('name', input.name)
      .maybeSingle();

    if (existing) {
      throw Object.assign(
        new Error(`A medicine named "${input.name}" already exists`),
        { statusCode: 409 }
      );
    }

    // Verify the category exists
    const { data: category } = await supabase
      .from('medicine_categories')
      .select('id')
      .eq('id', input.category_id)
      .maybeSingle();

    if (!category) {
      throw Object.assign(new Error('Medicine category not found'), { statusCode: 400 });
    }

    const { data, error } = await supabase
      .from('medicines')
      .insert({
        ...input,
        brand_names: input.brand_names ?? [],
        is_active: true,
      })
      .select('*, category:medicine_categories(id, name, slug)')
      .single();

    if (error) {
      logger.error({ error }, 'Failed to create medicine');
      throw Object.assign(new Error('Failed to create medicine'), { statusCode: 500 });
    }

    return data;
  }

  async updateMedicine(medicineId: string, updates: Record<string, unknown>) {
    // Verify the medicine exists first
    const { data: existing } = await supabase
      .from('medicines')
      .select('id')
      .eq('id', medicineId)
      .maybeSingle();

    if (!existing) {
      throw Object.assign(new Error('Medicine not found'), { statusCode: 404 });
    }

    const { data, error } = await supabase
      .from('medicines')
      .update(updates)
      .eq('id', medicineId)
      .select('*, category:medicine_categories(id, name, slug)')
      .single();

    if (error) {
      logger.error({ error }, 'Failed to update medicine');
      throw Object.assign(new Error('Failed to update medicine'), { statusCode: 500 });
    }

    return data;
  }

  // ─── Stats & Activity ──────────────────────────────────────────────────────

  async getStats(period: '7d' | '30d' | '90d' = '30d') {
    const days = period === '7d' ? 7 : period === '30d' ? 30 : 90;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    // Run all count queries in parallel for performance
    const [
      { count: totalUsers },
      { count: newUsers },
      { data: usersByRoleData },
      { count: totalPharmacies },
      { count: pendingPharmacies },
      { count: approvedPharmacies },
      { count: suspendedPharmacies },
      { count: totalMedicines },
      { count: totalCategories },
      { count: totalInventory },
      { count: inStockInventory },
      { count: totalSearches },
      { count: totalNotifications },
    ] = await Promise.all([
      supabase.from('users').select('id', { count: 'exact', head: true }),
      supabase.from('users').select('id', { count: 'exact', head: true }).gte('created_at', since),
      supabase.from('users').select('role'),
      supabase.from('pharmacies').select('id', { count: 'exact', head: true }),
      supabase.from('pharmacies').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('pharmacies').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
      supabase.from('pharmacies').select('id', { count: 'exact', head: true }).eq('status', 'suspended'),
      supabase.from('medicines').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('medicine_categories').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('inventory').select('id', { count: 'exact', head: true }),
      supabase.from('inventory').select('id', { count: 'exact', head: true }).eq('in_stock', true),
      supabase.from('search_history').select('id', { count: 'exact', head: true }).gte('searched_at', since),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).gte('created_at', since),
    ]);

    // Aggregate user counts by role
    const byRole: Record<string, number> = {};
    (usersByRoleData || []).forEach((u: { role: string }) => {
      byRole[u.role] = (byRole[u.role] ?? 0) + 1;
    });

    return {
      users: {
        total: totalUsers ?? 0,
        new_this_period: newUsers ?? 0,
        by_role: byRole,
      },
      pharmacies: {
        total: totalPharmacies ?? 0,
        pending: pendingPharmacies ?? 0,
        approved: approvedPharmacies ?? 0,
        suspended: suspendedPharmacies ?? 0,
      },
      medicines: {
        total: totalMedicines ?? 0,
        categories: totalCategories ?? 0,
      },
      inventory: {
        total_items: totalInventory ?? 0,
        in_stock_count: inStockInventory ?? 0,
      },
      searches: { total_this_period: totalSearches ?? 0 },
      notifications: { sent_this_period: totalNotifications ?? 0 },
    };
  }

  async getActivity(params: { type?: string; page?: number | string; limit?: number | string }) {
    const { type } = params;
    const { page, limit } = parsePagination(params.page, params.limit, 100);

    // Collect all activities first, then paginate the merged result
    const activities: {
      type: string;
      actor: string;
      target: string;
      timestamp: string;
      metadata: Record<string, unknown>;
    }[] = [];

    // Fetch a reasonable window to have enough data after merging
    const fetchLimit = Math.min(limit * 4, 200);

    if (!type || type === 'user_registered') {
      const { data: users } = await supabase
        .from('users')
        .select('id, full_name, email, role, created_at')
        .order('created_at', { ascending: false })
        .limit(fetchLimit);

      (users || []).forEach((u) => {
        activities.push({
          type: 'user_registered',
          actor: u.full_name,
          target: u.email,
          timestamp: u.created_at,
          metadata: { user_id: u.id, role: u.role },
        });
      });
    }

    if (!type || type === 'pharmacy_registered') {
      const { data: pharmacies } = await supabase
        .from('pharmacies')
        .select('id, name, city, status, created_at, owner:users(full_name)')
        .order('created_at', { ascending: false })
        .limit(fetchLimit);

      (pharmacies || []).forEach(
        (p: Record<string, unknown> & { owner?: { full_name: string } }) => {
          activities.push({
            type: 'pharmacy_registered',
            actor: p.owner?.full_name ?? 'Unknown',
            target: p.name as string,
            timestamp: p.created_at as string,
            metadata: { pharmacy_id: p.id, city: p.city, status: p.status },
          });
        }
      );
    }

    if (!type || type === 'medicine_added') {
      const { data: medicines } = await supabase
        .from('medicines')
        .select('id, name, dosage_form, strength, created_at')
        .order('created_at', { ascending: false })
        .limit(fetchLimit);

      (medicines || []).forEach((m) => {
        activities.push({
          type: 'medicine_added',
          actor: 'Admin',
          target: m.name,
          timestamp: m.created_at,
          metadata: { medicine_id: m.id, dosage_form: m.dosage_form, strength: m.strength },
        });
      });
    }

    // Sort the merged set by timestamp descending, then paginate
    activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const offset = getOffset(page, limit);
    const paginated = activities.slice(offset, offset + limit);

    return { data: paginated, meta: buildPaginationMeta(activities.length, page, limit) };
  }

  // ─── Private Helpers ───────────────────────────────────────────────────────

  private async notifyOwner(
    ownerId: string,
    type: string,
    payload: { title: string; body: string; data: Record<string, unknown> }
  ): Promise<void> {
    try {
      const { error } = await supabase.from('notifications').insert({
        user_id: ownerId,
        type,
        title: payload.title,
        body: payload.body,
        data: payload.data,
      });
      if (error) {
        logger.warn({ error, ownerId }, 'Notification insert failed');
      }
    } catch (err) {
      logger.error({ err, ownerId }, 'Failed to notify pharmacy owner');
    }
  }
}
