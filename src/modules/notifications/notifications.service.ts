import { supabase } from '../../config/supabase';
import { logger } from '../../config/logger';
import { parsePagination, buildPaginationMeta, getOffset } from '../../utils/pagination';

export class NotificationsService {
  // ─── Watchlist ─────────────────────────────────────────────────────────────

  async getWatchlist(authId: string, params: { page?: number; limit?: number }) {
    const userId = await this.getUserId(authId);
    const { page, limit } = parsePagination(params.page, params.limit);
    const offset = getOffset(page, limit);

    const { data, count, error } = await supabase
      .from('watchlist')
      .select(
        `id, user_id, medicine_id, pharmacy_id,
         notify_price_change, notify_back_in_stock, target_price, created_at,
         medicine:medicines(id, name, generic_name, dosage_form, strength, image_url, requires_rx),
         pharmacy:pharmacies(id, name, address, phone)`,
        { count: 'exact' }
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      logger.error({ error }, 'Failed to fetch watchlist');
      throw Object.assign(new Error('Failed to fetch watchlist'), { statusCode: 500 });
    }

    // Enrich each watchlist item with the current inventory snapshot (price + stock)
    const enriched = await Promise.all(
      (data || []).map(async (item: Record<string, unknown> & { medicine_id: string; pharmacy_id?: string }) => {
        let current_inventory: Record<string, unknown> | null = null;

        if (item.pharmacy_id) {
          // Watching a specific pharmacy — fetch that pharmacy's inventory for this medicine
          const { data: inv } = await supabase
            .from('inventory')
            .select('price, currency, stock_quantity, in_stock, last_updated')
            .eq('medicine_id', item.medicine_id)
            .eq('pharmacy_id', item.pharmacy_id)
            .maybeSingle();
          current_inventory = inv;
        } else {
          // Watching at any pharmacy — get the cheapest in-stock price across all pharmacies
          const { data: inv } = await supabase
            .from('inventory')
            .select('price, currency, stock_quantity, in_stock, last_updated')
            .eq('medicine_id', item.medicine_id)
            .eq('in_stock', true)
            .order('price', { ascending: true })
            .limit(1)
            .maybeSingle();
          current_inventory = inv;
        }

        return { ...item, current_inventory };
      })
    );

    return { data: enriched, meta: buildPaginationMeta(count ?? 0, page, limit) };
  }

  async addToWatchlist(
    authId: string,
    input: {
      medicine_id: string;
      pharmacy_id?: string | null;
      notify_price_change?: boolean;
      notify_back_in_stock?: boolean;
      target_price?: number | null;
    }
  ) {
    const userId = await this.getUserId(authId);

    // Verify medicine exists and is active
    const { data: medicine } = await supabase
      .from('medicines')
      .select('id, name')
      .eq('id', input.medicine_id)
      .eq('is_active', true)
      .maybeSingle();

    if (!medicine) {
      throw Object.assign(new Error('Medicine not found'), { statusCode: 404 });
    }

    // If a pharmacy_id is provided, verify it exists and is approved
    if (input.pharmacy_id) {
      const { data: pharmacy } = await supabase
        .from('pharmacies')
        .select('id, status')
        .eq('id', input.pharmacy_id)
        .eq('status', 'approved')
        .maybeSingle();

      if (!pharmacy) {
        throw Object.assign(
          new Error('Pharmacy not found or is not approved'),
          { statusCode: 404 }
        );
      }
    }

    const { data, error } = await supabase
      .from('watchlist')
      .insert({
        user_id: userId,
        medicine_id: input.medicine_id,
        pharmacy_id: input.pharmacy_id ?? null,
        notify_price_change: input.notify_price_change ?? true,
        notify_back_in_stock: input.notify_back_in_stock ?? true,
        target_price: input.target_price ?? null,
      })
      .select(
        `id, user_id, medicine_id, pharmacy_id,
         notify_price_change, notify_back_in_stock, target_price, created_at,
         medicine:medicines(id, name, generic_name, dosage_form, strength),
         pharmacy:pharmacies(id, name, address, phone)`
      )
      .single();

    if (error) {
      if (error.code === '23505') {
        throw Object.assign(
          new Error('You are already watching this medicine at this pharmacy'),
          { statusCode: 409 }
        );
      }
      logger.error({ error }, 'Failed to add watchlist item');
      throw Object.assign(new Error('Failed to add to watchlist'), { statusCode: 500 });
    }

    return data;
  }

  async removeFromWatchlist(authId: string, watchlistId: string) {
    const userId = await this.getUserId(authId);

    const { data: existing } = await supabase
      .from('watchlist')
      .select('id')
      .eq('id', watchlistId)
      .eq('user_id', userId)
      .maybeSingle();

    if (!existing) {
      throw Object.assign(
        new Error('Watchlist item not found or does not belong to you'),
        { statusCode: 404 }
      );
    }

    const { error } = await supabase.from('watchlist').delete().eq('id', watchlistId);

    if (error) {
      logger.error({ error }, 'Failed to remove watchlist item');
      throw Object.assign(new Error('Failed to remove watchlist item'), { statusCode: 500 });
    }
  }

  // ─── Notifications ─────────────────────────────────────────────────────────

  async getNotifications(
    authId: string,
    params: {
      is_read?: boolean;
      type?: string;
      page?: number;
      limit?: number;
    }
  ) {
    const userId = await this.getUserId(authId);
    const { page, limit } = parsePagination(params.page, params.limit);
    const offset = getOffset(page, limit);

    let query = supabase
      .from('notifications')
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (params.is_read !== undefined) {
      query = query.eq('is_read', params.is_read);
    }
    if (params.type) {
      query = query.eq('type', params.type);
    }

    const { data, count, error } = await query.range(offset, offset + limit - 1);

    if (error) {
      logger.error({ error }, 'Failed to fetch notifications');
      throw Object.assign(new Error('Failed to fetch notifications'), { statusCode: 500 });
    }

    // Always return the total unread count for badge display purposes
    const { count: unreadCount } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    return {
      data: data || [],
      meta: buildPaginationMeta(count ?? 0, page, limit),
      unread_count: unreadCount ?? 0,
    };
  }

  async markAsRead(authId: string, notificationId: string) {
    const userId = await this.getUserId(authId);

    // Verify the notification belongs to this user
    const { data: existing } = await supabase
      .from('notifications')
      .select('id, is_read')
      .eq('id', notificationId)
      .eq('user_id', userId)
      .maybeSingle();

    if (!existing) {
      throw Object.assign(
        new Error('Notification not found or does not belong to you'),
        { statusCode: 404 }
      );
    }

    // Already read — return early (idempotent)
    if (existing.is_read) {
      const { data } = await supabase
        .from('notifications')
        .select('id, is_read, read_at')
        .eq('id', notificationId)
        .single();
      return data;
    }

    const readAt = new Date().toISOString();

    const { data, error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: readAt })
      .eq('id', notificationId)
      .select('id, is_read, read_at')
      .single();

    if (error) {
      logger.error({ error }, 'Failed to mark notification as read');
      throw Object.assign(new Error('Failed to mark notification as read'), { statusCode: 500 });
    }

    return data;
  }

  async markAllAsRead(authId: string) {
    const userId = await this.getUserId(authId);
    const readAt = new Date().toISOString();

    // First count unread so we can return an accurate updated count
    const { count: unreadCount } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (!unreadCount || unreadCount === 0) {
      return { updated: 0 };
    }

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: readAt })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) {
      logger.error({ error }, 'Failed to mark all notifications as read');
      throw Object.assign(new Error('Failed to mark all notifications as read'), { statusCode: 500 });
    }

    return { updated: unreadCount };
  }

  // ─── Private Helpers ───────────────────────────────────────────────────────

  /**
   * Resolves the Supabase auth_id to the public.users UUID.
   * Throws 404 if the profile doesn't exist.
   */
  private async getUserId(authId: string): Promise<string> {
    const { data, error } = await supabase
      .from('users')
      .select('id')
      .eq('auth_id', authId)
      .single();

    if (error || !data) {
      throw Object.assign(new Error('User profile not found'), { statusCode: 404 });
    }
    return data.id;
  }
}
