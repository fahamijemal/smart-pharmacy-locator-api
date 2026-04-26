import { supabase } from '../config/supabase';

export function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function generateUniqueSlug(
  table: string,
  baseSlug: string,
  existingId?: string
): Promise<string> {
  let slug = generateSlug(baseSlug);
  let counter = 0;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const candidateSlug = counter === 0 ? slug : `${slug}-${counter}`;
    let query = supabase.from(table).select('id').eq('slug', candidateSlug);
    if (existingId) {
      query = query.neq('id', existingId);
    }
    const { data } = await query.maybeSingle();
    if (!data) return candidateSlug;
    counter++;
  }
}
