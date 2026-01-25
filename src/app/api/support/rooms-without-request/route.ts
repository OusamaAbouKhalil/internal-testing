export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/config/firebase-admin';

/**
 * API Route for getting tutor-student chat rooms that have messages but no request_id
 * GET /api/support/rooms-without-request
 */
export async function GET(request: NextRequest) {
  try {
    // Get all request_chats (tutor-student chats)
    const roomsSnapshot = await adminDb.collection('request_chats').get();
    console.log(`📊 Total request_chats found: ${roomsSnapshot.docs.length}`);
    const rooms = [];
    let skippedNoRequestId = 0;
    let skippedNoStudentOrTutor = 0;
    let skippedNoMessages = 0;

    for (const roomDoc of roomsSnapshot.docs) {
      const roomData = roomDoc.data();
      const roomId = roomDoc.id;

      // Filter: room must NOT have request_id field (or it must be null/undefined/empty string)
      // Check if request_id exists and has a value
      const hasRequestId = 'request_id' in roomData && 
                          roomData.request_id !== null && 
                          roomData.request_id !== undefined && 
                          String(roomData.request_id).trim() !== '';
      
      if (hasRequestId) {
        skippedNoRequestId++;
        continue; // Skip rooms that have request_id
      }

      // Filter: must have both student_id and tutor_id (tutor-student chat, not customer support)
      if (!roomData.student_id || !roomData.tutor_id) {
        skippedNoStudentOrTutor++;
        continue; // Skip rooms without both student and tutor
      }

      // Check if room has at least one message
      const messagesSnapshot = await adminDb
        .collection('request_chats')
        .doc(roomId)
        .collection('messages')
        .limit(1)
        .get();

      // Only include rooms that have messages
      if (messagesSnapshot.empty) {
        skippedNoMessages++;
        continue; // Skip rooms without messages
      }

      // Get student data
      let student = null;
      if (roomData.student_id) {
        const studentDoc = await adminDb.collection('students').doc(roomData.student_id).get();
        if (studentDoc.exists) {
          student = { id: studentDoc.id, ...studentDoc.data() };
        }
      }

      // Get tutor data
      let tutor = null;
      if (roomData.tutor_id) {
        const tutorDoc = await adminDb.collection('tutors').doc(roomData.tutor_id).get();
        if (tutorDoc.exists) {
          tutor = { id: tutorDoc.id, ...tutorDoc.data() };
        }
      }

      // Get latest message
      let latestMessage = null;
      const latestMessageQuery = adminDb
        .collection('request_chats')
        .doc(roomId)
        .collection('messages')
        .orderBy('created_at', 'desc')
        .limit(1);

      const latestMessageSnapshot = await latestMessageQuery.get();
      if (!latestMessageSnapshot.empty) {
        const latestMsgDoc = latestMessageSnapshot.docs[0];
        latestMessage = { id: latestMsgDoc.id, ...latestMsgDoc.data() };
      }

      // Get message count
      const allMessagesSnapshot = await adminDb
        .collection('request_chats')
        .doc(roomId)
        .collection('messages')
        .get();
      const messageCount = allMessagesSnapshot.size;

      // Get unread messages count (for student and tutor)
      const unreadStudentQuery = adminDb
        .collection('request_chats')
        .doc(roomId)
        .collection('messages')
        .where('seen', '==', false)
        .where('sender_type', '==', 'tutor');

      const unreadTutorQuery = adminDb
        .collection('request_chats')
        .doc(roomId)
        .collection('messages')
        .where('seen', '==', false)
        .where('sender_type', '==', 'student');

      const [unreadStudentSnapshot, unreadTutorSnapshot] = await Promise.all([
        unreadStudentQuery.get(),
        unreadTutorQuery.get()
      ]);

      const unreadCountStudent = unreadStudentSnapshot.size;
      const unreadCountTutor = unreadTutorSnapshot.size;

      rooms.push({
        id: roomId,
        ...roomData,
        student,
        tutor,
        latestMessage,
        messageCount,
        unread_count_student: unreadCountStudent,
        unread_count_tutor: unreadCountTutor
      });
    }

    // Sort by latest message created_at (most recent first)
    rooms.sort((a, b) => {
      if (!a.latestMessage && !b.latestMessage) return 0;
      if (!a.latestMessage) return 1;
      if (!b.latestMessage) return -1;
      const aTime = (a.latestMessage as any).created_at?.toDate 
        ? (a.latestMessage as any).created_at.toDate().getTime()
        : new Date((a.latestMessage as any).created_at).getTime();
      const bTime = (b.latestMessage as any).created_at?.toDate 
        ? (b.latestMessage as any).created_at.toDate().getTime()
        : new Date((b.latestMessage as any).created_at).getTime();
      return bTime - aTime;
    });

    console.log(`✅ Found ${rooms.length} valid rooms`);
    console.log(`📊 Skipped: ${skippedNoRequestId} with request_id, ${skippedNoStudentOrTutor} without student/tutor, ${skippedNoMessages} without messages`);

    return NextResponse.json({
      success: true,
      rooms,
      count: rooms.length,
      debug: {
        totalRooms: roomsSnapshot.docs.length,
        skippedNoRequestId,
        skippedNoStudentOrTutor,
        skippedNoMessages
      }
    });

  } catch (error) {
    console.error('❌ Rooms without request error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to get rooms without request' 
      },
      { status: 500 }
    );
  }
}

