'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { RequestFileManagement } from '@/components/ui/request-file-management';
import { Request } from '@/types/request';
import { getRequestTypeLabel } from '@/types/request';
import { useRequestManagementStore } from '@/stores/request-management-store';
import { combineDateAndTime, formatDateWithTimezone } from '@/lib/date-utils';
import { format } from 'date-fns';
import { Star, DollarSign } from 'lucide-react';
import { Input } from '@/components/ui/input';

interface RequestDetailsProps {
  request: Request;
}

export function RequestDetails({ request }: RequestDetailsProps) {
  const [tutorInfo, setTutorInfo] = useState<{ email: string; nickname: string } | null>(null);
  const [studentInfo, setStudentInfo] = useState<{ email: string; nickname: string } | null>(null);
  const [loadingTutor, setLoadingTutor] = useState(false);
  const [loadingStudent, setLoadingStudent] = useState(false);

  const formatDate = (value: any) => {
    if (!value) return 'Not set';
    
    try {
      let date: Date;
      if (value.toDate && typeof value.toDate === 'function') {
        date = value.toDate();
      } else if (typeof value === 'string' || typeof value === 'number') {
        date = new Date(value);
      } else {
        return 'Invalid date';
      }
      
      if (isNaN(date.getTime())) {
        return 'Invalid date';
      }
      
      return format(date, 'MMM dd, yyyy HH:mm');
    } catch (error) {
      console.error('Error formatting date:', error, value);
      return 'Invalid date';
    }
  };

  const formatDeadline = (request: Request) => {
    try {
      // If we have both date and time, combine them
      if (request.date && request.deadline) {
        const combinedDate = combineDateAndTime(request.date, request.deadline);
        // Use timezone if available, otherwise use local formatting
        if (request.timezone) {
          return formatDateWithTimezone(combinedDate, 'MMM dd, yyyy HH:mm', request.timezone);
        }
        return format(combinedDate, 'MMM dd, yyyy HH:mm');
      }
      
      return 'Not set';
    } catch (error) {
      console.error('Error formatting deadline:', error);
      return 'Invalid date';
    }
  };

  const { updateRequestFiles, loading, updateTutorPaid, updateRequest } = useRequestManagementStore();

  // Parse file arrays from JSON strings
  const fileLinks = request.file_links ? 
    (typeof request.file_links === 'string' ? JSON.parse(request.file_links) : request.file_links) : [];
  const fileNames = request.file_names ? 
    (typeof request.file_names === 'string' ? JSON.parse(request.file_names) : request.file_names) : [];

  const handleFileUpdate = async (newFileLinks: string[], newFileNames: string[]) => {
    try {
      await updateRequestFiles(request.id, newFileLinks, newFileNames);
    } catch (error) {
      console.error('Error updating files:', error);
    }
  };

  const handleTutorPaymentToggle = async () => {
    try {
      const newStatus = request.tutor_paid === '1' ? '0' : '1';
      await updateTutorPaid(request.id, newStatus);
    } catch (error) {
      console.error('Error updating tutor payment status:', error);
    }
  };

  // Fetch tutor information
  useEffect(() => {
    if (request.tutor_id) {
      setLoadingTutor(true);
      fetch(`/api/tutors/${request.tutor_id}`)
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            setTutorInfo({
              email: data.tutor.email || 'N/A',
              nickname: data.tutor.nickname || 'N/A'
            });
          }
        })
        .catch(error => {
          console.error('Error fetching tutor:', error);
        })
        .finally(() => {
          setLoadingTutor(false);
        });
    }
  }, [request.tutor_id]);

  // Fetch student information
  useEffect(() => {
    if (request.student_id) {
      setLoadingStudent(true);
      fetch(`/api/students/${request.student_id}`)
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            setStudentInfo({
              email: data.student.email || 'N/A',
              nickname: data.student.nickname || 'N/A'
            });
          }
        })
        .catch(error => {
          console.error('Error fetching student:', error);
        })
        .finally(() => {
          setLoadingStudent(false);
        });
    }
  }, [request.student_id]);

  return (
    <div className="space-y-6">
      {/* Basic Information */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Title</Label>
          <div className="p-2 bg-muted rounded">{request.label}</div>
        </div>
        <div className="space-y-2">
          <Label>Type</Label>
          <div className="p-2 bg-muted rounded">{getRequestTypeLabel(request.assistance_type)}</div>
        </div>
        <div className="space-y-2">
          <Label>Subject</Label>
          <div className="p-2 bg-muted rounded">{request.subject}</div>
        </div>
        <div className="space-y-2">
          <Label>Language</Label>
          <div className="p-2 bg-muted rounded">{request.language}</div>
        </div>
        <div className="space-y-2">
          <Label>Country</Label>
          <div className="p-2 bg-muted rounded">{request.country}</div>
        </div>

        <div className="space-y-2">
          <Label>Student</Label>
          <div className="p-2 bg-muted rounded">
            {loadingStudent ? (
              <div className="flex items-center gap-2">
                <LoadingSpinner size="sm" />
                <span>Loading...</span>
              </div>
            ) : studentInfo ? (
              <div>
                <div className="font-medium">{studentInfo.nickname}</div>
                <div className="text-sm text-muted-foreground">{studentInfo.email}</div>
              </div>
            ) : (
              'Not assigned'
            )}
          </div>
        </div>
        <div className="space-y-2">
          <Label>Tutor</Label>
          <div className="p-2 bg-muted rounded">
            {loadingTutor ? (
              <div className="flex items-center gap-2">
                <LoadingSpinner size="sm" />
                <span>Loading...</span>
              </div>
            ) : tutorInfo ? (
              <div>
                <div className="font-medium">{tutorInfo.nickname}</div>
                <div className="text-sm text-muted-foreground">{tutorInfo.email}</div>
              </div>
            ) : (
              'Not assigned'
            )}
          </div>
        </div>
        <div className="space-y-2">
          <Label>Created At</Label>
          <div className="p-2 bg-muted rounded">{formatDate(request.created_at)}</div>
        </div>
        <div className="space-y-2">
          <Label>Deadline</Label>
          <div className="p-2 bg-muted rounded">
            {request.timezone ? (
              <>
                <div>
                  <span className="font-medium">Requester Timezone ({request.timezone}):</span>{' '}
                  {formatDeadline(request)}
                </div>
                <div>
                  <span className="font-medium">Your Local Time:</span>{' '}
                  {(() => {
                    try {
                      if (request.date && request.deadline) {
                        const combined = combineDateAndTime(request.date, request.deadline);
                        return format(combined, 'MMM dd, yyyy HH:mm');
                      }
                      return 'Not set';
                    } catch {
                      return 'Invalid date';
                    }
                  })()}
                </div>
              </>
            ) : (
              <>{formatDeadline(request)}</>
            )}
          </div>
        </div>
        <div className="space-y-2">
          <Label>Updated At</Label>
          <div className="p-2 bg-muted rounded">{formatDate(request.updated_at)}</div>
        </div>
      </div>

      {String(request.assistance_type ?? '').toUpperCase() === 'CLASSES' && (
        <div className="rounded-lg border p-4 space-y-3 bg-muted/20">
          <div className="font-semibold text-sm">Class details</div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Max participants</Label>
              <div className="p-2 bg-muted rounded">{request.max_participants ?? '—'}</div>
            </div>
            <div className="space-y-2">
              <Label>Current enrollments</Label>
              <div className="p-2 bg-muted rounded">
                {request.class_participant_summary?.enrolled ??
                  request.current_participant_count ??
                  '—'}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Privacy</Label>
              <div className="p-2 bg-muted rounded">
                {request.class_privacy ? String(request.class_privacy).toUpperCase() : '—'}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Session duration (minutes)</Label>
              <div className="p-2 bg-muted rounded">{request.session_duration_minutes ?? '—'}</div>
            </div>
            <div className="space-y-2 col-span-2">
              <Label>Topics</Label>
              <div className="p-2 bg-muted rounded text-sm">
                {Array.isArray(request.topics) && request.topics.length > 0
                  ? request.topics.join(', ')
                  : '—'}
              </div>
            </div>
            {request.class_participant_summary != null && (
              <div className="space-y-2 col-span-2">
                <Label>Participant join payments still pending</Label>
                <div className="p-2 bg-muted rounded">
                  {request.class_participant_summary.pending_payment_joins}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Payment Status */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Payment Status</Label>
          <Button
            onClick={handleTutorPaymentToggle}
            disabled={loading}
            variant={request.tutor_paid === '1' ? 'destructive' : 'default'}
            size="sm"
            className="text-xs"
          >
            {loading ? (
              <LoadingSpinner size="sm" />
            ) : request.tutor_paid === '1' ? (
              'Mark as Unpaid'
            ) : (
              'Mark as Paid'
            )}
          </Button>
        </div>
        <div className={`p-4 rounded-lg border ${
          request.tutor_paid === '1' 
            ? 'bg-green-50 border-green-200' 
            : 'bg-orange-50 border-orange-200'
        }`}>
          <div className="flex items-center gap-2">
            <div className={`w-3 h-3 rounded-full ${
              request.tutor_paid === '1' 
                ? 'bg-green-500' 
                : 'bg-orange-500'
            }`}></div>
            <span className={`font-medium ${
              request.tutor_paid === '1' 
                ? 'text-green-900' 
                : 'text-orange-900'
            }`}>
              {request.tutor_paid === '1'  ? '💰 Tutor Payment Received' : '⏳ Payment Pending'}
            </span>
          </div>
          <div className={`text-sm mt-1 ${
            request.tutor_paid === '1' 
              ? 'text-green-700' 
              : 'text-orange-700'
          }`}>
            {request.tutor_paid === '1' 
              ? 'The tutor has completed payment for this request' 
              : 'Waiting for tutor payment to be processed'}
          </div>
        </div>
      </div>

      {/* Refunded Amount (for cancelled requests after payment) */}
      {request.request_status?.toLowerCase() === 'cancelled' && 
       (request.is_paid === '1' || String(request.is_paid) === '1' || request.paid === '1' || String(request.paid) === '1') && (
        <RefundedAmountSection request={request} />
      )}

      {/* Description */}
      <div className="space-y-2">
        <Label>Description</Label>
        <div className="p-2 bg-muted rounded min-h-[100px]">
          {request.description || 'No description'}
        </div>
      </div>

      {/* Rating & Feedback */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Rating</Label>
          {(() => {
            const ratingNumber = (() => {
              if (!request.rating || request.rating === '') return 0;
              const n = Math.round(parseFloat(request.rating));
              if (isNaN(n)) return 0;
              return Math.min(5, Math.max(0, n));
            })();

            const bgClass = ratingNumber >= 4
              ? 'bg-green-50 border-green-200'
              : ratingNumber >= 3
              ? 'bg-amber-50 border-amber-200'
              : ratingNumber >= 1
              ? 'bg-red-50 border-red-200'
              : 'bg-muted';

            return (
              <div className={`p-2 rounded border ${bgClass}`}>
                {ratingNumber === 0 ? (
                  <span className="text-muted-foreground">No rating</span>
                ) : (
                  <div className="flex items-center gap-1">
                    {Array.from({ length: 5 }).map((_, idx) => {
                      const filled = idx < ratingNumber;
                      return (
                        <Star
                          key={idx}
                          className={filled ? 'h-4 w-4 text-yellow-500' : 'h-4 w-4 text-muted-foreground'}
                          fill={filled ? 'currentColor' : 'none'}
                          strokeWidth={1.5}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
        <div className="space-y-2">
          <Label>Feedback</Label>
          <div className="p-2 bg-muted rounded min-h-[60px]">
            {request.feedback && request.feedback.trim() !== '' ? request.feedback : 'No feedback'}
          </div>
        </div>
      </div>

      {/* File Management */}
      <RequestFileManagement
        fileLinks={fileLinks}
        fileNames={fileNames}
        onUpdate={handleFileUpdate}
        label="Request Files"
        disabled={loading}
      />
    </div>
  );
}

function RefundedAmountSection({ request }: { request: Request }) {
  const [refundedAmount, setRefundedAmount] = useState<string>(
    request.refunded_amount ? String(request.refunded_amount) : ''
  );
  const [refundPercentage, setRefundPercentage] = useState<string>(
    request.refund_percentage ? String(request.refund_percentage) : ''
  );
  const [isSaving, setIsSaving] = useState(false);
  const { updateRequest, loading } = useRequestManagementStore();

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const amount = refundedAmount.trim() === '' ? null : parseFloat(refundedAmount);
      const percentage = refundPercentage.trim() === '' ? null : parseFloat(refundPercentage);
      await updateRequest(request.id, { 
        refunded_amount: amount !== null && !isNaN(amount) ? String(amount) : null,
        refund_percentage: percentage !== null && !isNaN(percentage) ? String(percentage) : null
      });
    } catch (error) {
      console.error('Error updating refunded amount:', error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="flex items-center gap-2">
          <DollarSign className="h-4 w-4" />
          Refunded Amount (USD)
        </Label>
      </div>
      <div className="p-4 rounded-lg border bg-red-50 border-red-200">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-3 h-3 rounded-full bg-red-500"></div>
          <span className="font-medium text-red-900">
            Request Cancelled After Payment
          </span>
        </div>
        <div className="text-sm text-red-700 mb-3">
          This request was cancelled after payment was made. Enter the refunded amount and/or refund percentage below.
        </div>
        <div className="space-y-2">
          <div className="flex gap-2">
            <div className="flex-1">
              <Label className="text-xs text-red-700 mb-1">Refunded Amount (USD)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={refundedAmount}
                onChange={(e) => setRefundedAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="flex-1">
              <Label className="text-xs text-red-700 mb-1">Refund Percentage (%)</Label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={refundPercentage}
                onChange={(e) => setRefundPercentage(e.target.value)}
                placeholder="0.0"
              />
            </div>
          </div>
          <Button
            onClick={handleSave}
            disabled={isSaving || loading}
            size="sm"
            className="w-full"
          >
            {isSaving ? <LoadingSpinner size="sm" /> : 'Save Refund Information'}
          </Button>
        </div>
        {(request.refunded_amount || request.refund_percentage) && (
          <div className="mt-2 space-y-1 text-sm text-red-700">
            {request.refunded_amount && (
              <div>
                Current refunded amount: <span className="font-semibold">${parseFloat(String(request.refunded_amount)).toFixed(2)}</span>
              </div>
            )}
            {request.refund_percentage && (
              <div>
                Refund percentage: <span className="font-semibold">{parseFloat(String(request.refund_percentage)).toFixed(1)}%</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
