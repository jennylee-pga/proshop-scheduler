import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && key)
export const supabase = configured ? createClient(url, key) : null

// Run a Supabase query and throw a readable error instead of returning { error }.
export async function must(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message || 'Something went wrong')
  return data
}
