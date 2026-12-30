// Staff photos (managers only; the database refuses uploads from anyone else).
import { supabase, must } from '../supabase.js'

const BUCKET = 'staff-photos'

// Crop the middle square of a picture and shrink it to size × size, as a JPEG. Keeps uploads small
// (about 30–60 KB) however big the original photo is.
export async function squareJpeg(file, size = 400) {
  if (!/^image\//.test(file.type)) throw new Error('Pick a photo (JPEG, PNG or similar)')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((ok, bad) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => bad(new Error("That photo couldn't be opened. Try a JPEG or PNG."))
      i.src = url
    })
    const s = Math.min(img.naturalWidth, img.naturalHeight)
    const c = document.createElement('canvas')
    c.width = c.height = size
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size)
    return await new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("Couldn't prepare the photo"))), 'image/jpeg', 0.85))
  } finally { URL.revokeObjectURL(url) }
}

// The file name part of a photo link, so the old file can be removed when the photo changes.
const pathOf = (u) => (u && u.includes(`/${BUCKET}/`) ? decodeURIComponent(u.split(`/${BUCKET}/`)[1].split('?')[0]) : null)

export async function setStaffPhoto(person, file) {
  const blob = await squareJpeg(file)
  const path = `${person.id}/${Date.now()}.jpg`
  await must(supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }))
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
  await must(supabase.from('staff').update({ photo_url: url }).eq('id', person.id))
  const old = pathOf(person.photo_url)
  if (old) await supabase.storage.from(BUCKET).remove([old]) // best effort
  return url
}

export async function removeStaffPhoto(person) {
  await must(supabase.from('staff').update({ photo_url: null }).eq('id', person.id))
  const old = pathOf(person.photo_url)
  if (old) await supabase.storage.from(BUCKET).remove([old])
}
