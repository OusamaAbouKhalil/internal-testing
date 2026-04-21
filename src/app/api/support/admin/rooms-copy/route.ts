export const runtime = 'nodejs';
export const maxDuration = 120;

import { NextRequest, NextResponse } from 'next/server';
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from '@/config/firebase-admin';

type RoomDoc = FirebaseFirestore.DocumentData;

function messageTime(m: { created_at?: unknown } | null): number {
  if (!m?.created_at) return 0;
  const c = m.created_at as any;
  if (typeof c?.toDate === 'function') return c.toDate().getTime();
  if (typeof c === 'string' || typeof c === 'number') return new Date(c).getTime();
  if (c?._seconds != null) return Number(c._seconds) * 1000;
  return 0;
}

async function getAllChunked(
  refs: FirebaseFirestore.DocumentReference[]
): Promise<DocumentSnapshot[]> {
  const out: DocumentSnapshot[] = [];
  const chunkSize = 10;
  for (let i = 0; i < refs.length; i += chunkSize) {
    const chunk = refs.slice(i, i + chunkSize);
    if (chunk.length === 0) continue;
    const snaps = await adminDb.getAll(...chunk);
    out.push(...snaps);
  }
  return out;
}

async function buildIdMap(
  collectionName: string,
  ids: Set<string>
): Promise<Map<string, Record<string, unknown>>> {
  const map = new Map<string, Record<string, unknown>>();
  const unique = [...ids];
  const refs = unique.map((id) => adminDb.collection(collectionName).doc(id));
  const snaps = await getAllChunked(refs);
  for (const snap of snaps) {
    if (snap.exists) {
      map.set(snap.id, { id: snap.id, ...(snap.data() as Record<string, unknown>) });
    }
  }
  return map;
}

async function mapInChunks<T, R>(
  items: T[],
  chunkSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const part = await Promise.all(chunk.map(fn));
    results.push(...part);
  }
  return results;
}

/**
 * GET /api/support/admin/rooms-copy
 * Lists support rooms with related user data, latest message preview, and unread counts.
 * Optimized: batched user reads + parallel message queries in chunks (avoids timeouts / empty responses).
 */
export async function GET(_request: NextRequest) {
  try {
    const roomsSnapshot = await adminDb.collection('support_rooms').get();
    const roomDocs = roomsSnapshot.docs;

    const adminIds = new Set<string>();
    const studentIds = new Set<string>();
    const tutorIds = new Set<string>();

    for (const roomDoc of roomDocs) {
      const roomData = roomDoc.data() as RoomDoc;
      if (roomData.admin_id) adminIds.add(String(roomData.admin_id));
      if (roomData.user_type === 'student' && roomData.user_id) {
        studentIds.add(String(roomData.user_id));
      }
      if (roomData.user_type === 'tutor' && roomData.user_id) {
        tutorIds.add(String(roomData.user_id));
      }
    }

    const [adminMap, studentMap, tutorMap] = await Promise.all([
      buildIdMap('users', adminIds),
      buildIdMap('students', studentIds),
      buildIdMap('tutors', tutorIds),
    ]);

    const rooms = await mapInChunks(roomDocs, 12, async (roomDoc) => {
      const roomData = roomDoc.data() as RoomDoc;
      const roomId = roomDoc.id;

      const admin = roomData.admin_id
        ? adminMap.get(String(roomData.admin_id)) ?? null
        : null;

      let student: Record<string, unknown> | null = null;
      let tutor: Record<string, unknown> | null = null;
      if (roomData.user_type === 'student' && roomData.user_id) {
        student = studentMap.get(String(roomData.user_id)) ?? null;
      }
      if (roomData.user_type === 'tutor' && roomData.user_id) {
        tutor = tutorMap.get(String(roomData.user_id)) ?? null;
      }

      let latestMessage: Record<string, unknown> | null = null;
      let unread_messages = 0;

      try {
        const messagesCol = adminDb.collection('support_rooms').doc(roomId).collection('messages');
        const [latestMessageSnapshot, unreadSnapshot] = await Promise.all([
          messagesCol.orderBy('created_at', 'desc').limit(1).get(),
          messagesCol.where('seen', '==', false).where('user_type', '!=', 'admin').get(),
        ]);

        if (!latestMessageSnapshot.empty) {
          const latestMsgDoc = latestMessageSnapshot.docs[0];
          latestMessage = { id: latestMsgDoc.id, ...(latestMsgDoc.data() as Record<string, unknown>) };
        }
        unread_messages = unreadSnapshot.size;
      } catch (e) {
        console.warn(`[rooms-copy] message queries failed for room ${roomId}:`, e);
      }

      return {
        id: roomId,
        ...roomData,
        admin,
        student,
        tutor,
        latestMessage,
        unread_messages,
      };
    });

    rooms.sort((a, b) => {
      const ta = messageTime((a as { latestMessage?: { created_at?: unknown } }).latestMessage || null);
      const tb = messageTime((b as { latestMessage?: { created_at?: unknown } }).latestMessage || null);
      if (ta === 0 && tb === 0) return 0;
      if (ta === 0) return 1;
      if (tb === 0) return -1;
      return tb - ta;
    });

    return NextResponse.json({
      success: true,
      rooms,
    });
  } catch (error) {
    console.error('❌ Admin rooms error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get admin rooms',
      },
      { status: 500 }
    );
  }
}
