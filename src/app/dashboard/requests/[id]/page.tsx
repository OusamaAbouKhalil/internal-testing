'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useRequestManagementStore } from '@/stores/request-management-store';
import { Request } from '@/types/request';
import { getRequestTypeLabel } from '@/types/request';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ChatDialog } from '@/components/chat-dialog';
import { 
  ArrowLeft,
  MessageCircle,
  AlertCircle,
  User,
  GraduationCap
} from 'lucide-react';
import { RequestDetails } from '@/components/request-details';
import { StatusManagement } from '@/components/status-management';
import { AssignmentManagement } from '@/components/assignment-management';
import { TutorOffersManagement } from '@/components/tutor-offers-management';

export default function RequestDetailPage() {
  const params = useParams();
  const router = useRouter();
  const requestId = params.id as string;
  
  const {
    loading,
    error,
    changeRequestStatus,
    assignTutor,
    transferRequest,
    updateRequest,
    setTutorPrice,
    setStudentPrice,
    setMinPrice,
    fetchTutorOffers,
    tutorOffers
  } = useRequestManagementStore();

  const [request, setRequest] = useState<Request | null>(null);
  const [requestLoading, setRequestLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState('details');
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [studentInfo, setStudentInfo] = useState<{ email: string; nickname: string } | null>(null);
  const [tutorInfo, setTutorInfo] = useState<{ email: string; nickname: string } | null>(null);
  const [loadingUserInfo, setLoadingUserInfo] = useState(false);

  // Fetch the specific request directly by ID
  useEffect(() => {
    if (!requestId) return;

    const fetchRequest = async () => {
      setRequestLoading(true);
      try {
        const response = await fetch(`/api/requests/${requestId}`);
        const data = await response.json();
        
        if (response.ok && data.request) {
          // Convert Firestore timestamps if needed
          const convertedRequest = {
            ...data.request,
            created_at: data.request.created_at?._seconds 
              ? new Date(data.request.created_at._seconds * 1000).toISOString()
              : data.request.created_at,
            updated_at: data.request.updated_at?._seconds
              ? new Date(data.request.updated_at._seconds * 1000).toISOString()
              : data.request.updated_at,
          };
          setRequest(convertedRequest as Request);
        } else {
          setRequest(null);
        }
      } catch (error) {
        console.error('Error fetching request:', error);
        setRequest(null);
      } finally {
        setRequestLoading(false);
      }
    };

    fetchRequest();
  }, [requestId]);

  // Load user information when request is found
  useEffect(() => {
    if (request && !studentInfo && !tutorInfo && !loadingUserInfo) {
      setLoadingUserInfo(true);
      
      const fetchUserInfo = async () => {
        try {
          const promises = [];
          
          if (request.student_id) {
            promises.push(
              fetch(`/api/students/${request.student_id}`)
                .then(res => res.json())
                .then(data => data.success ? data.student : null)
            );
          } else {
            promises.push(Promise.resolve(null));
          }
          
          if (request.tutor_id) {
            promises.push(
              fetch(`/api/tutors/${request.tutor_id}`)
                .then(res => res.json())
                .then(data => data.success ? data.tutor : null)
            );
          } else {
            promises.push(Promise.resolve(null));
          }
          
          const [student, tutor] = await Promise.all(promises);
          
          if (student) {
            setStudentInfo({
              email: student.email || 'N/A',
              nickname: student.nickname || 'N/A'
            });
          }
          
          if (tutor) {
            setTutorInfo({
              email: tutor.email || 'N/A',
              nickname: tutor.nickname || 'N/A'
            });
          }
        } catch (error) {
          console.error('Error fetching user info:', error);
        } finally {
          setLoadingUserInfo(false);
        }
      };
      
      fetchUserInfo();
    }
  }, [request, studentInfo, tutorInfo, loadingUserInfo]);

  // Load tutor offers when component mounts
  useEffect(() => {
    if (request) {
      fetchTutorOffers(request.id);
    }
  }, [request, fetchTutorOffers]);

  // Refresh the current request after any changes
  const refreshRequest = async () => {
    if (!requestId) return;
    
    try {
      const response = await fetch(`/api/requests/${requestId}`);
      const data = await response.json();
      
      if (response.ok && data.request) {
        // Convert Firestore timestamps if needed
        const convertedRequest = {
          ...data.request,
          created_at: data.request.created_at?._seconds 
            ? new Date(data.request.created_at._seconds * 1000).toISOString()
            : data.request.created_at,
          updated_at: data.request.updated_at?._seconds
            ? new Date(data.request.updated_at._seconds * 1000).toISOString()
            : data.request.updated_at,
        };
        setRequest(convertedRequest as Request);
      }
    } catch (error) {
      console.error('Error refreshing request:', error);
    }
  };

  const handleStatusChange = async (status: string, reason?: string) => {
    if (!request) return;
    
    try {
      await changeRequestStatus(request.id, status, reason);
      // Refresh only this specific request
      await refreshRequest();
    } catch (error) {
      console.error('Error changing status:', error);
    }
  };

  const handleAssignTutor = async (tutorId: string, tutorPrice: string, studentPrice?: string, minPrice?: string) => {
    if (!request) return;
    
    try {
      await assignTutor(request.id, tutorId, tutorPrice, studentPrice, minPrice);
      // Refresh only this specific request
      await refreshRequest();
    } catch (error) {
      console.error('Error assigning tutor:', error);
    }
  };

  const handleTransferRequest = async (tutorId: string, tutorNickname: string, tutorPrice: string, studentPrice?: string) => {
    if (!request) return;
    
    try {
      // 1. Update prices first so transfer logic picks them up from DB
      const updates: any = {};
      if (tutorPrice && tutorPrice !== request.tutor_price) updates.tutor_price = tutorPrice;
      if (studentPrice && studentPrice !== request.student_price) updates.student_price = studentPrice;
      
      if (Object.keys(updates).length > 0) {
          await updateRequest(request.id, updates);
      }
      
      // 2. Perform Transfer
      await transferRequest(request.id, tutorId, tutorNickname);
      
      // 3. Refresh
      await refreshRequest();
    } catch (error) {
      console.error('Error transferring request:', error);
    }
  };

  const handleSetMinPrice = async (minPrice: string) => {
    if (!request) return;
    
    try {
      await setMinPrice(request.id, minPrice);
      // Refresh only this specific request
      await refreshRequest();
    } catch (error) {
      console.error('Error setting minimum price:', error);
    }
  };

  const getRequestStatusColor = (status: string): string => {
    switch (status?.toLowerCase()) {
      case 'new':
      case 'pending':
        return 'bg-muted text-foreground';
      case 'pending_payment':
        return 'bg-blue-100 text-blue-800';
      case 'ongoing':
        return 'bg-purple-100 text-purple-800';
      case 'tutor_completed':
        return 'bg-cyan-100 text-cyan-800';
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-muted text-foreground';
    }
  };

  const getRequestStatusLabel = (status: string): string => {
    switch (status?.toLowerCase()) {
      case 'new':
        return 'Waiting for Bids';
      case 'pending':
        return 'Waiting for Bids';
      case 'pending_payment':
        return 'Pending Payment';
      case 'ongoing':
        return 'Ongoing';
      case 'tutor_completed':
        return 'Tutor Completed';
      case 'completed':
        return 'Completed';
      case 'cancelled':
        return 'Cancelled';
      default:
        return status;
    }
  };

  if (requestLoading && !request) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="space-y-6">
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>Request not found</AlertDescription>
        </Alert>
        <Button onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Go Back
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <div>
            <h1 className="text-3xl font-bold">{request.label}</h1>
            <div className="flex items-center gap-2 mt-2">
              <Badge variant="outline" className="text-xs">
                {getRequestTypeLabel(request.assistance_type)}
              </Badge>
              <Badge className={`text-xs ${getRequestStatusColor(request.request_status)}`}>
                {getRequestStatusLabel(request.request_status)}
              </Badge>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {/* User Info Display */}
          {loadingUserInfo ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoadingSpinner size="sm" />
              Loading user info...
            </div>
          ) : (
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              {studentInfo && (
                <div className="flex items-center gap-1">
                  <User className="h-4 w-4" />
                  <span>Student: {studentInfo.nickname}</span>
                </div>
              )}
              {tutorInfo && (
                <div className="flex items-center gap-1">
                  <GraduationCap className="h-4 w-4" />
                  <span>Tutor: {tutorInfo.nickname}</span>
                </div>
              )}
            </div>
          )}
          
          <Button onClick={() => setIsChatOpen(true)}>
            <MessageCircle className="h-4 w-4 mr-2" />
            Open Chat
          </Button>
        </div>
      </div>

      {/* Main Content */}
      <Card>
        <CardContent className="p-6">
            {/* Compute status helper */}
            {(() => {
              const isOngoing = request.request_status?.toLowerCase() === 'ongoing';
              
              return (
                <Tabs value={selectedTab} onValueChange={setSelectedTab}>
                  <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="details">Details</TabsTrigger>
                    <TabsTrigger value="status">Status</TabsTrigger>
                    {isOngoing ? (
                      <TabsTrigger value="transfer">Transfer Tutor</TabsTrigger>
                    ) : (
                      <TabsTrigger value="assignment">Assignment</TabsTrigger>
                    )}
                    <TabsTrigger value="offers">Tutor Offers</TabsTrigger>
                  </TabsList>
                  
                  <TabsContent value="details" className="space-y-4 mt-6">
                    <RequestDetails request={request} />
                  </TabsContent>
                  
                  <TabsContent value="status" className="space-y-4 mt-6">
                    <StatusManagement 
                      request={request} 
                      onStatusChange={handleStatusChange}
                      loading={loading}
                    />
                  </TabsContent>
                  
                  {isOngoing ? (
                    <TabsContent value="transfer" className="space-y-4 mt-6">
                      <AssignmentManagement 
                        request={request}
                        onAssignTutor={handleAssignTutor}
                        onTransferRequest={handleTransferRequest}
                        onSetMinPrice={handleSetMinPrice}
                        loading={loading}
                        isTransferMode={true}
                      />
                    </TabsContent>
                  ) : (
                    <TabsContent value="assignment" className="space-y-4 mt-6">
                      <AssignmentManagement 
                        request={request}
                        onAssignTutor={handleAssignTutor}
                        onTransferRequest={handleTransferRequest}
                        onSetMinPrice={handleSetMinPrice}
                        loading={loading}
                        isTransferMode={false}
                      />
                    </TabsContent>
                  )}
                  
                  <TabsContent value="offers" className="space-y-4 mt-6">
                    <TutorOffersManagement 
                      request={request}
                      offers={tutorOffers}
                      loading={loading}
                    />
                  </TabsContent>
                </Tabs>
              );
            })()}
          </CardContent>
        </Card>

      {/* Chat Dialog */}
      <ChatDialog
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        requestId={request.id}
        requestTitle={request.label}
        studentInfo={studentInfo || undefined}
        tutorInfo={tutorInfo || undefined}
      />
    </div>
  );
}
