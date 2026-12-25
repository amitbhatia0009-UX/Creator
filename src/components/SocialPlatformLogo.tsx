import React from 'react';
import type { SocialPlatform } from '../types';

export function SocialPlatformLogo({
  platform,
  className = 'w-5 h-5',
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  switch (platform) {
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M13.8 21v-8.2h2.75l.41-3.2H13.8V7.55c0-.93.26-1.56 1.59-1.56h1.7V3.13A22.7 22.7 0 0 0 14.61 3c-2.45 0-4.13 1.5-4.13 4.24v2.36H7.7v3.2h2.78V21h3.32Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M21.58 7.19a2.5 2.5 0 0 0-1.76-1.77C18.25 5 12 5 12 5s-6.25 0-7.82.42A2.5 2.5 0 0 0 2.42 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .42 4.81 2.5 2.5 0 0 0 1.76 1.77C5.75 19 12 19 12 19s6.25 0 7.82-.42a2.5 2.5 0 0 0 1.76-1.77A26 26 0 0 0 22 12a26 26 0 0 0-.42-4.81ZM10 15.1V8.9L15.4 12 10 15.1Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M16.5 3c.35 2.2 1.8 3.85 4 4.15v2.75a7.2 7.2 0 0 1-4-1.28v6.13A5.75 5.75 0 1 1 10.75 9c.28 0 .55.02.82.06v2.88a2.95 2.95 0 1 0 2.08 2.81V3h2.85Z" />
        </svg>
      );
    case 'mojo':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M4.5 18V6.2c0-.9 1.04-1.4 1.75-.84L12 9.9l5.75-4.54c.71-.56 1.75-.06 1.75.84V18a1.25 1.25 0 0 1-2.5 0v-8.4l-4.23 3.34a1.25 1.25 0 0 1-1.54 0L7 9.6V18a1.25 1.25 0 0 1-2.5 0Z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M6.94 8.5A1.94 1.94 0 1 0 6.94 4.6a1.94 1.94 0 0 0 0 3.88ZM5.25 10h3.38v10H5.25V10Zm5.5 0h3.24v1.37h.05c.45-.86 1.56-1.76 3.21-1.76 3.43 0 4.06 2.26 4.06 5.2V20h-3.38v-4.6c0-1.1-.02-2.51-1.53-2.51-1.53 0-1.76 1.2-1.76 2.43V20h-3.38V10Z" />
        </svg>
      );
    case 'snapchat':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12.02 3.2c2.85 0 4.74 2.13 4.74 5.02 0 .64-.08 1.3-.13 1.78.26.1.62.08.92-.05.2-.08.45-.12.64.02.27.2.23.62-.15.88-.32.22-.9.42-1.26.55-.18.07-.26.18-.22.34.43 1.71 1.66 2.9 2.92 3.31.34.11.51.41.4.7-.13.34-.65.58-1.55.72-.18.03-.27.14-.32.33-.08.3-.2.49-.47.49-.2 0-.47-.08-.85-.16-.44-.1-.97-.2-1.56-.05-.56.14-1.02.63-1.57 1.07-.56.45-1.18.8-2.01.8s-1.45-.35-2.01-.8c-.55-.44-1.01-.93-1.57-1.07-.59-.15-1.12-.05-1.56.05-.38.08-.65.16-.85.16-.27 0-.39-.19-.47-.49-.05-.19-.14-.3-.32-.33-.9-.14-1.42-.38-1.55-.72-.11-.29.06-.59.4-.7 1.26-.41 2.49-1.6 2.92-3.31.04-.16-.04-.27-.22-.34-.36-.13-.94-.33-1.26-.55-.38-.26-.42-.68-.15-.88.19-.14.44-.1.64-.02.3.13.66.15.92.05-.05-.48-.13-1.14-.13-1.78 0-2.89 1.89-5.02 4.74-5.02Z" />
        </svg>
      );
  }
}
