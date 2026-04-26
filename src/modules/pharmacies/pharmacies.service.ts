import { supabase } from '../../config/supabase';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { generateUniqueSlug } from '../../utils/slug';
import { parsePagination, buildPaginationMeta, getOffset } from '../../utils/pagination';
import { v4 as uuidv4 } from 'uuid';

export class PharmaciesService {
  async getNearby(params: {
    lat: number;
    lng: number;
    radius?: number;
    city?: string;
    page?: number;
    limit?: number;
  }) {
    const { lat, lng, radius = 5, city, page = 1, limit = 20 } = params;
    const { page: p, limit: l } = parsePagination(page, limit, 50);
    const offset = getOffset(p, l);

    let query = supabase
      .from('pharmacies')
      .select('*')
      .eq('status', 'approved')
      .eq('is_active', true);

    if (city) {
      query = query.ilike('city', `%${city}%`);
    }

    const { data, error } = await query;

    if (error) {
      logger.error({ error }, 'Error fetching nearby pharmacies');
      throw Object.assign(new Error('Failed to fetch pharmacies'), { statusCode: 500 });
    }

    // Calculate distances client-side using Haversine
    // (PostGIS ST_DWithin RPC is the production-scale alternative defined in schema.sql)
    const pharmaciesWithDistance = (data || [])
      .map((pharmacy) => ({
        ...pharmacy,
        distance_km: this.haversineDistance(lat, lng, pharmacy.latitude, pharmacy.longitude),
      }))
      .filter((ph) => ph.distance_km <= radius)
      .sort((a, b) => a.distance_km - b.distance_km);

    // Paginate after geo-filtering so meta.total reflects actual nearby count
    const total = pharmaciesWithDistance.length;
    const paginated = pharmaciesWithDistance.slice(offset, offset + l);

    return {
      data: paginated,
      meta: buildPaginationMeta(total, p, l),
    };
  }

  async getById(id: string) {
    const { data, error } = await supabase
      .from('pharmacies')
      .select(`
        *,
        owner:users(id, full_name, email)
      `)
      .eq('id', id)
      .eq('status', 'approved')
      .eq('is_active', true)
      .single();

    if (error || !data) {
      throw Object.assign(new Error('Pharmacy not found'), { statusCode: 404 });
    }

    // Get medicine count separately
    const { count: medicine_count } = await supabase
      .from('inventory')
      .select('*', { count: 'exact', head: true })
      .eq('pharmacy_id', id);

    return { ...data, medicine_count: medicine_count ?? 0 };
  }

  async create(authId: string, input: {
    name: string;
    address: string;
    city: string;
    state?: string;
    country?: string;
    latitude: number;
    longitude: number;
    phone: string;
    email?: string;
    website?: string;
    operating_hours: Record<string, unknown>;
  }) {
    // Get user profile
    const { data: userProfile } = await supabase
      .from('users')
      .select('id, role')
      .eq('auth_id', authId)
      .single();

    if (!userProfile) {
      throw Object.assign(new Error('User not found'), { statusCode: 404 });
    }

    if (userProfile.role !== 'pharmacy_staff') {
      throw Object.assign(new Error('Only pharmacy staff can register pharmacies'), { statusCode: 403 });
    }

    // One pharmacy per staff account
    const { data: existing } = await supabase
      .from('pharmacies')
      .select('id')
      .eq('owner_id', userProfile.id)
      .maybeSingle();

    if (existing) {
      throw Object.assign(new Error('You already have a pharmacy registered'), { statusCode: 409 });
    }

    const slug = await generateUniqueSlug('pharmacies', input.name);

    const { data, error } = await supabase
      .from('pharmacies')
      .insert({
        owner_id: userProfile.id,
        name: input.name,
        slug,
        address: input.address,
        city: input.city,
        state: input.state || null,
        country: input.country || 'NG',
        latitude: input.latitude,
        longitude: input.longitude,
        phone: input.phone,
        email: input.email || null,
        website: input.website || null,
        operating_hours: input.operating_hours,
        status: 'pending',
      })
      .select()
      .single();

    if (error || !data) {
      logger.error({ error }, 'Failed to create pharmacy');
      throw Object.assign(new Error('Failed to create pharmacy'), { statusCode: 500 });
    }

    // Notify admins
    await this.notifyAdmins(data.name, data.id);

    return data;
  }

  async update(authId: string, pharmacyId: string, updates: Record<string, unknown>) {
    const { data: userProfile } = await supabase
      .from('users')
      .select('id')
      .eq('auth_id', authId)
      .single();

    if (!userProfile) throw Object.assign(new Error('User not found'), { statusCode: 404 });

    const { data: pharmacy } = await supabase
      .from('pharmacies')
      .select('id, owner_id')
      .eq('id', pharmacyId)
      .single();

    if (!pharmacy) throw Object.assign(new Error('Pharmacy not found'), { statusCode: 404 });
    if (pharmacy.owner_id !== userProfile.id) {
      throw Object.assign(new Error('Not the pharmacy owner'), { statusCode: 403 });
    }

    const { data, error } = await supabase
      .from('pharmacies')
      .update(updates)
      .eq('id', pharmacyId)
      .select()
      .single();

    if (error || !data) throw Object.assign(new Error('Update failed'), { statusCode: 500 });
    return data;
  }

  async uploadLogo(authId: string, pharmacyId: string, file: Express.Multer.File): Promise<{ logo_url: string }> {
    const { data: userProfile } = await supabase
      .from('users')
      .select('id')
      .eq('auth_id', authId)
      .single();

    if (!userProfile) throw Object.assign(new Error('User not found'), { statusCode: 404 });

    const { data: pharmacy } = await supabase
      .from('pharmacies')
      .select('id, owner_id')
      .eq('id', pharmacyId)
      .single();

    if (!pharmacy) throw Object.assign(new Error('Pharmacy not found'), { statusCode: 404 });
    if (pharmacy.owner_id !== userProfile.id) {
      throw Object.assign(new Error('Not the pharmacy owner'), { statusCode: 403 });
    }

    const fileExt = file.mimetype.split('/')[1];
    const fileName = `${pharmacyId}/${uuidv4()}.${fileExt}`;
    const bucket = env.SUPABASE_STORAGE_BUCKET_LOGOS;

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(fileName, file.buffer, { contentType: file.mimetype, upsert: true });

    if (uploadError) throw Object.assign(new Error('Upload failed'), { statusCode: 500 });

    const { data: publicUrlData } = supabase.storage.from(bucket).getPublicUrl(fileName);
    const logo_url = publicUrlData.publicUrl;

    await supabase.from('pharmacies').update({ logo_url }).eq('id', pharmacyId);

    return { logo_url };
  }

  private haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
  }

  private async notifyAdmins(pharmacyName: string, pharmacyId: string): Promise<void> {
    try {
      const { data: admins } = await supabase
        .from('users')
        .select('id')
        .eq('role', 'admin')
        .eq('is_active', true);

      if (!admins?.length) return;

      await supabase.from('notifications').insert(
        admins.map((admin) => ({
          user_id: admin.id,
          type: 'system',
          title: 'New Pharmacy Awaiting Approval',
          body: `Pharmacy "${pharmacyName}" has been registered and awaits your approval.`,
          data: { pharmacy_id: pharmacyId },
        }))
      );
    } catch (err) {
      logger.error({ err }, 'Failed to notify admins');
    }
  }
}
