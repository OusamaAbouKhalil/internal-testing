import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/config/firebase-admin';
import * as admin from 'firebase-admin';
import { randomUUID } from 'crypto';
// Removed pricing-utils import - no longer using multiplier calculations

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const requestId = id;
    const body = await request.json();
    const { action, ...data } = body;
    console.log('data', data);
    console.log('action', action);
    switch (action) {
      case 'change_status':
        await changeRequestStatus(requestId, data.status, data.reason);
        break;
      case 'assign_tutor':
        await assignTutor(requestId, data.tutorId, data.tutorPrice, data.studentPrice, data.minPrice);
        break;
      case 'assign_student':
        await assignStudent(requestId, data.studentId, data.studentPrice);
        break;
      case 'set_tutor_price':
        await setTutorPrice(requestId, data.tutorPrice);
        break;
      case 'set_student_price':
        await setStudentPrice(requestId, data.studentPrice);
        break;
      case 'set_min_price':
        await setMinPrice(requestId, data.minPrice);
        break;
      case 'cancel':
        await cancelRequest(requestId, data.reason);
        break;
      case 'complete':
        await completeRequest(requestId, data.feedback);
        break;
      case 'transfer_request':
        await transferRequest(requestId, data.newTutorId, data.newTutorNickname);
        break;
      default:
        return NextResponse.json(
          { error: 'Invalid action' },
          { status: 400 }
        );
    }

    return NextResponse.json({ message: 'Action completed successfully' });
  } catch (error: any) {
    console.error('Error performing request action:', error);
    return NextResponse.json(
      { error: 'Failed to perform action' },
      { status: 500 }
    );
  }
}

async function changeRequestStatus(requestId: string, status: string, reason?: string) {
  const normalizedStatus = status.toLowerCase();
  const updateData: any = {
    request_status: normalizedStatus,
    updated_at: new Date()
  };
  
  if (reason) {
    updateData.cancel_reason = reason;
  }

  console.log('updateData', updateData);
  console.log('normalizedStatus', normalizedStatus);
  
  // Handle specific status changes
  if (normalizedStatus === 'cancelled') {
    updateData.cancelled = '1';
    updateData.cancel_reason = reason || 'Cancelled by admin';
  } else if (normalizedStatus === 'completed') {
    updateData.completed = '1';
    updateData.accepted = '1';
  } else if (normalizedStatus === 'ongoing') {
    updateData.accepted = '1';
    updateData.is_paid = '1';
    
    // Get request document to access tutor_id and set invoice fields
    const requestDoc = await adminDb.collection('requests').doc(requestId).get();
    if (requestDoc.exists) {
      const requestData = requestDoc.data();
      const studentId = requestData?.student_id;
      const tutorId = requestData?.tutor_id;
      const country = requestData?.country || '';
      const isLebanon = country.toUpperCase() === 'LEBANON';
      
      // Get invoice amount from tutor_offers and calculate student price/tax/total
      if (tutorId) {
        const tutorOfferDoc = await adminDb
          .collection('requests')
          .doc(requestId)
          .collection('tutor_offers')
          .doc(tutorId)
          .get();
        
        if (tutorOfferDoc.exists) {
          const tutorOfferData = tutorOfferDoc.data();
          const invoiceAmount = tutorOfferData?.price || tutorOfferData?.tutor_price || null;
          
          // Calculate student_price, student_tax, and student_total (matching Flutter app logic)
          // Priority: Use existing student_price if available, otherwise use invoice amount from tutor_offers
          let basePrice = parseFloat(requestData?.student_price || '0');
          
          // If no existing student_price, use invoice amount from tutor_offers
          if (basePrice === 0 && invoiceAmount) {
            basePrice = parseFloat(invoiceAmount.toString());
          }
          
          // If still no price, try to get from tutor_price and calculate with multiplier
          if (basePrice === 0) {
            const tutorPrice = parseFloat(tutorOfferData?.tutor_price || '0');
            if (tutorPrice > 0) {
              // Calculate student price: tutor_price × multiplier (2 for Lebanon, 3 for others)
              const multiplier = isLebanon ? 2 : 3;
              basePrice = tutorPrice * multiplier;
            }
          }
          
          if (basePrice > 0) {
            // Check if there's a promo code discount applied (matching Flutter logic)
            // The discount_amount field contains the discount amount that was already applied
            const discountAmount = parseFloat(requestData?.discount_amount || '0');
            const priceAfterDiscount = discountAmount > 0 ? basePrice - discountAmount : basePrice;
            
            // Calculate tax: 5% for Lebanon, 8% (Stripe fee) for others
            // Tax is calculated on the discounted price (matching Flutter app logic)
            const taxRate = isLebanon ? 0.05 : 0.08;
            const studentTax = priceAfterDiscount * taxRate;
            const studentTotal = priceAfterDiscount + studentTax;
            
            // Set student price (after discount), tax, and total (matching Flutter app field names)
            updateData.student_price = priceAfterDiscount.toFixed(2);
            updateData.student_tax = studentTax.toFixed(2);
            updateData.student_total = studentTotal.toFixed(2);
            
            console.log('💰 Calculated invoice values:', {
              basePrice: basePrice.toFixed(2),
              discountAmount: discountAmount.toFixed(2),
              student_price: updateData.student_price,
              student_tax: updateData.student_tax,
              student_total: updateData.student_total,
              country,
              isLebanon,
              taxRate: `${(taxRate * 100).toFixed(0)}%`
            });
          }
          
          // Set invoice fields
          const now = new Date();
          updateData.invoice_amount = invoiceAmount;
          updateData.invoice_id = randomUUID();
          updateData.invoice_created_at = now;
          updateData.invoice_updated_at = now;
        } else {
          // If no tutor offer found, set invoice fields to null
          updateData.invoice_amount = null;
          updateData.invoice_id = null;
          updateData.invoice_created_at = null;
          updateData.invoice_updated_at = null;
        }
      } else {
        // If no tutor_id, try to use existing student_price if available
        const existingStudentPrice = parseFloat(requestData?.student_price || '0');
        if (existingStudentPrice > 0) {
          // Check if there's a promo code discount applied
          const discountAmount = parseFloat(requestData?.discount_amount || '0');
          const priceAfterDiscount = discountAmount > 0 ? existingStudentPrice - discountAmount : existingStudentPrice;
          
          const taxRate = isLebanon ? 0.05 : 0.08;
          const studentTax = priceAfterDiscount * taxRate;
          const studentTotal = priceAfterDiscount + studentTax;
          
          updateData.student_price = priceAfterDiscount.toFixed(2);
          updateData.student_tax = studentTax.toFixed(2);
          updateData.student_total = studentTotal.toFixed(2);
          
          console.log('💰 Calculated invoice values (no tutor offer):', {
            basePrice: existingStudentPrice.toFixed(2),
            discountAmount: discountAmount.toFixed(2),
            student_price: updateData.student_price,
            student_tax: updateData.student_tax,
            student_total: updateData.student_total,
            country,
            isLebanon,
            taxRate: `${(taxRate * 100).toFixed(0)}%`
          });
        }
      }
      
      // Add "studentongoing" message to chat when status changes to ongoing
      if (studentId && tutorId) {
        await addOngoingMessageToChat(requestId, studentId, tutorId);
      }
    }
  }
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
}

async function assignTutor(
  requestId: string, 
  tutorId: string, 
  tutorPrice: string, 
  studentPrice?: string, 
  minPrice?: string
) {
  // Get request document to access country for price calculation
  const requestDoc = await adminDb.collection('requests').doc(requestId).get();
  if (!requestDoc.exists) {
    throw new Error('Request not found');
  }
  
  const requestData = requestDoc.data();
  const country = requestData?.country || null;
  const currentMinPrice = requestData?.min_price || null;
  const currentStudentPrice = requestData?.student_price || null;
  
  // Use provided minPrice or keep existing, or use null
  const finalMinPrice = minPrice !== undefined ? (minPrice || null) : currentMinPrice;
  
  // Determine final student_price
  // If studentPrice is provided, use it; otherwise keep existing or use tutorPrice
  let finalStudentPrice: string;
  if (studentPrice !== undefined && studentPrice !== '' && studentPrice !== null) {
    // Use provided studentPrice
    finalStudentPrice = studentPrice;
  } else if (currentStudentPrice && currentStudentPrice !== '' && currentStudentPrice !== '0') {
    // Keep existing student_price if it exists
    finalStudentPrice = currentStudentPrice;
  } else {
    // Use tutorPrice as fallback (no multiplier calculation)
    finalStudentPrice = tutorPrice;
  }
  
  // Price in tutor_offers should be the same as student_price
  const offerPrice = finalStudentPrice;
  
  // Update main request document
  const updateData: any = {
    tutor_price: tutorPrice,
    updated_at: new Date()
  };
  
  // Only update tutor_id and related fields if tutorId is provided and not empty
  if (tutorId && tutorId.trim() !== '') {
    updateData.tutor_id = tutorId;
    updateData.tutor_accepted = '1';
    updateData.request_status = 'pending_payment';
    updateData.accepted = '1';
  }
  
  // Update student_price (use provided or calculated)
  updateData.student_price = finalStudentPrice;
  
  // Update min_price if provided
  if (minPrice !== undefined) {
    updateData.min_price = minPrice || null;
  }
  
  // Flag request if tutor is assigned, tutor price is set, or min_price is set (not cleared)
  const isAssigningTutor = tutorId && tutorId.trim() !== '';
  const isSettingTutorPrice = tutorPrice && tutorPrice.trim() !== '';
  const isSettingMinPrice = minPrice !== undefined && minPrice !== null && minPrice !== '';
  if (isAssigningTutor || isSettingTutorPrice || isSettingMinPrice) {
    updateData.had_fixed_price_before_payment = true;
  }
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
  
  // Create/update tutor_offers if tutorId is provided, or if there's an existing tutor
  const tutorIdToUse = (tutorId && tutorId.trim() !== '') ? tutorId : requestData?.tutor_id;
  if (tutorIdToUse && tutorIdToUse.trim() !== '') {
    // Create or update tutor_offers entry (use tutor_id as document ID)
    const tutorOfferRef = adminDb
      .collection('requests')
      .doc(requestId)
      .collection('tutor_offers')
      .doc(tutorIdToUse);
    
    const tutorOfferDoc = await tutorOfferRef.get();
    const now = new Date();
    
    if (tutorOfferDoc.exists) {
      // Update existing offer
      await tutorOfferRef.update({
        tutor_price: tutorPrice,
        price: offerPrice,
        status: 'accepted',
        updated_at: now
      });
    } else {
      // Create new offer
      await tutorOfferRef.set({
        tutor_id: tutorIdToUse,
        request_id: requestId,
        tutor_price: tutorPrice,
        price: offerPrice,
        status: 'accepted',
        cancel_reason: null,
        created_at: now,
        updated_at: now
      });
    }
    
    // Reject other pending offers (only if assigning a new tutor)
    if (tutorId && tutorId.trim() !== '' && tutorId !== requestData?.tutor_id) {
      const otherOffersSnapshot = await adminDb
        .collection('requests')
        .doc(requestId)
        .collection('tutor_offers')
        .where('tutor_id', '!=', tutorIdToUse)
        .where('status', '==', 'pending')
        .get();
      
      const rejectPromises = otherOffersSnapshot.docs.map(doc =>
        doc.ref.update({
          status: 'rejected',
          cancel_reason: 'Another tutor was selected',
          updated_at: new Date()
        })
      );
      
      await Promise.all(rejectPromises);
    }

    // Create or update chat room and add bid message
    if (tutorIdToUse && tutorIdToUse.trim() !== '' && requestData?.student_id) {
      await createOrUpdateChatAndAddBidMessage(
        requestId,
        requestData.student_id,
        tutorIdToUse,
        tutorPrice,
        tutorOfferDoc.exists // isExistingOffer - determines if it's a new bid or edited bid
      );
    }
  }
}

async function createOrUpdateChatAndAddBidMessage(
  requestId: string,
  studentId: string,
  tutorId: string,
  tutorPrice: string,
  isExistingOffer: boolean
) {
  const now = new Date();
  
  // Check if chat already exists for this request and tutor
  const existingChatQuery = await adminDb
    .collection('request_chats')
    .where('request_id', '==', requestId)
    .where('tutor_id', '==', tutorId)
    .limit(1)
    .get();
  
  let chatId: string;
  let chatDocRef: FirebaseFirestore.DocumentReference<FirebaseFirestore.DocumentData>;
  
  if (!existingChatQuery.empty) {
    // Chat exists, use existing chat
    const existingChat = existingChatQuery.docs[0];
    const existingChatData = existingChat.data();
    // Use chat_id field if it exists, otherwise use document ID
    chatId = existingChatData?.chat_id || existingChat.id;
    chatDocRef = existingChat.ref;
    
    // Update chat document
    await chatDocRef.update({
      updated_at: now
    });
  } else {
    // Create new chat with UUID as chat_id and document ID
    chatId = randomUUID();
    chatDocRef = adminDb.collection('request_chats').doc(chatId);
    
    // Create new chat document
    await chatDocRef.set({
      chat_id: chatId,
      request_id: requestId,
      student_id: studentId,
      tutor_id: tutorId,
      created_at: now,
      updated_at: now,
      last_message: `Bid: $${tutorPrice}`,
      last_message_at: now,
      last_message_type: isExistingOffer ? 'tutoreditbid' : 'tutorbid',
      unread_count_student: 0,
      unread_count_tutor: 0,
      notes: null
    });
  }
  
  // Determine message type: 'tutorbid' for new bid, 'tutoreditbid' for edited bid
  const messageType = isExistingOffer ? 'tutoreditbid' : 'tutorbid';
  const messageText = `Bid: $${tutorPrice}`;
  
  // Add bid message to messages subcollection
  const bidMessageRef = chatDocRef.collection('messages').doc();
  const bidMessageTime = new Date();
  await bidMessageRef.set({
    message: messageText,
    message_type: messageType,
    sender_id: tutorId,
    sender_type: 'tutor',
    created_at: bidMessageTime,
    updated_at: bidMessageTime,
    seen: false
  });
  
  // Update chat document with bid message info
  await chatDocRef.update({
    last_message: messageText,
    last_message_type: messageType,
    last_message_at: bidMessageTime,
    updated_at: bidMessageTime
  });
  
  // Delay before adding student acceptance message (2 seconds delay)
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  // Add student acceptance message to messages subcollection (after delay)
  const acceptMessageRef = chatDocRef.collection('messages').doc();
  const acceptMessageTime = new Date();
  await acceptMessageRef.set({
    message: 'Bid accepted by student',
    message_type: 'studentaccept',
    sender_id: studentId,
    sender_type: 'student',
    created_at: acceptMessageTime,
    updated_at: acceptMessageTime,
    seen: false
  });
  
  // Update chat document with last message info (student acceptance is the last message)
  await chatDocRef.update({
    last_message: 'Bid accepted by student',
    last_message_type: 'studentaccept',
    last_message_at: acceptMessageTime,
    updated_at: acceptMessageTime
  });
}

async function addOngoingMessageToChat(
  requestId: string,
  studentId: string,
  tutorId: string
) {
  // Check if chat already exists for this request and tutor
  const existingChatQuery = await adminDb
    .collection('request_chats')
    .where('request_id', '==', requestId)
    .where('tutor_id', '==', tutorId)
    .limit(1)
    .get();
  
  let chatDocRef: FirebaseFirestore.DocumentReference<FirebaseFirestore.DocumentData>;
  
  if (!existingChatQuery.empty) {
    // Chat exists, use existing chat
    const existingChat = existingChatQuery.docs[0];
    chatDocRef = existingChat.ref;
  } else {
    // Chat doesn't exist, create new one
    const chatId = randomUUID();
    chatDocRef = adminDb.collection('request_chats').doc(chatId);
    const now = new Date();
    
    await chatDocRef.set({
      chat_id: chatId,
      request_id: requestId,
      student_id: studentId,
      tutor_id: tutorId,
      created_at: now,
      updated_at: now,
      last_message: 'Payment completed successfully',
      last_message_at: now,
      last_message_type: 'studentpaid',
      unread_count_student: 0,
      unread_count_tutor: 0,
      notes: null
    });
  }
  
  // Add payment completed message first
  const paidMessageRef = chatDocRef.collection('messages').doc();
  const paidMessageTime = new Date();
  await paidMessageRef.set({
    message: 'Payment completed successfully',
    message_type: 'studentpaid',
    sender_id: studentId,
    sender_type: 'student',
    created_at: paidMessageTime,
    updated_at: paidMessageTime,
    seen: true
  });
  
  // Update chat document with payment message info
  await chatDocRef.update({
    last_message: 'Payment completed successfully',
    last_message_type: 'studentpaid',
    last_message_at: paidMessageTime,
    updated_at: paidMessageTime
  });
  
  // Delay before adding ongoing message (2 seconds delay)
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  // Add ongoing message after delay
  const ongoingMessageRef = chatDocRef.collection('messages').doc();
  const ongoingMessageTime = new Date();
  await ongoingMessageRef.set({
    message: 'Request is now ongoing',
    message_type: 'studentongoing',
    sender_id: studentId,
    sender_type: 'student',
    created_at: ongoingMessageTime,
    updated_at: ongoingMessageTime,
    seen: false
  });
  
  // Update chat document with last message info (ongoing is the last message)
  await chatDocRef.update({
    last_message: 'Request is now ongoing',
    last_message_type: 'studentongoing',
    last_message_at: ongoingMessageTime,
    updated_at: ongoingMessageTime
  });
}

async function transferRequest(requestId: string, newTutorId: string, newTutorNickname: string) {
  if (!newTutorId) throw new Error("New Tutor ID is required");

  const requestRef = adminDb.collection('requests').doc(requestId);
  const requestDoc = await requestRef.get();
  
  if (!requestDoc.exists) throw new Error("Request not found");
  
  const requestData = requestDoc.data();
  const oldTutorId = requestData?.tutor_id;
  const studentId = requestData?.student_id;
  
  // Preserve price
  const tutorPrice = requestData?.tutor_price;
  const studentPrice = requestData?.student_price;

  const now = new Date();

  // 1. Update Request with New Tutor
  await requestRef.update({
    tutor_id: newTutorId,
    tutor_nickname: newTutorNickname || null,
    updated_at: now
  });

  // 2. Create Tutor Offer for New Tutor
  if (tutorPrice) {
    const newOfferRef = requestRef.collection('tutor_offers').doc(newTutorId);
    await newOfferRef.set({
      tutor_id: newTutorId,
      request_id: requestId,
      tutor_price: tutorPrice,
      price: studentPrice || tutorPrice,
      status: 'accepted',
      cancel_reason: null,
      created_at: now,
      updated_at: now
    });
  }

  // 3. Handle Chat Transfer Messages
  if (studentId) {
    // A. OLD CHAT - Send REQUEST_TRANSFERRED
    if (oldTutorId) {
      const oldChatQuery = await adminDb.collection('request_chats')
        .where('request_id', '==', requestId)
        .where('tutor_id', '==', oldTutorId)
        .limit(1)
        .get();

      if (!oldChatQuery.empty) {
        const oldChatDoc = oldChatQuery.docs[0];
        // We need to provide the NEW Chat ID so the user can navigate.
        // We will generate the New Chat ID deterministically or ahead of time.
        // Let's create the New Chat first to get its ID.
      }
    }

    // B. NEW CHAT - Create/Get and Send Messages
    // Create new chat room for new tutor
    const newChatId = randomUUID(); // or check existence first
    let finalNewChatId = newChatId;

    const newChatQuery = await adminDb.collection('request_chats')
      .where('request_id', '==', requestId)
      .where('tutor_id', '==', newTutorId)
      .limit(1)
      .get();
    
    let newChatRef;

    if (!newChatQuery.empty) {
      newChatRef = newChatQuery.docs[0].ref;
      finalNewChatId = newChatQuery.docs[0].data().chat_id || newChatQuery.docs[0].id;
      await newChatRef.update({ updated_at: now });
    } else {
      newChatRef = adminDb.collection('request_chats').doc(newChatId);
      await newChatRef.set({
        chat_id: newChatId,
        request_id: requestId,
        student_id: studentId,
        tutor_id: newTutorId,
        created_at: now,
        updated_at: now,
        unread_count_student: 0,
        unread_count_tutor: 0,
      });
    }

    // Message 1: Tutor Selected Transferred
    const msg1Ref = newChatRef.collection('messages').doc();
    await msg1Ref.set({
      message: 'Tutor selected (Transferred)',
      message_type: 'tutor_selected_transferred', // snake_case usually matches enum in Dart if normalized
      sender_id: 'admin', // System message
      sender_type: 'admin',
      created_at: now,
      updated_at: now,
      seen: false
    });

    // Message 2: Work in progress
    const msg2Ref = newChatRef.collection('messages').doc();
    // consistent timestamp slightly after
    const now2 = new Date(now.getTime() + 100); 
    await msg2Ref.set({
      message: 'Your tutor is working on your request.',
      message_type: 'work_in_progress',
      sender_id: 'admin',
      sender_type: 'admin',
      created_at: now2,
      updated_at: now2,
      seen: false
    });

    await newChatRef.update({
      last_message: 'Your tutor is working on your request.',
      last_message_type: 'work_in_progress',
      last_message_at: now2,
      updated_at: now2
    });

    // C. Back to OLD CHAT - Send Transfer Link
     if (oldTutorId) {
      const oldChatQuery = await adminDb.collection('request_chats')
        .where('request_id', '==', requestId)
        .where('tutor_id', '==', oldTutorId)
        .limit(1)
        .get();

      if (!oldChatQuery.empty) {
        const oldChatDoc = oldChatQuery.docs[0];
        const msgRef = oldChatDoc.ref.collection('messages').doc();
        
        // We include the new chat ID in the message content or structure
        // The mobile app will need to parse this or use specific field.
        // For simplicity, we'll put just the text, but the TYPE triggers the button.
        // The button needs to know where to go. We can rely on the app fetching "CURRENT REQUEST TUTOR" 
        // OR we can put the new chat ID in the message.
        // Let's put it in the message text as a hidden field or just assume the app knows:
        // "Request transferred. Your request was transferred to another tutor."
        
        await msgRef.set({
          message: `Request transferred. Your request was transferred to another tutor.|${finalNewChatId}`, // Hacky but effective: Pipe + ID
          message_type: 'request_transferred',
          sender_id: 'admin',
          sender_type: 'admin', // Or student? "only for student". Admin sending to student.
          created_at: now,
          updated_at: now,
          seen: false
        });

        await oldChatDoc.ref.update({
          last_message: 'Request transferred',
          last_message_type: 'request_transferred',
          last_message_at: now,
          updated_at: now
        });
      }
    }

    // 4. Send Notification to Student
    await adminDb.collection('notifications').add({
      title: 'Request Transferred',
      body: 'Your request was transferred to another tutor.',
      type: 'NEWMESSAGE',
      userType: 'STUDENT',
      requestId: requestId,
      roomId: finalNewChatId,
      studentId: studentId,
      requestType: requestData?.assistance_type || requestData?.request_type || 'ONLINE',
      seen: false,
      createdAt: now,
      updatedAt: now
    });
  }
}

async function assignStudent(requestId: string, studentId: string, studentPrice: string) {
  const updateData = {
    student_id: studentId,
    student_price: studentPrice,
    updated_at: new Date()
  };
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
}

async function setTutorPrice(requestId: string, tutorPrice: string) {
  const updateData: any = {
    tutor_price: tutorPrice,
    updated_at: new Date(),
    had_fixed_price_before_payment: true // Flag when tutor price is set
  };
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
}

async function setStudentPrice(requestId: string, studentPrice: string) {
  const updateData: any = {
    student_price: studentPrice,
    updated_at: new Date(),
    had_fixed_price_before_payment: true // Flag when student price is set
  };
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
}

async function setMinPrice(requestId: string, minPrice: string) {
  const updateData: any = {
    min_price: minPrice || null,
    updated_at: new Date(),
    had_fixed_price_before_payment: true // Flag when min price is set
  };
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
}

async function cancelRequest(requestId: string, reason: string) {
  const updateData = {
    request_status: 'cancelled',
    cancelled: '1',
    cancel_reason: reason,
    updated_at: new Date()
  };
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
}

async function completeRequest(requestId: string, feedback?: string) {
  const updateData: any = {
    request_status: 'completed',
    completed: '1',
    accepted: '1',
    updated_at: new Date()
  };
  
  if (feedback) {
    updateData.feedback = feedback;
  }
  
  await adminDb.collection('requests').doc(requestId).update(updateData);
}
