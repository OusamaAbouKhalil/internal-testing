import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/config/firebase-admin';

/**
 * API Route for getting messages from a chat room (without request_id)
 * GET /api/support/chat-rooms/[chatId]
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chatId: string }> }
) {
  try {
    const { chatId } = await params;
    const { searchParams } = new URL(request.url);
    
    // Validate chatId
    if (!chatId || typeof chatId !== 'string') {
      return NextResponse.json(
        { error: 'Invalid chat ID' },
        { status: 400 }
      );
    }
    
    // Get pagination parameters
    const limitParam = searchParams.get('limit');
    const limit = limitParam ? Math.min(Math.max(parseInt(limitParam), 1), 50) : 10;
    const lastMessageId = searchParams.get('lastMessageId');
    
    // Get chat document
    const chatDoc = await adminDb.collection('request_chats').doc(chatId).get();
    
    if (!chatDoc.exists) {
      return NextResponse.json({
        success: true,
        messages: [],
        hasMore: false,
        totalMessages: 0
      });
    }
    
    // Build query for messages subcollection
    let messagesQuery = adminDb
      .collection('request_chats')
      .doc(chatId)
      .collection('messages')
      .orderBy('created_at', 'desc')
      .limit(limit);
    
    // Apply pagination using startAfter if lastMessageId is provided
    if (lastMessageId) {
      try {
        const lastMessageDoc = await adminDb
          .collection('request_chats')
          .doc(chatId)
          .collection('messages')
          .doc(lastMessageId)
          .get();
        
        if (lastMessageDoc.exists) {
          messagesQuery = messagesQuery.startAfter(lastMessageDoc);
        }
      } catch (error) {
        console.error('Error fetching last message for pagination:', error);
      }
    }
    
    const messagesSnapshot = await messagesQuery.get();
    
    let messages = messagesSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    // Reverse to show oldest first in the UI
    messages.reverse();
    
    // Check if there are more messages
    const hasMore = messagesSnapshot.docs.length === limit;
    
    return NextResponse.json({
      success: true,
      messages: messages,
      hasMore: hasMore,
      totalMessages: messages.length
    });
    
  } catch (error: any) {
    console.error('Error fetching chat messages:', error);
    return NextResponse.json(
      { 
        error: 'Failed to fetch chat messages',
        success: false,
        messages: [],
        hasMore: false,
        totalMessages: 0
      },
      { status: 500 }
    );
  }
}

/**
 * API Route for sending messages to a chat room (without request_id)
 * POST /api/support/chat-rooms/[chatId]
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ chatId: string }> }
) {
  try {
    const { chatId } = await params;
    const body = await request.json();
    
    const { message, messageType = 'text' } = body;
    
    if (!message) {
      return NextResponse.json(
        { error: 'Message content is required' },
        { status: 400 }
      );
    }
    
    // Validate message type
    const validMessageTypes = [
      'text', 'voice', 'image', 'file', 'requestcreated', 'bidinvite', 
      'bidinviterejected', 'tutorbid', 'tutoreditbid', 'studentreject',
      'requesttaken', 'studentchangemind', 'studentaccept', 'studentpaid',
      'studentongoing', 'tutorcomplete', 'studentacceptcomplete',
      'studentrejectcomplete', 'studentcancelrequest', 'tutordeclineaccepted',
      'zoomcreated', 'zoomready'
    ];
    
    if (!validMessageTypes.includes(messageType.toLowerCase())) {
      return NextResponse.json(
        { error: 'Invalid message type' },
        { status: 400 }
      );
    }
    
    // Verify chat exists
    const chatDoc = await adminDb.collection('request_chats').doc(chatId).get();
    
    if (!chatDoc.exists) {
      return NextResponse.json(
        { error: 'Chat not found' },
        { status: 404 }
      );
    }
    
    // Create new message in the messages subcollection
    const newMessageRef = adminDb
      .collection('request_chats')
      .doc(chatId)
      .collection('messages')
      .doc();
    
    const newMessage = {
      id: newMessageRef.id,
      message,
      message_type: messageType.toLowerCase(),
      sender_type: 'admin',
      sender_id: 'admin',
      created_at: new Date(),
      updated_at: new Date(),
      seen: false
    };
    
    // Add message to subcollection
    await newMessageRef.set(newMessage);
    
    // Update chat document with last message info
    await adminDb.collection('request_chats').doc(chatId).update({
      last_message: message,
      last_message_type: messageType,
      last_message_at: new Date(),
      updated_at: new Date()
    });
    
    return NextResponse.json({
      success: true,
      message: newMessage
    });
    
  } catch (error: any) {
    console.error('Error sending message:', error);
    return NextResponse.json(
      { error: 'Failed to send message' },
      { status: 500 }
    );
  }
}

