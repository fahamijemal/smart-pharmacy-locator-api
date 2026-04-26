import { supabase } from '../../config/supabase';
import { logger } from '../../config/logger';
import { parsePagination, buildPaginationMeta, getOffset } from '../../utils/pagination';

export class MedicinesService {
  async search(params: {
    q: string;
    category_id?: string;
    requires_rx?: boolean;
    page?: number;
    limit?: number;
    authId?: string;  // Supabase auth.users UUID — resolved to public.users.id internally
  }) {
    const { q, category_id, requires_rx, authId } = params;
    const { page, limit } = parsePagination(params.page, params.limit, 50);
    const offset = getOffset(page, limit);

    let query = supabase
      .from('medicines')
      .select('*, category:medicine_categories(id, name, slug)', { count: 'exact' })
      .eq('is_active', true)
      .textSearch('search_vector', q, { type: 'websearch', config: 'english' });

    if (category_id) query = query.eq('category_id', category_id);
    if (requires_rx !== undefined) query = query.eq('requires_rx', requires_rx);

    const { data, count, error } = await query.range(offset, offset + limit - 1);

    if (error) {
      logger.error({ error }, 'Medicine search error');
      throw Object.assign(new Error('Search failed'), { statusCode: 500 });
    }

    // Save search history asynchronously (fire-and-forget)
    // authId is auth.users UUID; search_history.user_id FK references public.users.id
    if (authId) {
      supabase
        .from('users')
        .select('id')
        .eq('auth_id', authId)
        .maybeSingle()
        .then(({ data: profile }) => {
          if (!profile?.id) return;
          return supabase.from('search_history').insert({
            user_id: profile.id,
            query: q,
            result_count: count ?? 0,
            filters: { category_id: category_id ?? null, requires_rx: requires_rx ?? null },
          });
        })
        .then((res) => {
          if (res && 'error' in res && res.error) {
            logger.warn({ error: res.error }, 'Failed to save search history');
          }
        })
        .catch((err) => {
          logger.warn({ err }, 'Unexpected error saving search history');
        });
    }

    return { data: data || [], meta: buildPaginationMeta(count ?? 0, page, limit) };
  }

  async list(params: {
    category_id?: string;
    requires_rx?: boolean;
    sort?: string;
    order?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }) {
    const { category_id, requires_rx, sort = 'name', order = 'asc' } = params;
    const { page, limit } = parsePagination(params.page, params.limit);
    const offset = getOffset(page, limit);

    let query = supabase
      .from('medicines')
      .select('*, category:medicine_categories(id, name, slug)', { count: 'exact' })
      .eq('is_active', true)
      .order(sort, { ascending: order === 'asc' });

    if (category_id) query = query.eq('category_id', category_id);
    if (requires_rx !== undefined) query = query.eq('requires_rx', requires_rx);

    const { data, count, error } = await query.range(offset, offset + limit - 1);

    if (error) throw Object.assign(new Error('Failed to list medicines'), { statusCode: 500 });

    return { data: data || [], meta: buildPaginationMeta(count ?? 0, page, limit) };
  }

  async getById(id: string) {
    const { data, error } = await supabase
      .from('medicines')
      .select('*, category:medicine_categories(*)')
      .eq('id', id)
      .eq('is_active', true)
      .single();

    if (error || !data) {
      throw Object.assign(new Error('Medicine not found'), { statusCode: 404 });
    }

    return data;
  }

  async getAvailability(params: {
    id: string;
    lat: number;
    lng: number;
    radius?: number;
    sort_by?: string;
    in_stock_only?: boolean;
    page?: number;
    limit?: number;
  }) {
    const { id, lat, lng, radius = 10, sort_by = 'distance', in_stock_only = false } = params;
    const { page, limit } = parsePagination(params.page, params.limit, 50);
    const offset = getOffset(page, limit);

    // Verify medicine exists
    const { data: medicine, error: medError } = await supabase
      .from('medicines')
      .select('id, name, generic_name, image_url, requires_rx, strength, dosage_form')
      .eq('id', id)
      .eq('is_active', true)
      .single();

    if (medError || !medicine) {
      throw Object.assign(new Error('Medicine not found'), { statusCode: 404 });
    }

    // Call the PostGIS RPC function — fetch all results in radius for accurate pagination
    const { data: allResults, error: countErr } = await supabase.rpc('find_pharmacies_with_medicine', {
      p_medicine_id: id,
      p_user_lat: lat,
      p_user_lng: lng,
      p_radius_km: radius,
      p_sort_by: sort_by,
      p_limit: 9999,
      p_offset: 0,
    });

    if (countErr) {
      logger.error({ countErr }, 'find_pharmacies_with_medicine RPC failed');
      throw Object.assign(new Error('Availability lookup failed'), { statusCode: 500 });
    }

    let allFiltered: typeof allResults = allResults || [];
    if (in_stock_only) {
      allFiltered = allFiltered.filter((r: { in_stock: boolean }) => r.in_stock);
    }

    const total = allFiltered.length;
    const paginatedSlice = allFiltered.slice(offset, offset + limit);

    return {
      medicine,
      data: paginatedSlice,
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  async getCategories(includeCount = false) {
    const { data, error } = await supabase
      .from('medicine_categories')
      .select(includeCount ? '*, medicines(count)' : '*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) throw Object.assign(new Error('Failed to fetch categories'), { statusCode: 500 });

    if (includeCount && data) {
      return data.map((cat: Record<string, unknown> & { medicines?: { count: number }[] }) => ({
        ...cat,
        medicine_count: cat.medicines?.[0]?.count ?? 0,
        medicines: undefined,
      }));
    }

    return data || [];
  }
}
