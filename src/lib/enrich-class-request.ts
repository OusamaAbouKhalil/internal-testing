import { adminDb } from '@/config/firebase-admin';

/**
 * Active class enrollments + join rows still awaiting payment
 * (Flutter: `class_participants` / `class_join_requests`).
 */
export async function enrichClassParticipantSummaries(hits: any[]): Promise<void> {
  const targets = hits.filter(
    (h) => String(h?.assistance_type ?? '').toUpperCase() === 'CLASSES'
  );
  if (targets.length === 0) return;

  await Promise.all(
    targets.map(async (hit) => {
      const id = hit.id ?? hit.objectID;
      if (!id) return;
      try {
        const [partSnap, joinSnap] = await Promise.all([
          adminDb.collection('class_participants').where('class_id', '==', id).get(),
          adminDb.collection('class_join_requests').where('class_id', '==', id).get(),
        ]);
        const enrolled = partSnap.docs.filter((d) => d.data()?.is_active !== false).length;
        const pending_payment_joins = joinSnap.docs.filter((d) => {
          const ps = String(d.data()?.payment_status ?? '').toLowerCase();
          return ps === 'pending';
        }).length;
        hit.class_participant_summary = { enrolled, pending_payment_joins };
      } catch (e) {
        console.error('[enrichClassParticipantSummaries]', id, e);
      }
    })
  );
}
