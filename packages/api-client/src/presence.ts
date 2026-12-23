import type { Presence } from './generated';

// "active" describes the cursor, not membership. A viewer can have no
// cursor or viewport and still be in the file.
function priority(p: Presence) {
  return (p.active ? 2 : 0) + (p.zoom ? 1 : 0);
}

function unchanged(a: Presence, b: Presence) {
  return a.userId === b.userId && a.clientId === b.clientId &&
    a.displayName === b.displayName && a.pageId === b.pageId &&
    a.active === b.active && a.x === b.x && a.y === b.y &&
    a.viewX === b.viewX && a.viewY === b.viewY && a.zoom === b.zoom &&
    a.selection.length === b.selection.length && a.selection.every((id, i) => id === b.selection[i]);
}

// The snapshot is authoritative for departures. Also handle older servers
// which return one row per tab, sometimes including our other tabs.
export function syncPeers(current: Presence[], members: Presence[], self: string): Presence[] {
  const byUser = new Map<string, Presence>();
  for (const peer of members) {
    if (!peer.userId || peer.userId === self) continue;
    const prev = byUser.get(peer.userId);
    if (!prev || priority(peer) > priority(prev) ||
      (priority(peer) === priority(prev) && peer.clientId < prev.clientId)) {
      byUser.set(peer.userId, peer);
    }
  }
  const next = [...byUser.values()];
  return current.length === next.length && next.every((p, i) => unchanged(p, current[i])) ? current : next;
}

export function mergePeer(current: Presence[], peer: Presence, self: string): Presence[] {
  if (!peer.userId || peer.userId === self) return current;
  // Older cursor-only clients can omit selection in their WebSocket frame.
  if (!Array.isArray(peer.selection)) peer = { ...peer, selection: [] };
  const index = current.findIndex(p => p.userId === peer.userId);
  if (index < 0) return [...current, peer];
  const prev = current[index];
  if (prev.clientId !== peer.clientId && priority(prev) > priority(peer)) return current;
  if (unchanged(prev, peer)) return current;
  const next = [...current];
  next[index] = peer;
  return next;
}
