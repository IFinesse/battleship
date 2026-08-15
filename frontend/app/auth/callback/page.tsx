'use client';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();

  useEffect(() => {
    const token = searchParams.get('token');
    const error = searchParams.get('error');
    
    if (error) {
      console.error('Authentication error:', error);
      router.push('/auth/login?error=authentication_failed');
      return;
    }
    
    if (token) {
      login(token);
      router.push('/');
    } else {
      router.push('/auth/login');
    }
  }, [searchParams, login, router]);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-lg">Authenticating...</div>
    </div>
  );
}

