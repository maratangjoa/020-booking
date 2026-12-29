'use client'

import { signOut } from '@/lib/stores'
import { toast } from '../ui/toast'

/** Every logout button: if the server did not end the session, stay here and say so (shared devices). */
export async function signOutOrNotify(): Promise<void> {
  if (!(await signOut())) toast('로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.')
}
