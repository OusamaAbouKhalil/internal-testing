import { NextRequest, NextResponse } from 'next/server';
import { getAlgoliaClient, getTutorsIndexName } from '@/config/algolia';
import { adminDb } from '@/config/firebase-admin';

type SearchBody = {
  query?: string;
  email?: string;
  nickname?: string;
  phone?: string;
  whatsapp_phone?: string;
  page?: number; // 1-based
  perPage?: number;
  filters?: {
    verified?: boolean;
    cancelled?: boolean;
    deleted?: boolean;
    sign_in_method?: 'manual' | 'facebook' | 'google' | 'apple';
    country?: string;
    nationality?: string;
    gender?: string;
    has_requests?: boolean;
  };
};

export async function POST(request: Request) {
  const body = (await request.json()) as SearchBody;
  const page = Math.max(1, body.page || 1);
  const perPage = Math.max(1, Math.min(100, body.perPage || 10));
  
  // Check if we should skip Algolia and use Firestore directly (useful for testing)
  const skipAlgolia = process.env.SKIP_ALGOLIA === 'true' || process.env.NEXT_PUBLIC_SKIP_ALGOLIA === 'true';
  
  if (skipAlgolia) {
    console.log('[Tutors Search] Skipping Algolia, using Firestore directly...');
    try {
      return await fallbackToFirestore(body, page, perPage);
    } catch (fallbackErr: any) {
      console.error('Firestore fallback error:', fallbackErr);
      return NextResponse.json({ success: false, error: fallbackErr?.message || 'Search failed' }, { status: 500 });
    }
  }
  
  try {

    // Combine all search queries (search, email, nickname, phone, whatsapp_phone) into one query
    const searchQueries: string[] = [];
    if (body.query) searchQueries.push(body.query);
    if (body.email) searchQueries.push(body.email);
    if (body.nickname) searchQueries.push(body.nickname);
    if (body.phone) searchQueries.push(body.phone);
    if (body.whatsapp_phone) searchQueries.push(body.whatsapp_phone);
    const combinedQuery = searchQueries.join(' ');

    const filtersParts: string[] = [];

    const f = body.filters || {};

    if (f.verified !== undefined) {
      filtersParts.push(`verified:"${f.verified ? '2' : '0'}"`);
      if(!f.verified) {
        filtersParts.push(`cancelled:"0"`);
        filtersParts.push(`is_deleted:"-1"`);
      }
    }
    if (f.cancelled !== undefined) {
      filtersParts.push(`cancelled:"${f.cancelled ? '1' : '0'}"`);
    }
    if (f.deleted === true) {
      filtersParts.push(`cancelled:"0"`);
      filtersParts.push(`is_deleted:1`);
    }
    
    if (f.country) {
      filtersParts.push(`country:"${f.country}"`);
    }
    if (f.nationality) {
      filtersParts.push(`nationality:"${f.nationality}"`);
    }
    if (f.gender) {
      filtersParts.push(`gender:"${f.gender}"`);
    }
    const filtersString = filtersParts.join(' AND ');
    console.log('filtersString:', filtersString);
    
    const client = getAlgoliaClient();
    const indexName = getTutorsIndexName();
    const res = await client.searchSingleIndex({
      indexName,
      searchParams: {
        query: combinedQuery || '',
        page: page - 1, // Algolia pages are 0-based
        hitsPerPage: perPage,
        filters: filtersString || undefined,
        attributesToRetrieve: [
          'objectID',
          'id',
          'full_name',
          'nickname',
          'email',
          'phone',
          'phone_country_code',
          'whatsapp_phone',
          'whatsapp_country_code',
          'created_at',
          'updated_at',
          'deleted_at',
          'verified',
          'cancelled',
          'facebook_id',
          'google_id',
          'apple_id',
          'nationality',
          'country',
          'city',
          'major',
          'languages',
          'subjects',
          'skills',
          'experience_years',
          'rating',
          'gender',
          'send_notifications',
          'bio',
          'profile_image',
          'degree',
          'university',
          'date_of_birth',
          'majorId',
          'major',
          'id_file_link',
          'certification_file_link',
        ],
      },
    });

    // Sort hits by created_at descending (newest first) since Algolia ranking may not handle this
    const sortedHits = [...res.hits].sort((a: any, b: any) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeB - timeA; // Descending order
    });

    // Fallback to Firestore if Algolia index is empty
    if (res.nbHits === 0) {
      console.log('[Tutors Search] Algolia index is empty (0 results), falling back to Firestore...');
      try {
        return await fallbackToFirestore(body, page, perPage);
      } catch (fallbackErr: any) {
        console.error('[Tutors Search] Firestore fallback error:', fallbackErr);
        // Return empty results instead of error if both fail
        return NextResponse.json({
          success: true,
          hits: [],
          total: 0,
          page: 1,
          totalPages: 0,
          perPage,
        });
      }
    }

    return NextResponse.json({
      success: true,
      hits: sortedHits,
      total: res.nbHits,
      page: res.page !== undefined ? res.page + 1 : 1,
      totalPages: res.nbPages,
      perPage,
    });
  } catch (err: any) {
    console.error('[Tutors Search] Algolia error:', err);
    console.log('[Tutors Search] Algolia error, falling back to Firestore...');
    try {
      return await fallbackToFirestore(body, page, perPage);
    } catch (fallbackErr: any) {
      console.error('[Tutors Search] Firestore fallback error:', fallbackErr);
      // Return empty results instead of error if both fail
      return NextResponse.json({
        success: true,
        hits: [],
        total: 0,
        page: 1,
        totalPages: 0,
        perPage,
      });
    }
  }
}

// Fallback function to query Firestore directly
async function fallbackToFirestore(
  body: SearchBody,
  page: number,
  perPage: number
) {
  try {
    console.log('[Tutors Search] Firestore fallback - Query params:', {
      query: body.query,
      filters: body.filters,
      page,
      perPage,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    });
    
    const f = body.filters || {};
    let query = adminDb.collection('tutors').orderBy('created_at', 'desc');

    // Apply Firestore filters
    if (f.verified !== undefined) {
      query = query.where('verified', '==', f.verified ? '2' : '0');
    }
    if (f.cancelled !== undefined) {
      query = query.where('cancelled', '==', f.cancelled ? '1' : '0');
    }
    if (f.deleted === true) {
      query = query.where('deleted_at', '!=', null);
    } else if (f.deleted === false) {
      query = query.where('deleted_at', '==', null);
    }
    if (f.country) {
      query = query.where('country', '==', f.country);
    }
    if (f.nationality) {
      query = query.where('nationality', '==', f.nationality);
    }
    if (f.gender) {
      query = query.where('gender', '==', f.gender);
    }

    query = query.limit(perPage + 1);

    console.log('[Tutors Search] Firestore fallback - Executing query...');
    const snapshot = await query.get();
    const docs = snapshot.docs;
    console.log('[Tutors Search] Firestore fallback - Retrieved documents:', docs.length);
    const hasNextPage = docs.length > perPage;
    const tutorDocs = hasNextPage ? docs.slice(0, perPage) : docs;

    let tutors = tutorDocs.map((doc: any) => {
      const data = doc.data();
      return {
        objectID: doc.id,
        id: doc.id,
        ...data,
        // Convert Firestore timestamps to ISO strings
        created_at: data.created_at?.toDate?.()?.toISOString() || data.created_at,
        updated_at: data.updated_at?.toDate?.()?.toISOString() || data.updated_at,
        deleted_at: data.deleted_at?.toDate?.()?.toISOString() || data.deleted_at,
      };
    });

    // Apply text search if query is provided
    if (body.query || body.email || body.nickname || body.phone || body.whatsapp_phone) {
      const searchTerms = [
        body.query,
        body.email,
        body.nickname,
        body.phone,
        body.whatsapp_phone,
      ].filter(Boolean).map(term => term!.toLowerCase());

      tutors = tutors.filter((tutor: any) => {
        const fullName = (tutor.full_name || '').toLowerCase();
        const email = (tutor.email || '').toLowerCase();
        const nickname = (tutor.nickname || '').toLowerCase();
        const phone = (tutor.phone || '').toLowerCase();
        const whatsapp = (tutor.whatsapp_phone || '').toLowerCase();

        return searchTerms.some(term =>
          fullName.includes(term) ||
          email.includes(term) ||
          nickname.includes(term) ||
          phone.includes(term) ||
          whatsapp.includes(term)
        );
      });
    }

    // Get total count
    const totalSnapshot = await adminDb.collection('tutors').count().get();
    const total = totalSnapshot.data().count || tutors.length;

    console.log('[Tutors Search] Firestore fallback:', {
      hitsCount: tutors.length,
      total,
      page,
      totalPages: Math.ceil(total / perPage),
    });

    return NextResponse.json({
      success: true,
      hits: tutors,
      total,
      page,
      totalPages: Math.ceil(total / perPage),
      perPage,
    });
  } catch (err: any) {
    console.error('Firestore fallback error:', err);
    throw err;
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const email = searchParams.get('email');

    if (!email) {
      return NextResponse.json(
        { success: false, error: 'Email parameter is required' },
        { status: 400 }
      );
    }

    // Search for tutors by email
    const tutorsQuery = await adminDb
      .collection('tutors')
      .where('email', '>=', email)
      .where('email', '<=', email + '\uf8ff')
      .where('deleted_at', '==', null)
      .limit(10)
      .get();

    const tutors = tutorsQuery.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return NextResponse.json({
      success: true,
      tutors
    });

  } catch (error) {
    console.error('❌ Tutor search error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to search tutors' 
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const email = searchParams.get('email');

    if (!email) {
      return NextResponse.json(
        { success: false, error: 'Email parameter is required' },
        { status: 400 }
      );
    }

    // Search for tutors by email
    const tutorsQuery = await adminDb
      .collection('tutors')
      .where('email', '>=', email)
      .where('email', '<=', email + '\uf8ff')
      .where('deleted_at', '==', null)
      .limit(10)
      .get();

    const tutors = tutorsQuery.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return NextResponse.json({
      success: true,
      tutors
    });

  } catch (error) {
    console.error('❌ Tutor search error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to search tutors' 
      },
      { status: 500 }
    );
  }
}
