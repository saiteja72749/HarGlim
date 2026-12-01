import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/** Load route data when the visitor chooses to navigate. */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink {...props} prefetch={prefetch} />;
}
