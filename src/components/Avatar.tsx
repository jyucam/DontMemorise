import { useState } from 'react';

function AvatarContent({ initials, src }: { initials: string; src?: string }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  return (
    <>
      <span hidden={status === 'ready'}>{initials}</span>
      {src && status !== 'error' && (
        <img src={src} alt="" hidden={status !== 'ready'} referrerPolicy="no-referrer"
          onLoad={() => setStatus('ready')} onError={() => setStatus('error')} />
      )}
    </>
  );
}

export function Avatar({ displayName, photoURL }: { displayName?: string | null; photoURL?: string | null }) {
  const initials = (displayName?.trim() || 'Student').split(/\s+/u).slice(0, 2)
    .map(word => [...word][0]).join('').toUpperCase();
  const url = photoURL ? URL.parse(photoURL) : null;
  const src = url?.protocol === 'https:' ? url.href : undefined;
  return <span className="avatar" aria-hidden="true"><AvatarContent key={src} initials={initials} src={src} /></span>;
}
