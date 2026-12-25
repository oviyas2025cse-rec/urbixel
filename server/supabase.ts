import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedAuthClient: SupabaseClient | null = null;

export function getStorageBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'urbixel-images';
}

export function isSupabaseDbConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SECRET_KEY?.trim(),
  );
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_PUBLISHABLE_KEY?.trim(),
  );
}

// SERVER-ONLY: uses SUPABASE_SECRET_KEY for database and storage administration.
// Never expose this client or key to frontend code, browser bundles, or logs.
export function getSupabaseAdminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!url || !secretKey) {
    throw new Error('Supabase server credentials are not configured.');
  }
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('SUPABASE_URL must be a valid http/https project URL.');
  }
  if (secretKey.startsWith('sb_publishable_')) {
    throw new Error(
      'SUPABASE_SECRET_KEY is set to a publishable key. Use the server-only secret key (sb_secret_...) for database writes and seeding.',
    );
  }

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedAdminClient;
}

// Uses SUPABASE_PUBLISHABLE_KEY for RLS-scoped Supabase Auth proxy requests.
export function getSupabaseAuthClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url || !publishableKey) {
    throw new Error('Supabase authentication credentials are not configured.');
  }

  if (!cachedAuthClient) {
    cachedAuthClient = createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedAuthClient;
}

export async function uploadImageToSupabaseStorage(
  buffer: Buffer,
  mimeType: string,
  folder: 'inspections' | 'reports',
  filename: string,
): Promise<{ publicUrl: string; storagePath: string }> {
  const supabase = getSupabaseAdminClient();
  const bucket = getStorageBucketName();
  const storagePath = `${folder}/${filename}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(storagePath, buffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  if (!data?.publicUrl) {
    throw new Error('Storage upload succeeded but public URL could not be resolved.');
  }

  return { publicUrl: data.publicUrl, storagePath };
}
