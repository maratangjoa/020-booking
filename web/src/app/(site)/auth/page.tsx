import { Suspense } from 'react'
import { AuthStart } from '@/components/auth/AuthStart'

export const metadata = { title: '로그인·회원가입' }

export default function AuthPage() {
  return <Suspense><AuthStart /></Suspense>
}
