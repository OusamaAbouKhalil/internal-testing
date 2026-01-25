'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Send,
  Edit2,
  Check,
  X,
  MessageCircle,
  User,
  GraduationCap,
  AlertCircle,
  ChevronUp,
  Trash2
} from 'lucide-react';
import { format } from 'date-fns';
import { getImageUrl } from '@/lib/file-upload';
import { db } from '@/config/firebase';
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';

enum MessageType {
  TEXT = 'text',
  VOICE = 'voice',
  IMAGE = 'image',
  FILE = 'file',
  REQUESTCREATED = 'requestcreated',
  BIDINVITE = 'bidinvite',
  BIDINVITEREJECTED = 'bidinviterejected',
  TUTORBID = 'tutorbid',
  TUTOREDITBID = 'tutoreditbid',
  STUDENTREJECT = 'studentreject',
  REQUESTTAKEN = 'requesttaken',
  STUDENTCHANGEMIND = 'studentchangemind',
  STUDENTACCEPT = 'studentaccept',
  STUDENTPAID = 'studentpaid',
  STUDENTONGOING = 'studentongoing',
  TUTORCOMPLETE = 'tutorcomplete',
  STUDENTACCEPTCOMPLETE = 'studentacceptcomplete',
  STUDENTREJECTCOMPLETE = 'studentrejectcomplete',
  STUDENTCANCELREQUEST = 'studentcancelrequest',
  TUTORDECLINEACCEPTED = 'tutordeclineaccepted',
  ZOOMCREATED = 'zoomcreated',
  ZOOMREADY = 'zoomready',
}

interface ChatMessage {
  id: string;
  message: string;
  message_type: string;
  sender_type: 'student' | 'tutor' | 'admin';
  sender_id: string;
  created_at: any;
  updated_at: any;
  seen: boolean;
  edited?: boolean;
  edited_by?: string;
}

interface ChatRoomDialogProps {
  isOpen: boolean;
  onClose: () => void;
  chatId: string;
  chatTitle: string;
  studentInfo?: { email: string; nickname: string };
  tutorInfo?: { email: string; nickname: string };
}

export function ChatRoomDialog({
  isOpen,
  onClose,
  chatId,
  chatTitle,
  studentInfo,
  tutorInfo
}: ChatRoomDialogProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editingMessage, setEditingMessage] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);
  const [lastLoadedMessageId, setLastLoadedMessageId] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [maxRetries] = useState(3);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);

  // 🔹 Load messages (API fallback) with retry mechanism
  const loadMessages = useCallback(async (lastMessageId?: string, isInitialLoad = false, attempt = 1) => {
    let success = false;
    
    try {
      if (lastMessageId) setLoadingMore(true);
      else setLoading(true);

      const params = new URLSearchParams();
      if (lastMessageId) params.append('lastMessageId', lastMessageId);

      const url = `/api/support/chat-rooms/${chatId}${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const data = await response.json();

      if (data.success) {
        success = true;
        
        if (lastMessageId) {
          // Load older messages - prepend to existing messages
          setMessages(prev => [...data.messages, ...prev]);
          setLastLoadedMessageId(data.messages.length > 0 ? data.messages[0].id : null);
        } else {
          // Initial load - replace messages
          setMessages(data.messages);
          setLastLoadedMessageId(data.messages.length > 0 ? data.messages[data.messages.length - 1].id : null);
        }
        setHasMore(data.hasMore);
        setError(null);
        setRetryCount(0);
        
        // Mark as initialized after first successful load
        if (isInitialLoad) {
          setIsInitialized(true);
        }
      } else {
        const errorMsg = data.error || 'Failed to load messages';
        setError(errorMsg);
        
        // Retry logic for initial loads
        if (isInitialLoad && attempt < maxRetries) {
          console.log(`Retrying load messages (attempt ${attempt + 1}/${maxRetries})`);
          setTimeout(() => {
            setRetryCount(attempt);
            loadMessages(lastMessageId, isInitialLoad, attempt + 1);
          }, 1000 * attempt);
        }
      }
    } catch (err) {
      console.error('Load messages error:', err);
      const errorMsg = err instanceof Error ? err.message : 'Failed to load messages';
      setError(errorMsg);
      
      // Retry logic for network errors
      if (isInitialLoad && attempt < maxRetries) {
        console.log(`Retrying load messages due to network error (attempt ${attempt + 1}/${maxRetries})`);
        setTimeout(() => {
          setRetryCount(attempt);
          loadMessages(lastMessageId, isInitialLoad, attempt + 1);
        }, 1000 * attempt);
      }
    } finally {
      if (success || attempt >= maxRetries || !isInitialLoad) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [chatId, maxRetries]);

  // 🔹 Load more (pagination)
  const loadMoreMessages = useCallback(() => {
    if (hasMore && !loadingMore && messages.length > 0) {
      const oldest = messages[0];
      loadMessages(oldest.id);
    }
  }, [hasMore, loadingMore, messages, loadMessages]);

  // 🔹 Send message
  const sendMessage = async () => {
    if (!newMessage.trim() || sending) return;

    try {
      setSending(true);
      const response = await fetch(`/api/support/chat-rooms/${chatId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: newMessage.trim(),
          messageType: 'text'
        }),
      });
      const data = await response.json();

      if (data.success) {
        setNewMessage('');
        scrollToBottom();
      } else setError(data.error || 'Failed to send message');
    } catch (err) {
      console.error(err);
      setError('Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleScroll = useCallback(() => {
    if (messagesContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
      setIsAtBottom(scrollHeight - scrollTop - clientHeight < 100);
    }
  }, []);

  // ✅ Initialize when dialog opens
  useEffect(() => {
    if (!isOpen) {
      // Reset state when dialog closes
      setIsInitialized(false);
      setMessages([]);
      setHasMore(true);
      setLastLoadedMessageId(null);
      setError(null);
      return;
    }

    const initializeChat = async () => {
      try {
        setLoading(true);
        await loadMessages(undefined, true);
      } catch (error) {
        console.error('Failed to initialize chat:', error);
        setError('Failed to load chat');
      }
    };

    initializeChat();
  }, [isOpen, loadMessages]);

  // ✅ Setup realtime listener for new messages
  useEffect(() => {
    if (!isOpen || !chatId || !isInitialized) return;

    const messagesRef = collection(db, 'request_chats', chatId, 'messages');
    const q = query(messagesRef, orderBy('created_at', 'desc'), limit(10));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newMessages = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
      })) as ChatMessage[];
      
      // Only update if these are truly new messages
      setMessages(prev => {
        const existingIds = new Set(prev.map(m => m.id));
        const trulyNewMessages = newMessages.filter(msg => !existingIds.has(msg.id));
        
        if (trulyNewMessages.length > 0) {
          const combined = [...prev, ...trulyNewMessages];
          return combined.sort((a, b) => {
            const aTime = a.created_at?.toDate ? a.created_at.toDate() : new Date(a.created_at);
            const bTime = b.created_at?.toDate ? b.created_at.toDate() : new Date(b.created_at);
            return aTime.getTime() - bTime.getTime();
          });
        }
        
        return prev;
      });
    }, (err) => {
      console.error('Realtime listener error:', err);
      setError('Failed to listen for new messages');
    });

    return () => unsubscribe();
  }, [chatId, isOpen, isInitialized]);

  // ✅ Auto scroll on new messages
  useEffect(() => {
    if (isAtBottom) scrollToBottom();
  }, [messages, isAtBottom]);

  const formatMessageTime = (timestamp: any) => {
    try {
      let date: Date;
      if (timestamp?.toDate) date = timestamp.toDate();
      else if (timestamp?._seconds) date = new Date(timestamp._seconds * 1000);
      else date = new Date(timestamp);
      return isNaN(date.getTime()) ? 'Invalid date' : format(date, 'MMM dd, HH:mm');
    } catch {
      return 'Invalid date';
    }
  };

  const getSenderInfo = (msg: ChatMessage) => {
    switch (msg.sender_type) {
      case 'student':
        return { 
          name: studentInfo?.nickname || 'Student', 
          icon: <User className="h-4 w-4" />, 
          color: 'bg-blue-100 text-blue-800' 
        };
      case 'tutor':
        return { 
          name: tutorInfo?.nickname || 'Tutor', 
          icon: <GraduationCap className="h-4 w-4" />, 
          color: 'bg-green-100 text-green-800' 
        };
      case 'admin':
        return { name: 'Admin', icon: <MessageCircle className="h-4 w-4" />, color: 'bg-purple-100 text-purple-800' };
      default:
        return { name: 'Unknown', icon: <User className="h-4 w-4" />, color: 'bg-muted text-foreground' };
    }
  };

  const renderMessageContent = (msg: ChatMessage) => {
    const type = msg.message_type?.toLowerCase();
    switch (type) {
      case MessageType.IMAGE:
        return <img src={getImageUrl(msg.message)} alt="img" className="max-w-full rounded-lg cursor-pointer" onClick={() => window.open(getImageUrl(msg.message), '_blank')} />;
      case MessageType.FILE:
        return <a href={getImageUrl(msg.message)} target="_blank" rel="noreferrer" className="text-blue-600 underline">Download File</a>;
      case MessageType.VOICE:
        return <audio controls className="w-full" src={getImageUrl(msg.message)} />;
      default:
        return <p className="text-sm whitespace-pre-wrap">{msg.message}</p>;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[100vw] md:w-[80vw] lg:w-[80vw] sm:max-w-[80vw] max-w-none max-h-[98vh] overflow-x-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5" />
            Chat: {chatTitle}
          </DialogTitle>
          {/* Show participant info */}
          <div className="flex gap-4 text-sm text-muted-foreground">
            {studentInfo && (
              <div className="flex items-center gap-1">
                <User className="h-3 w-3" />
                <span>Student: {studentInfo.nickname}</span>
              </div>
            )}
            {tutorInfo && (
              <div className="flex items-center gap-1">
                <GraduationCap className="h-3 w-3" />
                <span>Tutor: {tutorInfo.nickname}</span>
              </div>
            )}
          </div>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="flex items-center justify-between">
              <span>{error}</span>
              {retryCount > 0 && retryCount < maxRetries && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => {
                    setError(null);
                    loadMessages(undefined, true, 1);
                  }}
                  className="ml-2"
                >
                  Retry ({retryCount}/{maxRetries})
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}

        <div ref={messagesContainerRef} className="flex-1 overflow-y-auto space-y-4 p-4 border rounded-lg" onScroll={handleScroll}>
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <div className="text-center">
                <LoadingSpinner />
                <p className="text-sm text-muted-foreground mt-2">
                  {retryCount > 0 ? `Retrying... (${retryCount}/${maxRetries})` : 'Loading messages...'}
                </p>
              </div>
            </div>
          ) : (
            <>
              {hasMore && (
                <div className="flex justify-center">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={loadMoreMessages} 
                    disabled={loadingMore}
                    className="flex items-center gap-2"
                  >
                    {loadingMore ? (
                      <>
                        <LoadingSpinner size="sm" />
                        Loading older messages...
                      </>
                    ) : (
                      <>
                        <ChevronUp className="h-4 w-4" />
                        Load older messages
                      </>
                    )}
                  </Button>
                </div>
              )}

              {messages.length === 0 ? (
                <div className="text-center text-muted-foreground py-8">No messages yet.</div>
              ) : (
                messages.map((m) => {
                  const s = getSenderInfo(m);
                  return (
                    <div key={m.id} className={`flex ${m.sender_type === 'admin' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[70%] ${m.sender_type === 'admin' ? 'order-2' : 'order-1'}`}>
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant="outline" className={`text-xs ${s.color}`}>{s.icon}{s.name}</Badge>
                          <span className="text-xs text-muted-foreground">{formatMessageTime(m.created_at)}</span>
                        </div>
                        <div className={`rounded-lg p-3 ${m.sender_type === 'admin' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                          {renderMessageContent(m)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        <div className="flex gap-2 p-4 border-t">
          <Textarea
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="Type your message..."
            className="flex-1 min-h-[60px]"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
          />
          <Button onClick={sendMessage} disabled={!newMessage.trim() || sending} className="self-end">
            {sending ? <LoadingSpinner size="sm" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

