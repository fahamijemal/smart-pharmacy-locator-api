import { supabase } from '../../config/supabase';
import { logger } from '../../config/logger';
import { parsePagination, buildPaginationMeta, getOffset } from '../../utils/pagination';

export class InventoryService {
  /**
   * Resolves the calling user's profile ID and verifies they own the pharmacy.
   * Admins bypass the ownership check.
   * Returns the caller's public.users UUID.
   */
  private async resolveOwner(authId: string, pharmacyId: string): Promise<string> {
    const { data: userProfile, error: userErr } = await supabase
      .from('users')
      .select('id, role')
      .eq('auth_id', authId)
      .single();

    if (userErr || !userProfile) {
      throw Object.assign(new Error('User not found'), { statusCode: 404 });
    }

    // Admins can operate on any pharmacy
    if (userProfile.role === 'admin') return userProfile.id;

    const { data: pharmacy, error: pharmacyErr } = await supabase
      .from('pharmacies')
      .select('id, owner_id')
      .eq('id', pharmacyId)
      .single();

    if (pharmacyErr || !pharmacy) {
      throw Object.assign(new Error('Pharmacy not found'), { statusCode: 404 });
    }

    if (pharmacy.owner_id !== userProfile.id) {
      throw Object.assign(new Error('You are not the owner of this pharmacy'), { statusCode: 403 });
    }

    return userProfile.id;
  }

  async list(
    authId: string,
    pharmacyId: string,
    params: {
      in_stock?: string;
      low_stock?: string;
      category_id?: string;
      search?: string;
      sort?: string;
      order?: string;
      page?: string | number;
      limit?: string | number;
    }
  ) {
    await this.resolveOwner(authId, pharmacyId);

    const { page, limit } = parsePagination(params.page, params.limit, 100);
    const offset = getOffset(page, limit);

    const inStock = params.in_stock === 'true' ? true : params.in_stock === 'false' ? false : undefined;
    const lowStock = params.low_stock === 'true';
    const order = params.order === 'asc' ? true : false; // ascending=true means asc

    // Valid sortable columns on the inventory table
    const sortMap: Record<string, string> = {
      price: 'price',
      stock_quantity: 'stock_quantity',
      last_updated: 'last_updated',
      medicine_name: 'last_updated', // Cannot sort by FK column directly; use last_updated as fallback
    };
    const resolvedSort = sortMap[params.sort ?? ''] ?? 'last_updated';

    // ── Fetch paginated inventory items ────────────────────────────────────
    let query = supabase
      .from('inventory')
      .select(
        `id, pharmacy_id, medicine_id, price, previous_price, currency,
         stock_quantity, in_stock, low_stock_threshold, updated_by, last_updated, created_at,
         medicine:medicines(
           id, name, generic_name, dosage_form, strength, image_url, requires_rx,
           category:medicine_categories(id, name, slug)
         )`,
        { count: 'exact' }
      )
      .eq('pharmacy_id', pharmacyId)
      .order(resolvedSort, { ascending: order });

    if (inStock !== undefined) {
      query = query.eq('in_stock', inStock);
    }
    if (lowStock) {
      // Items with stock > 0 but below threshold — both conditions required
      query = query.gt('stock_quantity', 0);
    }

    const { data: allItems, count, error } = await query.range(offset, offset + limit - 1);

    if (error) {
      logger.error({ error }, 'Failed to list inventory');
      throw Object.assign(new Error('Failed to fetch inventory'), { statusCode: 500 });
    }

    // Apply post-fetch filters that PostgREST cannot express as column comparisons
    let items = allItems || [];

    // low_stock: filter where stock_quantity < low_stock_threshold (column vs column)
    if (lowStock) {
      items = items.filter(
        (i: { stock_quantity: number; low_stock_threshold: number }) =>
          i.stock_quantity < i.low_stock_threshold
      );
    }

    // Search by medicine name (post-fetch; avoids broken nested-table filter)
    if (params.search) {
      const needle = params.search.toLowerCase();
      items = items.filter((i: { medicine?: { name?: string } }) =>
        i.medicine?.name?.toLowerCase().includes(needle)
      );
    }

    // Filter by medicine category (post-fetch for same reason)
    if (params.category_id) {
      items = items.filter(
        (i: { medicine?: { category?: { id?: string } } }) =>
          i.medicine?.category?.id === params.category_id
      );
    }

    // ── Pharmacy-wide summary (always the full pharmacy, not just this page) ──
    const { data: summaryRows, error: summaryErr } = await supabase
      .from('inventory')
      .select('in_stock, stock_quantity, low_stock_threshold')
      .eq('pharmacy_id', pharmacyId);

    if (summaryErr) {
      logger.warn({ summaryErr }, 'Failed to fetch inventory summary');
    }

    const allRows = summaryRows || [];
    const summary = {
      total_items: allRows.length,
      in_stock_count: allRows.filter((r) => r.in_stock).length,
      out_of_stock_count: allRows.filter((r) => !r.in_stock).length,
      low_stock_count: allRows.filter(
        (r) => r.stock_quantity > 0 && r.stock_quantity < r.low_stock_threshold
      ).length,
    };

    return {
      data: items,
      meta: buildPaginationMeta(count ?? items.length, page, limit),
      summary,
    };
  }

  async add(
    authId: string,
    pharmacyId: string,
    input: {
      medicine_id: string;
      price: number;
      currency?: string;
      stock_quantity: number;
      low_stock_threshold?: number;
    }
  ) {
    const userId = await this.resolveOwner(authId, pharmacyId);

    // Verify the pharmacy is approved before allowing inventory additions
    const { data: pharmacy } = await supabase
      .from('pharmacies')
      .select('status')
      .eq('id', pharmacyId)
      .single();

    if (pharmacy?.status !== 'approved') {
      throw Object.assign(
        new Error('Inventory can only be added to approved pharmacies'),
        { statusCode: 422 }
      );
    }

    // Verify medicine exists and is active
    const { data: medicine } = await supabase
      .from('medicines')
      .select('id, name')
      .eq('id', input.medicine_id)
      .eq('is_active', true)
      .maybeSingle();

    if (!medicine) {
      throw Object.assign(
        new Error('Medicine not found or is not active'),
        { statusCode: 400 }
      );
    }

    const { data, error } = await supabase
      .from('inventory')
      .insert({
        pharmacy_id: pharmacyId,
        medicine_id: input.medicine_id,
        price: input.price,
        currency: input.currency || 'NGN',
        stock_quantity: input.stock_quantity,
        low_stock_threshold: input.low_stock_threshold ?? 10,
        updated_by: userId,
      })
      .select(
        `id, pharmacy_id, medicine_id, price, currency, stock_quantity,
         in_stock, low_stock_threshold, last_updated, created_at,
         medicine:medicines(id, name, generic_name, dosage_form, strength)`
      )
      .single();

    if (error) {
      if (error.code === '23505') {
        throw Object.assign(
          new Error(`${medicine.name} is already in this pharmacy's inventory`),
          { statusCode: 409 }
        );
      }
      logger.error({ error }, 'Failed to add inventory item');
      throw Object.assign(new Error('Failed to add inventory item'), { statusCode: 500 });
    }

    return data;
  }

  async update(
    authId: string,
    pharmacyId: string,
    inventoryId: string,
    updates: {
      price?: number;
      stock_quantity?: number;
      low_stock_threshold?: number;
    }
  ) {
    const userId = await this.resolveOwner(authId, pharmacyId);

    // Confirm the inventory item belongs to this pharmacy
    const { data: existing } = await supabase
      .from('inventory')
      .select('id')
      .eq('id', inventoryId)
      .eq('pharmacy_id', pharmacyId)
      .maybeSingle();

    if (!existing) {
      throw Object.assign(new Error('Inventory item not found'), { statusCode: 404 });
    }

    const { data, error } = await supabase
      .from('inventory')
      .update({ ...updates, updated_by: userId })
      .eq('id', inventoryId)
      .select(
        `id, pharmacy_id, medicine_id, price, previous_price, currency,
         stock_quantity, in_stock, low_stock_threshold, last_updated,
         medicine:medicines(id, name, generic_name)`
      )
      .single();

    if (error) {
      logger.error({ error }, 'Failed to update inventory item');
      throw Object.assign(new Error('Failed to update inventory item'), { statusCode: 500 });
    }

    return data;
  }

  async bulkUpsert(
    authId: string,
    pharmacyId: string,
    items: {
      medicine_id: string;
      price: number;
      stock_quantity: number;
      low_stock_threshold?: number;
    }[],
    partial = false
  ) {
    const userId = await this.resolveOwner(authId, pharmacyId);

    let created = 0;
    let updated = 0;
    const errors: { medicine_id: string; error: string }[] = [];

    for (const item of items) {
      try {
        // Check if this medicine already exists in the pharmacy inventory
        const { data: existing } = await supabase
          .from('inventory')
          .select('id')
          .eq('pharmacy_id', pharmacyId)
          .eq('medicine_id', item.medicine_id)
          .maybeSingle();

        if (existing) {
          const { error: updateErr } = await supabase
            .from('inventory')
            .update({
              price: item.price,
              stock_quantity: item.stock_quantity,
              ...(item.low_stock_threshold !== undefined
                ? { low_stock_threshold: item.low_stock_threshold }
                : {}),
              updated_by: userId,
            })
            .eq('id', existing.id);

          if (updateErr) throw new Error(updateErr.message);
          updated++;
        } else {
          const { error: insertErr } = await supabase.from('inventory').insert({
            pharmacy_id: pharmacyId,
            medicine_id: item.medicine_id,
            price: item.price,
            stock_quantity: item.stock_quantity,
            low_stock_threshold: item.low_stock_threshold ?? 10,
            updated_by: userId,
          });

          if (insertErr) throw new Error(insertErr.message);
          created++;
        }
      } catch (err: unknown) {
        const e = err as Error;
        if (partial) {
          errors.push({ medicine_id: item.medicine_id, error: e.message });
        } else {
          throw Object.assign(
            new Error(`Bulk operation failed on medicine ${item.medicine_id}: ${e.message}`),
            { statusCode: 400 }
          );
        }
      }
    }

    return { updated, created, errors };
  }

  async remove(authId: string, pharmacyId: string, inventoryId: string) {
    await this.resolveOwner(authId, pharmacyId);

    const { data: existing } = await supabase
      .from('inventory')
      .select('id')
      .eq('id', inventoryId)
      .eq('pharmacy_id', pharmacyId)
      .maybeSingle();

    if (!existing) {
      throw Object.assign(new Error('Inventory item not found'), { statusCode: 404 });
    }

    const { error } = await supabase.from('inventory').delete().eq('id', inventoryId);

    if (error) {
      logger.error({ error }, 'Failed to delete inventory item');
      throw Object.assign(new Error('Failed to delete inventory item'), { statusCode: 500 });
    }
  }
}
