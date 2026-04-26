import { createClient } from '@supabase/supabase-js';
import { supabase } from '../../config/supabase';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { generateUniqueSlug } from '../../utils/slug';

export interface RegisterInput {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
  role?: 'patient' | 'pharmacy_staff';
  pharmacy?: {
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
  };
}

export interface LoginInput {
  email?: string;
  password?: string;
  phone?: string;
  otp?: string;
  remember?: boolean;
}

export class AuthService {
  // ─── Register ─────────────────────────────────────────────────────────────

  async register(input: RegisterInput) {
    const { email, password, full_name, phone, role = 'patient', pharmacy } = input;

    // Fast fail when profile already exists for this email
    const { data: existingUserByEmail } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existingUserByEmail) {
      throw Object.assign(new Error('Email already registered'), {
        statusCode: 409,
        code: 'EMAIL_EXISTS',
      });
    }

    // Use signUp (not admin.createUser) — this is the correct public registration flow.
    // Supabase sends a confirmation email if the project has "Confirm email" enabled.
    // If disabled, a session is returned immediately.
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Store initial metadata for webhook/trigger use if needed
        data: { full_name, role },
      },
    });

    if (authError) {
      const authMessage = authError.message?.toLowerCase() || '';

      if (
        authError.status === 429 ||
        authMessage.includes('rate limit') ||
        authMessage.includes('too many requests')
      ) {
        throw Object.assign(new Error('Email rate limit exceeded. Please try again later.'), {
          statusCode: 429,
          code: 'EMAIL_RATE_LIMIT_EXCEEDED',
        });
      }

      // Supabase returns a specific message for duplicate emails
      if (
        authMessage.includes('already registered') ||
        authMessage.includes('already exists') ||
        authError.status === 422
      ) {
        throw Object.assign(new Error('Email already registered'), {
          statusCode: 409,
          code: 'EMAIL_EXISTS',
        });
      }
      logger.error({ authError }, 'Supabase signUp failed');
      throw Object.assign(new Error(authError.message || 'Registration failed'), {
        statusCode: 400,
        code: 'REGISTRATION_FAILED',
      });
    }

    if (!authData.user) {
      throw Object.assign(new Error('Registration failed — no user returned'), { statusCode: 500 });
    }

    // Supabase may return a user object with empty identities when an email is
    // already registered (anti-enumeration behavior).
    if (Array.isArray(authData.user.identities) && authData.user.identities.length === 0) {
      throw Object.assign(new Error('Email already registered'), {
        statusCode: 409,
        code: 'EMAIL_EXISTS',
      });
    }

    // Check phone uniqueness before inserting profile (phone has a UNIQUE constraint in DB)
    if (phone) {
      const { data: existingPhone } = await supabase
        .from('users')
        .select('id')
        .eq('phone', phone)
        .maybeSingle();

      if (existingPhone) {
        // Rollback the auth user we just created
        await supabase.auth.admin.deleteUser(authData.user.id);
        throw Object.assign(new Error('Phone number already registered'), {
          statusCode: 409,
          code: 'PHONE_EXISTS',
        });
      }
    }

    // Insert public profile row
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .insert({
        auth_id: authData.user.id,
        email,
        full_name,
        phone: phone || null,
        role,
        preferences: { notifications: true, default_radius_km: 10 },
      })
      .select('id, email, full_name, role, phone, created_at')
      .single();

    if (profileError || !userProfile) {
      // Rollback: remove the auth user so they don't end up with an orphaned account
      await supabase.auth.admin.deleteUser(authData.user.id);

      const profileErrorCode = profileError?.code || '';
      const profileErrorText = [profileError?.details, profileError?.message]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (profileErrorCode === '23505' || profileErrorText.includes('duplicate key')) {
        const constraint = profileErrorText;
        const isEmailConflict = constraint.includes('users_email_key');
        const isPhoneConflict = constraint.includes('users_phone_key');
        const isAuthIdConflict = constraint.includes('users_auth_id_key');

        throw Object.assign(
          new Error(
            isPhoneConflict
              ? 'Phone number already registered'
              : isAuthIdConflict
                ? 'Account already registered'
                : 'Email already registered'
          ),
          {
            statusCode: 409,
            code: isPhoneConflict
              ? 'PHONE_EXISTS'
              : isAuthIdConflict
                ? 'ACCOUNT_EXISTS'
                : 'EMAIL_EXISTS',
          }
        );
      }

      if (profileErrorCode === '23503' || profileErrorText.includes('foreign key')) {
        throw Object.assign(new Error('Email already registered'), {
          statusCode: 409,
          code: 'EMAIL_EXISTS',
        });
      }

      if (profileError) {
        throw Object.assign(new Error(profileError.message || 'Failed to create user profile'), {
          statusCode: 400,
          code: profileError.code || 'PROFILE_CREATE_FAILED',
        });
      }

      logger.error({ profileError }, 'User profile creation failed');
      throw Object.assign(new Error('Failed to create user profile'), { statusCode: 500 });
    }

    // If pharmacy_staff, create the pharmacy record in pending status
    if (role === 'pharmacy_staff' && pharmacy) {
      const slug = await generateUniqueSlug('pharmacies', pharmacy.name);

      const { error: pharmacyError } = await supabase.from('pharmacies').insert({
        owner_id: userProfile.id,
        name: pharmacy.name,
        slug,
        address: pharmacy.address,
        city: pharmacy.city,
        state: pharmacy.state || null,
        country: pharmacy.country || 'NG',
        latitude: pharmacy.latitude,
        longitude: pharmacy.longitude,
        phone: pharmacy.phone,
        email: pharmacy.email || null,
        website: pharmacy.website || null,
        operating_hours: pharmacy.operating_hours,
        status: 'pending',
      });

      if (pharmacyError) {
        // Non-fatal: user is created, they can re-register the pharmacy
        logger.error({ pharmacyError }, 'Pharmacy creation failed during registration');
      } else {
        // Notify admins only if pharmacy was actually created
        await this.notifyAdminsNewPharmacy(pharmacy.name);
      }
    }

    // authData.session is non-null when email confirmation is disabled in Supabase project.
    // When confirmation is required it will be null — frontend must prompt user to check email.
    const session = authData.session
      ? {
          access_token: authData.session.access_token,
          refresh_token: authData.session.refresh_token,
          expires_in: authData.session.expires_in,
          expires_at: authData.session.expires_at,
        }
      : null;

    return {
      user: {
        id: userProfile.id,
        email: userProfile.email,
        full_name: userProfile.full_name,
        role: userProfile.role,
      },
      session,
      // Tells the frontend whether to expect an email confirmation step
      email_confirmation_required: !authData.session,
    };
  }

  // ─── Login ────────────────────────────────────────────────────────────────

  async login(input: LoginInput) {
    const { email, password, phone, otp } = input;

    let authUserId: string | undefined;
    let accessToken: string;
    let refreshToken: string;
    let expiresAt: number;

    if (email && password) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        // "Email not confirmed" is a distinct case — give a helpful message
        if (error.message.toLowerCase().includes('email not confirmed')) {
          throw Object.assign(
            new Error('Please confirm your email address before logging in'),
            { statusCode: 401, code: 'EMAIL_NOT_CONFIRMED' }
          );
        }
        throw Object.assign(
          new Error('Invalid email or password'),
          { statusCode: 401, code: 'INVALID_CREDENTIALS' }
        );
      }

      if (!data.session || !data.user) {
        throw Object.assign(new Error('Login failed — no session returned'), { statusCode: 401 });
      }

      authUserId = data.user.id;
      accessToken = data.session.access_token;
      refreshToken = data.session.refresh_token;
      expiresAt = data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600;
    } else if (phone && otp) {
      const { data, error } = await supabase.auth.verifyOtp({
        phone,
        token: otp,
        type: 'sms',
      });

      if (error) {
        throw Object.assign(
          new Error(error.message.toLowerCase().includes('expired') ? 'OTP has expired' : 'Invalid OTP'),
          { statusCode: 401, code: 'INVALID_OTP' }
        );
      }

      if (!data.session || !data.user) {
        throw Object.assign(new Error('OTP login failed'), { statusCode: 401 });
      }

      authUserId = data.user.id;
      accessToken = data.session.access_token;
      refreshToken = data.session.refresh_token;
      expiresAt = data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600;
    } else {
      throw Object.assign(
        new Error('Provide either email+password or phone+otp'),
        { statusCode: 400, code: 'MISSING_CREDENTIALS' }
      );
    }

    // Fetch public profile — must exist for the account to be usable
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .select('*')
      .eq('auth_id', authUserId)
      .single();

    if (profileError || !userProfile) {
      logger.error({ profileError, authUserId }, 'Profile not found for authenticated user');
      throw Object.assign(new Error('User profile not found'), { statusCode: 500 });
    }

    if (!userProfile.is_active) {
      throw Object.assign(
        new Error('This account has been deactivated'),
        { statusCode: 401, code: 'ACCOUNT_INACTIVE' }
      );
    }

    return {
      user: userProfile,
      session: {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
      },
    };
  }

  // ─── Logout ───────────────────────────────────────────────────────────────

  async logout(userId: string) {
    try {
      // Revoke ALL sessions for this user (global signout)
      // userId here is auth_id (the Supabase auth.users UUID)
      const { error } = await supabase.auth.admin.signOut(userId);
      if (error) {
        logger.warn({ error, userId }, 'Admin signOut returned an error — session may already be expired');
      }
    } catch (err) {
      // Non-fatal: even if Supabase revocation fails, the token will expire naturally
      logger.warn({ err, userId }, 'Logout error — continuing anyway');
    }
    return { message: 'Logged out successfully' };
  }

  // ─── Token Refresh ────────────────────────────────────────────────────────

  async refresh(refreshToken: string) {
    const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });

    if (error || !data.session) {
      throw Object.assign(new Error('Refresh token is expired or has been revoked'), {
        statusCode: 401,
        code: 'REFRESH_TOKEN_INVALID',
      });
    }

    return {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
    };
  }

  // ─── Forgot Password ─────────────────────────────────────────────────────

  async forgotPassword(email: string, redirectTo?: string) {
    // Always return 200 regardless of whether the email exists — prevent enumeration
    await supabase.auth.resetPasswordForEmail(email, {
      ...(redirectTo ? { redirectTo } : {}),
    });
    return { message: 'Reset email sent if account exists' };
  }

  // ─── Reset Password ───────────────────────────────────────────────────────

  async resetPassword(token: string, newPassword: string) {
    // The token arrives from the reset email as a PKCE `code` or OTP `token_hash`.
    // We exchange it for a session, then update the password on a session-scoped client.

    const { data, error } = await supabase.auth.exchangeCodeForSession(token);

    if (error || !data.session) {
      throw Object.assign(
        new Error('Reset token is invalid or has expired. Please request a new reset email.'),
        { statusCode: 400, code: 'INVALID_RESET_TOKEN' }
      );
    }

    // Create a session-scoped client with the exchanged session — this is what
    // Supabase requires to call updateUser for a password reset.
    const sessionClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await sessionClient.auth.setSession(data.session);

    const { error: updateError } = await sessionClient.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      logger.error({ updateError }, 'Password update failed after token exchange');
      throw Object.assign(
        new Error(updateError.message || 'Failed to update password'),
        { statusCode: 400, code: 'PASSWORD_UPDATE_FAILED' }
      );
    }

    // Revoke the temporary session used for the reset
    await sessionClient.auth.signOut();

    return { message: 'Password updated successfully. Please log in with your new password.' };
  }

  // ─── Send OTP ─────────────────────────────────────────────────────────────

  async sendOtp(phone: string) {
    const { error } = await supabase.auth.signInWithOtp({ phone });

    if (error) {
      // Rate limit from Supabase
      if (error.status === 429 || error.message.toLowerCase().includes('rate limit')) {
        throw Object.assign(
          new Error('Too many OTP requests. Please wait before requesting another.'),
          { statusCode: 429, code: 'OTP_RATE_LIMITED' }
        );
      }
      // Invalid phone number or SMS provider error
      throw Object.assign(
        new Error(error.message || 'Failed to send OTP'),
        { statusCode: 400, code: 'OTP_SEND_FAILED' }
      );
    }

    return { message: 'OTP sent successfully', expires_in: 300 };
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────

  private async notifyAdminsNewPharmacy(pharmacyName: string): Promise<void> {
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
          title: 'New Pharmacy Registration',
          body: `A new pharmacy "${pharmacyName}" has been registered and awaits your approval.`,
          data: {},
        }))
      );
    } catch (err) {
      logger.error({ err }, 'Failed to notify admins of new pharmacy');
    }
  }
}
