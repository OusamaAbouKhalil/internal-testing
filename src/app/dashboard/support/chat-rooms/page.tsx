'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ChatRoomDialog } from '@/components/chat-room-dialog';
import {
  MessageCircle,
  User,
  GraduationCap,
  AlertCircle,
  ArrowLeft,
  Clock
} from 'lucide-react';
import { format } from 'date-fns';

interface ChatRoom {
  id: string;
  student_id: string;
  tutor_id: string;
  created_at: any;
  updated_at: any;
  latestMessage?: {
    id: string;
    message: string;
    message_type: string;
    created_at: any;
  };
  messageCount?: number;
  unread_count_student?: number;
  unread_count_tutor?: number;
  student?: {
    id: string;
    full_name?: string;
    nickname?: string;
    email?: string;
  };
  tutor?: {
    id: string;
    full_name?: string;
    nickname?: string;
    email?: string;
  };
}

export default function ChatRoomsPage() {
  const router = useRouter();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState<any>(null);
  const [selectedRoom, setSelectedRoom] = useState<ChatRoom | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);

  useEffect(() => {
    fetchRooms();
  }, []);

  const fetchRooms = async () => {
    try {
      setLoading(true);
      setError(null);
      console.log('🔍 Fetching chat rooms...');
      const response = await fetch('/api/support/rooms-without-request');
      const data = await response.json();

      console.log('📊 API Response:', data);
      
      if (data.success) {
        console.log(`✅ Found ${data.rooms?.length || 0} rooms`);
        if (data.debug) {
          console.log('🔍 Debug info:', data.debug);
          setDebugInfo(data.debug);
        }
        setRooms(data.rooms || []);
      } else {
        console.error('❌ API Error:', data.error);
        setError(data.error || 'Failed to load chat rooms');
      }
    } catch (err) {
      console.error('❌ Error fetching rooms:', err);
      setError('Failed to load chat rooms');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return 'N/A';
    try {
      let date: Date;
      if (timestamp?.toDate) {
        date = timestamp.toDate();
      } else if (timestamp?._seconds) {
        date = new Date(timestamp._seconds * 1000);
      } else {
        date = new Date(timestamp);
      }
      if (isNaN(date.getTime())) return 'Invalid date';
      return format(date, 'MMM dd, yyyy HH:mm');
    } catch {
      return 'Invalid date';
    }
  };

  const handleRoomClick = (room: ChatRoom) => {
    setSelectedRoom(room);
    setIsChatOpen(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            className="h-8 w-8 p-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-3xl font-bold">Tutor-Student Chats</h1>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {debugInfo && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Debug Information</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm space-y-1">
              <div>Total rooms in database: {debugInfo.totalRooms}</div>
              <div>Skipped (with request_id): {debugInfo.skippedNoRequestId}</div>
              <div>Skipped (without student/tutor): {debugInfo.skippedNoStudentOrTutor}</div>
              <div>Skipped (without messages): {debugInfo.skippedNoMessages}</div>
              <div className="font-semibold">Valid rooms found: {rooms.length}</div>
            </div>
          </CardContent>
        </Card>
      )}

      {rooms.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <MessageCircle className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <p className="text-muted-foreground">No chat rooms found</p>
            <p className="text-sm text-muted-foreground mt-2">
              Tutor-student chat rooms without request_id and with messages will appear here
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {rooms.map((room) => {
            const studentName = room.student?.nickname || room.student?.full_name || `Student ${room.student_id?.slice(0, 8)}`;
            const tutorName = room.tutor?.nickname || room.tutor?.full_name || `Tutor ${room.tutor_id?.slice(0, 8)}`;
            const studentEmail = room.student?.email || 'N/A';
            const tutorEmail = room.tutor?.email || 'N/A';
            const totalUnread = (room.unread_count_student || 0) + (room.unread_count_tutor || 0);

            return (
              <Card
                key={room.id}
                className="hover:shadow-md transition-all cursor-pointer"
                onClick={() => handleRoomClick(room)}
              >
                <CardHeader className="pb-3">
                  <div className="flex justify-between items-start gap-2">
                    <CardTitle className="text-lg line-clamp-2 min-w-0 flex-1">
                      {studentName} ↔ {tutorName}
                    </CardTitle>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <User className="h-4 w-4 text-blue-600" />
                      <GraduationCap className="h-4 w-4 text-green-600" />
                    </div>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Badge variant="outline" className="text-xs">
                      Tutor-Student Chat
                    </Badge>
                    {totalUnread > 0 && (
                      <Badge variant="destructive" className="text-xs">
                        {totalUnread} unread
                      </Badge>
                    )}
                    {room.messageCount !== undefined && (
                      <Badge variant="outline" className="text-xs">
                        {room.messageCount} message{room.messageCount !== 1 ? 's' : ''}
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm gap-2">
                      <span className="text-muted-foreground flex-shrink-0">Student:</span>
                      <span className="font-medium text-right break-all">{studentEmail}</span>
                    </div>
                    <div className="flex justify-between text-sm gap-2">
                      <span className="text-muted-foreground flex-shrink-0">Tutor:</span>
                      <span className="font-medium text-right break-all">{tutorEmail}</span>
                    </div>
                    {room.latestMessage && (
                      <>
                        <div className="flex justify-between text-sm gap-2">
                          <span className="text-muted-foreground flex-shrink-0">Last Message:</span>
                          <span className="font-medium text-right line-clamp-2">
                            {room.latestMessage.message_type === 'text'
                              ? room.latestMessage.message
                              : `[${room.latestMessage.message_type}]`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          <span>{formatDate(room.latestMessage.created_at)}</span>
                        </div>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Chat Dialog */}
      {selectedRoom && (() => {
        const studentName = selectedRoom.student?.nickname || selectedRoom.student?.full_name || `Student ${selectedRoom.student_id?.slice(0, 8)}`;
        const tutorName = selectedRoom.tutor?.nickname || selectedRoom.tutor?.full_name || `Tutor ${selectedRoom.tutor_id?.slice(0, 8)}`;
        return (
          <ChatRoomDialog
            isOpen={isChatOpen}
            onClose={() => {
              setIsChatOpen(false);
              setSelectedRoom(null);
            }}
            chatId={selectedRoom.id}
            chatTitle={`${studentName} ↔ ${tutorName}`}
            studentInfo={selectedRoom.student ? {
              email: selectedRoom.student.email || 'N/A',
              nickname: selectedRoom.student.nickname || selectedRoom.student.full_name || 'Student'
            } : undefined}
            tutorInfo={selectedRoom.tutor ? {
              email: selectedRoom.tutor.email || 'N/A',
              nickname: selectedRoom.tutor.nickname || selectedRoom.tutor.full_name || 'Tutor'
            } : undefined}
          />
        );
      })()}
    </div>
  );
}

