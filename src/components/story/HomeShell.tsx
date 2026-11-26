'use client';

import dynamic from 'next/dynamic';
import type { Role } from '@/lib/roles';

/**
 * Picks the homepage's shell: story mode, or the dial console behind it.
 *
 * It exists for one reason. A server component that imports both shells sends
 * both to the browser, whichever one it renders, because the client bundle
 * follows imports and not branches. Loading each through `dynamic()` here
 * gives each its own chunk, and only the one rendered is fetched.
 *
 * Both are still rendered on the server (`ssr` is left on), so the homepage's
 * HTML is complete either way. Do not set `ssr: false`: that would empty it.
 */
const StoryShell = dynamic(() => import('./StoryShell').then((m) => m.StoryShell));
const RoomShell = dynamic(() => import('@/components/rooms/RoomShell').then((m) => m.RoomShell));

export function HomeShell({ story, roles }: { story: boolean; roles: Role[] }) {
  return story ? <StoryShell /> : <RoomShell roles={roles} />;
}
