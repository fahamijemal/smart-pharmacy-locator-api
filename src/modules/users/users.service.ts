import { supabase } from '../../config/supabase';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { v4 as uuidv4 } from 'uuid';

export class UsersService {
  async getProfile(authId: string) {
    const { data, error } = await supabase
      .from('users')
      .select('id, email, phone, full_name, role, avatar_url, preferences, is_active, created_at, updated_at')
      .eq('auth_id', authId)
      .single();

    if (error || !data) {
      throw Object.assign(new Error('User profile not found'), { statusCode: 404 });
    }

    return data;
  }

  async updateProfile(authId: string, updates: {
    full_name?: string;
    phone?: string;
    avatar_url?: string;
    preferences?: { notifications?: boolean; default_radius_km?: number };
  }) {
    // Check phone uniqueness if being updated
    if (updates.phone) {
      const { data: existingPhone } = await supabase
        .from('users')
        .select('id')
        .eq('phone', updates.phone)
        .neq('auth_id', authId)
        .maybeSingle();

      if (existingPhone) {
        throw Object.assign(new Error('Phone number already taken'), { statusCode: 409 });
      }
    }

    // Merge preferences if partial update
    if (updates.preferences) {
      const { data: current } = await supabase
        .from('users')
        .select('preferences')
        .eq('auth_id', authId)
        .single();

      if (current) {
        updates.preferences = { ...current.preferences, ...updates.preferences };
      }
    }

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('auth_id', authId)
      .select()
      .single();

    if (error || !data) {
      throw Object.assign(new Error('Failed to update profile'), { statusCode: 500 });
    }

    return data;
  }

  async uploadAvatar(authId: string, file: Express.Multer.File): Promise<{ avatar_url: string }> {
    const fileExt = file.mimetype.split('/')[1];
    const fileName = `${authId}/${uuidv4()}.${fileExt}`;
    const bucket = env.SUPABASE_STORAGE_BUCKET_AVATARS;

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(fileName, file.buffer, {
        contentType: file.mimetype,
        upsert: true,
      });

    if (uploadError) {
      logger.error({ uploadError }, 'Avatar upload failed');
      throw Object.assign(new Error('Failed to upload avatar'), { statusCode: 500 });
    }

    const { data: publicUrlData } = supabase.storage.from(bucket).getPublicUrl(fileName);
    const avatar_url = publicUrlData.publicUrl;

    // Update user profile with new avatar URL
    await supabase.from('users').update({ avatar_url }).eq('auth_id', authId);

    return { avatar_url };
  }

  async deleteAccount(authId: string): Promise<{ message: string }> {
    // Check if pharmacy staff has active pharmacies
    const { data: userProfile } = await supabase
      .from('users')
      .select('id, role')
      .eq('auth_id', authId)
      .single();

    if (userProfile?.role === 'pharmacy_staff') {
      const { data: activePharmacies } = await supabase
        .from('pharmacies')
        .select('id')
        .eq('owner_id', userProfile.id)
        .eq('status', 'approved')
        .limit(1);

      if (activePharmacies?.length) {
        throw Object.assign(
          new Error('Pharmacy staff accounts with active pharmacies cannot be deleted'),
          { statusCode: 422 }
        );
      }
    }

    // Soft-delete: deactivate account
    await supabase.from('users').update({ is_active: false }).eq('auth_id', authId);

    return { message: 'Account scheduled for deletion in 30 days' };
  }
}
