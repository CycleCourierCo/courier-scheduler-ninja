import { supabase } from "@/integrations/supabase/client";

export interface Contact {
  id: string;
  user_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  lat: number | null;
  lon: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export const fetchUserContacts = async (userId: string): Promise<Contact[]> => {
  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .eq('user_id', userId)
    .order('name')
    .limit(5000);

  if (error) throw error;
  return data || [];
};

/**
 * Search the address book: up to `limit` matches on name/email/postcode/street.
 * With fewer than 2 characters it returns the most recently updated contacts.
 * userId null = all contacts the caller can see (RLS decides).
 */
export const searchContacts = async ({
  userId,
  search,
  limit = 30,
}: { userId: string | null; search: string; limit?: number }): Promise<Contact[]> => {
  let query = supabase.from('contacts').select('*').limit(limit);
  if (userId) query = query.eq('user_id', userId);
  const q = search.trim().replace(/[%,()*\\]/g, ' ').trim();
  if (q.length >= 2) {
    query = query
      .or(`name.ilike.%${q}%,email.ilike.%${q}%,postal_code.ilike.%${q}%,street.ilike.%${q}%`)
      .order('name');
  } else {
    query = query.order('updated_at', { ascending: false });
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as Contact[];
};

export const fetchAllContacts = async (): Promise<Contact[]> => {
  const PAGE_SIZE = 1000;
  let allData: Contact[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('contacts')
      .select('*')
      .order('name')
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allData = allData.concat(data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allData;
};

export interface UpsertContactData {
  name: string;
  email?: string | null;
  phone?: string | null;
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
  lat?: number | null;
  lon?: number | null;
}

/**
 * Upsert a contact (create or update by user_id + email).
 * Returns the contact ID if successful, null otherwise.
 * Skips if email is null/empty (no reliable upsert key).
 */
export const upsertContact = async (
  userId: string,
  contactData: UpsertContactData
): Promise<string | null> => {
  // Skip if no email - can't reliably upsert without unique key
  if (!contactData.email?.trim()) {
    console.log('Skipping contact upsert - no email provided');
    return null;
  }

  const email = contactData.email.trim().toLowerCase();

  // Step 1: Upsert the contact (don't rely on return value due to CITEXT issues)
  const { error: upsertError } = await supabase
    .from('contacts')
    .upsert(
      {
        user_id: userId,
        name: contactData.name,
        email: email,
        phone: contactData.phone || null,
        street: contactData.street || null,
        city: contactData.city || null,
        state: contactData.state || null,
        postal_code: contactData.postal_code || null,
        country: contactData.country || null,
        lat: contactData.lat || null,
        lon: contactData.lon || null,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'user_id,email',
        ignoreDuplicates: false,
      }
    );

  if (upsertError) {
    console.error('Failed to upsert contact:', upsertError);
    return null;
  }

  // Step 2: Fetch the contact ID explicitly (handles CITEXT case-insensitive matching)
  const { data, error } = await supabase
    .from('contacts')
    .select('id')
    .eq('user_id', userId)
    .ilike('email', email)
    .maybeSingle();

  if (error) {
    console.error('Failed to fetch contact ID after upsert:', error);
    return null;
  }

  console.log('Contact upserted successfully:', data?.id);
  return data?.id || null;
};

/* ---------- User Management directory (staff view of every address book) ---------- */

const directoryFilter = (query: any, search: string) => {
  const q = search.trim().replace(/[%,()*\\]/g, ' ').trim();
  if (q.length < 2) return query;
  return query.or(
    `name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,postal_code.ilike.%${q}%,city.ilike.%${q}%`
  );
};

/** How many contacts match the search (RLS decides which the caller may see). */
export const countDirectoryContacts = async (search: string): Promise<number> => {
  const { count, error } = await directoryFilter(
    supabase.from('contacts').select('id', { count: 'exact', head: true }),
    search
  );
  if (error) throw error;
  return count ?? 0;
};

/** One page of contacts, in a stable name order so pages never overlap. */
export const fetchDirectoryContacts = async (
  search: string,
  from: number,
  take: number
): Promise<Contact[]> => {
  if (take <= 0) return [];
  const { data, error } = await directoryFilter(supabase.from('contacts').select('*'), search)
    .order('name')
    .order('id')
    .range(from, from + take - 1);
  if (error) throw error;
  return (data || []) as Contact[];
};

export type ContactEdit = Pick<Contact, 'name' | 'email' | 'phone' | 'street' | 'city' | 'postal_code'>;

export const updateContact = async (contact: Contact, edit: ContactEdit): Promise<void> => {
  const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);
  const patch: Record<string, unknown> = {
    name: edit.name.trim(),
    email: clean(edit.email)?.toLowerCase() ?? null,
    phone: clean(edit.phone),
    street: clean(edit.street),
    city: clean(edit.city),
    postal_code: clean(edit.postal_code),
    updated_at: new Date().toISOString(),
  };
  // A moved address must not keep the old map position.
  const moved =
    patch.street !== (contact.street ?? null) ||
    patch.city !== (contact.city ?? null) ||
    patch.postal_code !== (contact.postal_code ?? null);
  if (moved) {
    patch.lat = null;
    patch.lon = null;
  }
  const { data, error } = await supabase.from('contacts').update(patch as any).eq('id', contact.id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Contact was not updated');
};

export const deleteContact = async (id: string): Promise<void> => {
  const { data, error } = await supabase.from('contacts').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Contact was not deleted');
};
