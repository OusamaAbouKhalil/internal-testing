import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/config/firebase-admin';
import admin from 'firebase-admin';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; offerId: string }> }
) {
  try {
    const { id, offerId } = await params;
    const requestId = id;
    const tutorId = offerId; // offerId is the tutor's Firebase ID
    
    const body = await request.json();
    const { agreedPrice } = body;
    
    if (typeof agreedPrice !== 'number' || agreedPrice < 0) {
      return NextResponse.json(
        { error: 'Invalid agreed price. Must be a non-negative number.' },
        { status: 400 }
      );
    }
    
    // Update the tutor offer document with agreed_price
    const offerRef = adminDb
      .collection('requests')
      .doc(requestId)
      .collection('tutor_offers')
      .doc(tutorId);
    
    const offerDoc = await offerRef.get();
    
    if (!offerDoc.exists) {
      return NextResponse.json(
        { error: 'Tutor offer not found' },
        { status: 404 }
      );
    }
    
    const offerData = offerDoc.data();
    const offerStatus = offerData?.status?.toLowerCase();
    
    // Only allow updating agreed price for accepted bids
    if (offerStatus !== 'accepted') {
      return NextResponse.json(
        { error: 'Can only set agreed price for accepted tutor bids' },
        { status: 400 }
      );
    }
    
    // Update the agreed_price field in the tutor offer
    await offerRef.update({
      agreed_price: agreedPrice,
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
    });
    
    // Update the request document to set a flag indicating agreed price exists
    const requestRef = adminDb.collection('requests').doc(requestId);
    await requestRef.update({
      has_agreed_price: true,
      agreed_price_tutor_id: tutorId,
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
    });
    
    console.log(`✅ Updated agreed_price to ${agreedPrice} for tutor ${tutorId} in request ${requestId}`);
    
    return NextResponse.json({
      success: true,
      message: 'Agreed price updated successfully',
      agreedPrice: agreedPrice,
    });
  } catch (error: any) {
    console.error('Error updating agreed price:', error);
    return NextResponse.json(
      { error: 'Failed to update agreed price', details: error.message },
      { status: 500 }
    );
  }
}

