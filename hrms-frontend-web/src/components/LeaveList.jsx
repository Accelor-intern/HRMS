
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { 
  Calendar, 
  Clock, 
  User, 
  Building2, 
  FileText, 
  CheckCircle2, 
  XCircle, 
  AlertCircle,
  Filter,
  X,
  Phone
} from 'lucide-react';

import { useToast } from '@/hooks/use-toast';
import axios from 'axios';

const LeaveList = () => {
  const [leaves, setLeaves] = useState([]);
  const [filteredLeaves, setFilteredLeaves] = useState([]);
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [filters, setFilters] = useState({
    leaveType: 'all',
    status: 'all',
    dateRange: 'all'
  });
  const [searchTerm, setSearchTerm] = useState('');
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  // Add these states at the top with other useState declarations
const [cancellationReason, setCancellationReason] = useState('');
const [uniqueLeaveTypes, setUniqueLeaveTypes] = useState([]);

  useEffect(() => {
    const fetchLeaves = async () => {
      setLoading(true);
      console.log('Fetching leaves...');
      const token = localStorage.getItem('token');
      console.log('Token:', token ? 'Found' : 'Not found');
      if (!token) {
        toast({
          title: "Error",
          description: "No authentication token found.",
          variant: "destructive"
        });
        setLoading(false);
        return;
      }

      try {
        // Use the full backend URL or configure Vite proxy
        const response = await axios.get('http://52.66.243.94/api/leaves', {
          headers: { Authorization: `Bearer ${token}` }
        });
        console.log('API Response:', response.data);
        if (response.data && Array.isArray(response.data.leaves)) {
          setLeaves(response.data.leaves);
          setFilteredLeaves(response.data.leaves);
          console.log('Leaves fetched successfully, count:', response.data.leaves.length);
        } else {
          setLeaves([]);
          setFilteredLeaves([]);
          toast({
            title: "Error",
            description: "Invalid data format from server.",
            variant: "destructive"
          });
          console.log('Invalid response format:', response.data);
        }
      } catch (error) {
        console.error('API Error:', error.response ? error.response.data : error.message);
        setLeaves([]);
        setFilteredLeaves([]);
        toast({
          title: "Error",
          description: `Failed to fetch leave requests: ${error.response?.statusText || error.message}`,
          variant: "destructive"
        });
      } finally {
        setLoading(false);
      }
    };
    fetchLeaves();
  }, [toast]);

  // Add this useEffect after fetchLeaves useEffect
useEffect(() => {
  if (leaves && leaves.length > 0) {
    const types = [...new Set(leaves.map(leave => leave.leaveType))];
    setUniqueLeaveTypes(types);
  }
}, [leaves]);

 const getStatusBadge = (status) => {
  const statusConfig = {
    'Approved': { color: 'bg-green-100 text-green-800 border-green-300', icon: '✓' },
    'Rejected': { color: 'bg-red-100 text-red-800 border-red-300', icon: '✗' },
    'Partially Approved': { color: 'bg-yellow-100 text-yellow-800 border-yellow-300', icon: '◐' },
    'Partial': { color: 'bg-orange-100 text-orange-800 border-orange-300', icon: '◑' },
    'Pending': { color: 'bg-blue-100 text-blue-800 border-blue-300', icon: '⧗' },
    'Acknowledged': { color: 'bg-purple-100 text-purple-800 border-purple-300', icon: '✓' },
    'Cancelled': { color: 'bg-gray-100 text-gray-600 border-gray-300', icon: '🗑️' }, // ← ADD THIS
    'N/A': { color: 'bg-gray-100 text-gray-600 border-gray-300', icon: '—' }
  };
  
  const config = statusConfig[status] || statusConfig['Pending'];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded border ${config.color} text-xs font-medium`}>
      <span>{config.icon}</span>
      {status}
    </span>
  );
};

const formatDuration = (duration) => {
  if (duration === 'full') return '1.0 day';
  if (duration === 'half') return '0.5 day';
  if (duration === 'short') return '0.25 day';
  return duration;
};

const getLeaveStatus = (leave) => {
  // Highest Priority: If leave is explicitly Cancelled
  if (leave.status === 'Cancelled') {
    return { status: 'Cancelled', variant: 'secondary' };
  }

  const approvalChain = Array.isArray(leave?.approvalChain) ? leave.approvalChain : [];

  // If no approval chain, fallback to leave.status (but shouldn't be Cancelled here)
  if (approvalChain.length === 0) {
    return { status: leave.status || 'Pending', variant: 'outline' };
  }

  // Check for Rejected first
  if (approvalChain.some(item => item.status === 'Rejected')) {
    return { status: 'Rejected', variant: 'destructive' };
  }

  // Check for Pending
  if (approvalChain.some(item => item.status === 'Pending')) {
    return { status: 'Pending', variant: 'outline' };
  }

  // Check if all are approved/acknowledged/partial
  const allApprovedOrEquivalent = approvalChain.every(item =>
    ['Approved', 'Partial', 'Partially Approved', 'Acknowledged'].includes(item.status)
  );

  if (allApprovedOrEquivalent) {
    return { status: 'Approved', variant: 'secondary' };
  }

  // Fallback
  return { status: 'Pending', variant: 'outline' };
};


// ENHANCED canCancelLeave function with date and rejection checks
const canCancelLeave = (leave) => {
  // Rule 1: Cannot cancel if already cancelled
  if (leave.status === 'Cancelled') return false;
  
  // Rule 2: Cannot cancel if ANY approver has rejected (at any level)
  const hasAnyRejection = leave.approvalChain.some(chain => 
    chain.status === "Rejected"
  );
  if (hasAnyRejection) return false;
  
  // Rule 3: Cannot cancel if leave end date has passed
  let endDate = null;
  
  if (leave.genre === 'full' && leave.fullDay) {
    // For full day leaves, check the 'to' date (or 'from' if single day)
    endDate = leave.fullDay.to ? new Date(leave.fullDay.to) : new Date(leave.fullDay.from);
  } else if (leave.genre === 'half' && leave.halfDay) {
    // For half day leaves, check the date
    endDate = new Date(leave.halfDay.date);
  } else if (leave.genre === 'short' && leave.shortLeave) {
    // For short leaves, check the date
    endDate = new Date(leave.shortLeave.date);
  }
  
  if (endDate) {
    // Set end date to end of day for fair comparison
    endDate.setHours(23, 59, 59, 999);
    const currentDate = new Date();
    
    // Cannot cancel if leave end date has passed
    if (currentDate > endDate) {
      return false;
    }
  }
  
  // All checks passed - can cancel
  return true;
};

// Helper function to get cancel button text and tooltip
const getCancelButtonInfo = (leave) => {
  if (leave.status === 'Cancelled') {
    return { text: 'Already Cancelled', disabled: true };
  }
  
  // Check for rejection
  const hasAnyRejection = leave.approvalChain.some(chain => 
    chain.status === "Rejected"
  );
  if (hasAnyRejection) {
    return { text: 'Cannot Cancel (Rejected)', disabled: true };
  }
  
  // Check if leave end date has passed - IMPROVED LOGIC
  let endDate = null;
  
  // Try fullDay first (most common)
  if (leave.fullDay?.to) {
    endDate = new Date(leave.fullDay.to);
  } else if (leave.fullDay?.from) {
    endDate = new Date(leave.fullDay.from);
  } else if (leave.halfDay?.date) {
    endDate = new Date(leave.halfDay.date);
  } else if (leave.shortLeave?.date) {
    endDate = new Date(leave.shortLeave.date);
  }
  
  // DEBUG: Log to console to see what's happening
  console.log('Leave ID:', leave._id);
  console.log('End Date:', endDate);
  console.log('Current Date:', new Date());
  
  if (endDate && !isNaN(endDate.getTime())) {
    // Set end date to end of day (23:59:59) for fair comparison
    endDate.setHours(23, 59, 59, 999);
    
    // Get current date/time
    const currentDate = new Date();
    
    console.log('Comparison - Current > End?', currentDate > endDate);
    
    // Cannot cancel if leave end date has passed
    if (currentDate > endDate) {
      return { text: 'Cannot Cancel (Completed)', disabled: true };
    }
  }
  
  return { text: 'Cancel Leave', disabled: false };
};

const formatDate = (dateString) => {
  if (!dateString) return "N/A";
  const date = new Date(dateString);
  return isNaN(date.getTime())
    ? "N/A"
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
};


const calculateDuration = (leave) => {
  // Half & Short still handled
  if (leave.genre === 'half') return 0.5;
  if (leave.genre === 'short') return 0.25;

  // Generic case: if fullDay exists, calculate duration
  if (leave.fullDay?.from) {
    const from = new Date(leave.fullDay.from);
    const to = leave.fullDay?.to ? new Date(leave.fullDay.to) : from;

    if (isNaN(from.getTime()) || isNaN(to.getTime())) return 0;

    const diffTime = to.getTime() - from.getTime();
    return Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
  }

  return 0;
};


  const handleCancelLeave = (leave) => {
    setSelectedLeave(leave);
    setShowCancelDialog(true);
  };

const confirmCancelLeave = async () => {
  if (!cancellationReason || cancellationReason.trim() === '') {
    toast({
      title: "Error",
      description: "Please provide a reason for cancellation",
      variant: "destructive"
    });
    return;
  }

  if (selectedLeave) {
    try {
      const response = await axios.delete(
        `http://52.66.243.94/api/leaves/${selectedLeave._id}`, 
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          data: { cancellationReason }
        }
      );
      
      if (response.data.restoredBalance) {
        const { clDays, lwpDays } = response.data.restoredBalance;
        let balanceMsg = "Leave cancelled. ";
        if (clDays > 0) balanceMsg += `${clDays.toFixed(2)} CL restored. `;
        if (lwpDays > 0) balanceMsg += `${lwpDays.toFixed(2)} LWP deducted.`;
        
        toast({
          title: "Leave Cancelled Successfully",
          description: balanceMsg
        });
      }
      
      // CRITICAL FIX: Refetch data from backend instead of manual state update
      const token = localStorage.getItem('token');
      const fetchResponse = await axios.get('http://52.66.243.94/api/leaves', {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (fetchResponse.data && Array.isArray(fetchResponse.data.leaves)) {
        setLeaves(fetchResponse.data.leaves);
        setFilteredLeaves(fetchResponse.data.leaves);
      }
      
    } catch (error) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to cancel leave",
        variant: "destructive"
      });
    }
  }
  setShowCancelDialog(false);
  setSelectedLeave(null);
  setCancellationReason('');
};
  const getChargeGivenToName = (chargeGivenTo) => {
  return chargeGivenTo?.name || 'Not Assigned';
};

  const getApprovalStepIcon = (status) => {
    switch (status) {
      case 'Approved':
        return <CheckCircle2 className="w-4 h-4 text-green-600" />;
      case 'Rejected':
        return <XCircle className="w-4 h-4 text-red-600" />;
      default:
        return <AlertCircle className="w-4 h-4 text-yellow-600" />;
    }
  };
useEffect(() => {
  let filtered = [...leaves];

  if (searchTerm) {
    filtered = filtered.filter(leave => 
      leave.leaveType.toLowerCase().includes(searchTerm.toLowerCase()) ||
      leave.reason.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (leave.employee?.name || '').toLowerCase().includes(searchTerm.toLowerCase())
    );
  }

  if (filters.leaveType !== 'all') {
    filtered = filtered.filter(leave => leave.leaveType === filters.leaveType);
  }

  if (filters.status !== 'all') {
    filtered = filtered.filter(leave => {
      const { status } = getLeaveStatus(leave);
      return status.toLowerCase() === filters.status.toLowerCase();
    });
  }

  setFilteredLeaves(filtered);
}, [leaves, searchTerm, filters]);

  if (loading) {
    return <div className="container mx-auto px-4 py-8">Loading...</div>;
  }

  const getLeaveBreakdown = (leave) => {
  const breakdown = leave.leaveBalanceBreakdown;
  if (!breakdown || (!breakdown.clDays && !breakdown.lwpDays)) {
    return null;
  }
  
  return (
    <div className="flex items-center gap-2 text-xs">
      {breakdown.clDays > 0 && (
        <span className="px-2 py-1 bg-green-50 text-green-700 rounded border border-green-200">
          CL: {breakdown.clDays.toFixed(2)} days
        </span>
      )}
      {breakdown.lwpDays > 0 && (
        <span className="px-2 py-1 bg-orange-50 text-orange-700 rounded border border-orange-200">
          LWP: {breakdown.lwpDays.toFixed(2)} days
        </span>
      )}
    </div>
  );
};

  return (
    <main className="min-h-screen bg-gray-100">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">My Leave Applications</h1>
          <p className="text-gray-600">Track your leave requests and approval status</p>
        </div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Filter className="w-5 h-5 text-blue-600" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="text-sm font-medium mb-2 block">Search</label>
                <Input
                  placeholder="Search leaves..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              
          {/* REPLACE the Leave Type filter Select */}
<div>
  <label className="text-sm font-medium mb-2 block">Leave Type</label>
  <Select value={filters.leaveType} onValueChange={(value) => 
    setFilters(prev => ({ ...prev, leaveType: value }))
  }>
    <SelectTrigger>
      <SelectValue placeholder="All Types" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="all">All Types</SelectItem>
      {uniqueLeaveTypes.map(type => (
        <SelectItem key={type} value={type}>
          {type === 'Emergency' ? 'Unplanned Leave' : type}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
</div>

              <div>
                <label className="text-sm font-medium mb-2 block">Status</label>
                <Select value={filters.status} onValueChange={(value) => 
                  setFilters(prev => ({ ...prev, status: value }))
                }>
                  <SelectTrigger>
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-end">
                <Button 
                  variant="outline" 
                  onClick={() => {
                    setSearchTerm('');
                    setFilters({ leaveType: 'all', status: 'all', dateRange: 'all' });
                  }}
                >
                  Clear Filters
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

    <div className="space-y-4">
          <AnimatePresence>
            {filteredLeaves && Array.isArray(filteredLeaves) ? (
              filteredLeaves.map((leave, index) => {
                const { status } = getLeaveStatus(leave);
                const duration = calculateDuration(leave);
          const canCancel = canCancelLeave(leave);

                return (
                  <motion.div
                    key={leave._id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.3, delay: index * 0.1 }}
                  >
                    <Card>
                      <CardContent className="p-6">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="flex-1 space-y-3">
                            <div className="flex items-start justify-between">
                              <div>
                             {/* In the card where leaveType is displayed, REPLACE: */}
<h3 className="font-semibold text-lg text-gray-900">
  {leave.leaveType === 'Emergency' ? 'Unplanned Leave' : leave.leaveType}
</h3>
                                <p className="text-sm text-gray-600">Applied on {formatDate(leave.createdAt)}</p>
                              </div>
                          <span className={`inline-block px-2 py-1 rounded ${
  status === 'Approved' ? 'bg-green-100 text-green-800' : 
  status === 'Rejected' ? 'bg-red-100 text-red-800' : 
  status === 'Leave Cancelled' ? 'bg-gray-100 text-gray-800' :
  'bg-yellow-100 text-yellow-800'
}`}>
  {status}
</span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            <div className="flex items-center gap-2">
    <Calendar className="w-4 h-4 text-blue-600" />
<div>
  <p className="text-sm font-medium">Duration</p>
  <p className="text-sm text-gray-600">
    {leave.fullDay?.from &&
      (leave.fullDay?.to && leave.fullDay.from !== leave.fullDay.to
        ? `${formatDate(leave.fullDay.from)} - ${formatDate(leave.fullDay.to)}`
        : formatDate(leave.fullDay.from))}
  </p>
</div>

  </div>

                       <div className="flex items-center gap-2">
  <Clock className="w-4 h-4 text-blue-600" />
  <div>
    <p className="text-sm font-medium">Days</p>
    <p className="text-sm text-gray-600">
      {leave.leaveBalanceBreakdown?.totalDays?.toFixed(2) || '0.00'} day{leave.leaveBalanceBreakdown?.totalDays !== 1 ? 's' : ''}
    </p>
  </div>
</div>
<div className="flex items-center gap-2">
    <Clock className="w-4 h-4 text-blue-600" />
    <div>
      <p className="text-sm font-medium">Session</p>
      <p className="text-sm text-gray-600">{leave.fullDay?.fromSession || 'N/A'}</p>
    </div>
  </div>

  <div className="flex items-center gap-2">
    <User className="w-4 h-4 text-blue-600" />
    <div>
      <p className="text-sm font-medium">Task Assigned To</p>
      <p className="text-sm text-gray-600">{getChargeGivenToName(leave.chargeGivenTo)}</p>
    </div>
  </div>
  


                              <div className="flex items-center gap-2">
                                <Phone className="w-4 h-4 text-blue-600" />
                                <div>
                                  <p className="text-sm font-medium">Emergency Contact</p>
                                  <p className="text-sm text-gray-600">{leave.emergencyContact}</p>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-start gap-2">
                              <FileText className="w-4 h-4 text-blue-600 mt-0.5" />
                              <div>
                                <p className="text-sm font-medium">Reason</p>
                                <p className="text-sm text-gray-600">{leave.reason}</p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col gap-2">
                            {/* <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedLeave(leave)}
                            >
                              View Details
                            </Button> */}
                          {(() => {
    const buttonInfo = getCancelButtonInfo(leave);
    return (
      <Button
        variant={buttonInfo.disabled ? "outline" : "destructive"}
        size="sm"
        onClick={() => handleCancelLeave(leave)}
        disabled={buttonInfo.disabled}
        className={buttonInfo.disabled ? "cursor-not-allowed opacity-60" : ""}
      >
        {buttonInfo.text}
      </Button>
    );
  })()}
</div>
                        </div>
{/* === REPLACED: One-Liner Status + Animated "View Details" CTA === */}
<div className="mt-6 pt-4 border-t border-gray-200">
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 bg-gradient-to-r from-gray-50 to-blue-50 rounded-lg">
   {/* REPLACE the status crux in the animated section */}
<p className="text-sm font-bold text-gray-800">
  {(() => {
    if (leave.status === 'Cancelled') return "🚫 Leave Cancelled";
    const { status } = getLeaveStatus(leave); // ← PASS FULL LEAVE OBJECT
    if (status === 'Approved') return "✅ Leave Fully Approved";
    if (status === 'Rejected') return "❌ Leave Rejected";
    if (status === 'Partially Approved') return "🔶 Leave Partially Approved";
    if (status === 'Pending') return "⏳ Leave Pending Approval";
    return "— Status Unknown —";
  })()}
</p>
    {/* ANIMATED VIEW DETAILS BUTTON - RED, MOVING LEFT-RIGHT TO SEEK ATTENTION */}
    <motion.div
      className="relative overflow-hidden"
      animate={{ backgroundPositionX: ["0%", "100%"] }}
      transition={{
        duration: 1.5,
        repeat: Infinity,
        ease: "linear",
        repeatType: "mirror"
      }}
      style={{
        background: "linear-gradient(90deg, transparent 0%, #ef4444 50%, transparent 100%)",
        backgroundSize: "200% 100%"
      }}
    >
      <Button
        variant="outline"
        size="sm"
        onClick={() => setSelectedLeave(leave)}
        className="font-bold relative z-10 text-red-600 border-red-400 hover:bg-red-50 hover:text-red-700 transition-all"
      >
        → View Details
      </Button>
    </motion.div>
  </div>
</div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })
            ) : (
              <p>No leaves data available.</p>
            )}
          </AnimatePresence>

          {filteredLeaves && filteredLeaves.length === 0 && (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <FileText className="w-12 h-12 text-gray-400 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No Leave Applications Found</h3>
                <p className="text-gray-600 text-center">
                  {searchTerm || filters.leaveType !== 'all' || filters.status !== 'all'
                    ? "Try adjusting your filters to see more results."
                    : "You haven't submitted any leave applications yet."
                  }
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

   {selectedLeave && (
  <Dialog open={!!selectedLeave} onOpenChange={() => setSelectedLeave(null)}>
    <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto" aria-describedby="leave-details-description">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-blue-600" />
          Leave Application Details
        </DialogTitle>
        <DialogDescription id="leave-details-description">
          Complete information about your leave request including approval timeline
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-6">
        {/* Basic Information */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-lg">
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-600">Employee ID</label>
            <p className="text-sm text-gray-900">{selectedLeave.employeeId}</p>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-600">Name</label>
            <p className="text-sm text-gray-900">{selectedLeave.name}</p>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-600">Designation</label>
            <p className="text-sm text-gray-900">{selectedLeave.designation}</p>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-600">Leave Type</label>
            <p className="text-sm text-gray-900">{selectedLeave.leaveType}</p>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-600">Duration</label>
            <p className="text-sm text-gray-900">
              {selectedLeave.fullDay?.from &&
                (selectedLeave.fullDay?.to && selectedLeave.fullDay.from !== selectedLeave.fullDay.to
                  ? `${formatDate(selectedLeave.fullDay.from)} - ${formatDate(selectedLeave.fullDay.to)}`
                  : formatDate(selectedLeave.fullDay.from))}
            </p>
          </div>
        <div className="space-y-2">
  <label className="text-sm font-medium text-gray-600">Total Days</label>
  <p className="text-sm text-gray-900">
    {selectedLeave.leaveBalanceBreakdown?.totalDays?.toFixed(2) || '0.00'} day{selectedLeave.leaveBalanceBreakdown?.totalDays !== 1 ? 's' : ''}
  </p>
</div>
        </div>

       {/* ADD this section in the Dialog after the basic information grid */}
{selectedLeave.status === 'Cancelled' && selectedLeave.cancellationReason && (
  <div className="bg-red-50 p-4 rounded-lg border border-red-200">
    <h4 className="text-sm font-semibold text-red-900 mb-2 flex items-center gap-2">
      <XCircle className="w-4 h-4" />
      Cancellation Details
    </h4>
    <div className="space-y-2">
      <div>
        <label className="text-xs text-red-700 font-medium">Reason:</label>
        <p className="text-sm text-red-900">{selectedLeave.cancellationReason}</p>
      </div>
      {selectedLeave.cancelledAt && (
        <div>
          <label className="text-xs text-red-700 font-medium">Cancelled On:</label>
          <p className="text-sm text-red-900">{formatDate(selectedLeave.cancelledAt)}</p>
        </div>
      )}
    </div>
  </div>
)}


        {/* Leave Balance Breakdown */}
        {getLeaveBreakdown(selectedLeave) && (
          <div className="bg-amber-50 p-4 rounded-lg border border-amber-200">
            <h4 className="text-sm font-semibold text-amber-900 mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4" />
              Leave Balance Impact
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {selectedLeave.leaveBalanceBreakdown?.clDays > 0 && (
                <div className="bg-white p-3 rounded border border-amber-200">
                  <p className="text-xs text-gray-600 mb-1">Casual Leave (CL)</p>
                  <p className="text-lg font-bold text-green-700">
                    {selectedLeave.leaveBalanceBreakdown.clDays.toFixed(2)} days
                  </p>
                </div>
              )}
              {selectedLeave.leaveBalanceBreakdown?.lwpDays > 0 && (
                <div className="bg-white p-3 rounded border border-amber-200">
                  <p className="text-xs text-gray-600 mb-1">Leave Without Pay (LWP)</p>
                  <p className="text-lg font-bold text-orange-700">
                    {selectedLeave.leaveBalanceBreakdown.lwpDays.toFixed(2)} days
                  </p>
                </div>
              )}
           {/* <div className="bg-white p-3 rounded border border-amber-200">
  <p className="text-xs text-gray-600 mb-1">Total Deducted</p>
  <p className="text-lg font-bold text-blue-700">
    {selectedLeave.leaveBalanceBreakdown?.totalDays?.toFixed(2) || '0.00'} days
  </p>
</div> */}
            </div>
          </div>
        )}

        {/* Reason
        <div className="bg-gray-50 p-4 rounded-lg">
          <label className="text-sm font-medium text-gray-600 block mb-2">Reason</label>
          <p className="text-sm text-gray-900">{selectedLeave.reason}</p>
        </div> */}


        {/* Approval Timeline with Status History */}
        <div className="space-y-4">
          <h4 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
            Approval Timeline & History
          </h4>

      {/* Show COMPLETE approval chain with status history merged */}
<div className="space-y-3">
  {selectedLeave.approvalChain.map((chainItem, chainIdx) => {
    // Find matching status history for this approver
    const historyEntry = selectedLeave.statusHistory?.find(
      h => h.approverLevel === chainIdx + 1
    );
    
    const approverName = chainItem.approver?.name || `Approver ${chainIdx + 1}`;
    const currentStatus = chainItem.status;
    
    return (
      <div 
        key={chainIdx} 
        className={`bg-white border-l-4 p-4 rounded-r-lg shadow-sm ${
          currentStatus === 'Approved' || currentStatus === 'Partial' || currentStatus === 'Acknowledged'
            ? 'border-green-500' 
            : currentStatus === 'Rejected' 
            ? 'border-red-500' 
            : 'border-yellow-500'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className={`flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm ${
              currentStatus === 'Approved' || currentStatus === 'Partial' || currentStatus === 'Acknowledged'
                ? 'bg-green-100 text-green-700' 
                : currentStatus === 'Rejected'
                ? 'bg-red-100 text-red-700'
                : 'bg-yellow-100 text-yellow-700'
            }`}>
              L{chainIdx + 1}
            </div>
            <div>
              <p className="font-semibold text-gray-900">{approverName}</p>
              <p className="text-xs text-gray-500">Level {chainIdx + 1} Approver</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            {getStatusBadge(currentStatus)}
            {historyEntry?.timestamp && (
              <span className="text-xs text-gray-500">
                {new Date(historyEntry.timestamp).toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            )}
          </div>
        </div>

        {/* Show details only if action was taken (status history exists) */}
        {historyEntry ? (
          <>
            {/* Approved Dates */}
            {historyEntry.approvedDates && historyEntry.approvedDates.length > 0 && (
              <div className="mb-3 bg-green-50 p-3 rounded-lg border border-green-200">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle2 className="w-4 h-4 text-green-600" />
                  <span className="text-xs font-semibold text-green-800">
                    Approved Dates ({historyEntry.approvedDates.length})
                  </span>
                </div>
                <div className="space-y-1">
                  {historyEntry.approvedDates.map((d, didx) => (
                    <div key={didx} className="flex items-center justify-between text-xs">
                      <span className="text-green-700">{formatDate(d.date)}</span>
                      <span className="bg-green-100 px-2 py-0.5 rounded text-green-800">
                        {formatDuration(d.duration)}
                        {d.session && ` (${d.session})`}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 pt-2 border-t border-green-300">
                  <span className="text-xs font-medium text-green-800">
                    Total: {historyEntry.approvedDates.reduce((sum, d) => 
                      sum + (d.duration === 'full' ? 1 : d.duration === 'half' ? 0.5 : 0.25), 0
                    ).toFixed(2)} days
                  </span>
                </div>
              </div>
            )}

            {/* Rejected Dates */}
            {historyEntry.rejectedDates && historyEntry.rejectedDates.length > 0 && (
              <div className="mb-3 bg-red-50 p-3 rounded-lg border border-red-200">
                <div className="flex items-center gap-2 mb-2">
                  <XCircle className="w-4 h-4 text-red-600" />
                  <span className="text-xs font-semibold text-red-800">
                    Rejected Dates ({historyEntry.rejectedDates.length})
                  </span>
                </div>
                <div className="space-y-1">
                  {historyEntry.rejectedDates.map((d, didx) => (
                    <div key={didx} className="flex items-center justify-between text-xs">
                      <span className="text-red-700">{formatDate(d.date)}</span>
                      <span className="bg-red-100 px-2 py-0.5 rounded text-red-800">
                        {formatDuration(d.duration)}
                        {d.session && ` (${d.session})`}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 pt-2 border-t border-red-300">
                  <span className="text-xs font-medium text-red-800">
                    Total: {historyEntry.rejectedDates.reduce((sum, d) => 
                      sum + (d.duration === 'full' ? 1 : d.duration === 'half' ? 0.5 : 0.25), 0
                    ).toFixed(2)} days
                  </span>
                </div>
              </div>
            )}

            {/* Remarks */}
            {historyEntry.remarks && historyEntry.remarks !== 'N/A' && (
              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                <p className="text-xs font-medium text-gray-700 mb-1">Remarks:</p>
                <p className="text-xs text-gray-600 italic">"{historyEntry.remarks}"</p>
              </div>
            )}
          </>
        ) : (
          /* Pending - No action taken yet */
          currentStatus === 'Pending' && (
            <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-200">
              <p className="text-xs text-yellow-700">
                ⏳ Awaiting approval from this level
              </p>
            </div>
          )
        )}
      </div>
    );
  })}
</div>
        </div>

        {/* Charge and Emergency Contact
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-lg">
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-600 flex items-center gap-1">
              <User className="w-4 h-4" />
              Charge Given To
            </label>
            <p className="text-sm text-gray-900">{getChargeGivenToName(selectedLeave.chargeGivenTo)}</p>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-600 flex items-center gap-1">
              <Phone className="w-4 h-4" />
              Emergency Contact
            </label>
            <p className="text-sm text-gray-900">{selectedLeave.emergencyContact}</p>
          </div>
        </div> */}
      </div>

      <DialogFooter className="mt-6">
        <Button variant="outline" onClick={() => setSelectedLeave(null)}>
          Close
        </Button>
        {canCancelLeave(selectedLeave) && (
          <Button variant="destructive" onClick={() => {
            setShowCancelDialog(true);
          }}>
            Cancel Leave
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  </Dialog>
)}
     {/* REPLACE the cancel dialog section */}
<Dialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
  <DialogContent className="max-w-2xl" aria-describedby="cancel-leave-description">
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <XCircle className="w-5 h-5 text-red-600" />
        Cancel Leave Application
      </DialogTitle>
      <DialogDescription id="cancel-leave-description">
        Please provide a reason for cancelling this leave. This action will restore your leave balance.
      </DialogDescription>
    </DialogHeader>

    {selectedLeave && (
      <div className="space-y-4">
        <div className="bg-gray-50 p-4 rounded-lg">
          <p className="font-medium">{selectedLeave.leaveType === 'Emergency' ? 'Unplanned Leave' : selectedLeave.leaveType}</p>
          <p className="text-sm text-gray-600">
            {selectedLeave.fullDay 
              ? `${formatDate(selectedLeave.fullDay.from)}${selectedLeave.fullDay.to ? ` - ${formatDate(selectedLeave.fullDay.to)}` : ''}`
              : formatDate(selectedLeave.halfDay?.date)
            }
          </p>
        </div>

        <div>
          <label className="text-sm font-medium mb-2 block">
            Cancellation Reason <span className="text-red-500">*</span>
          </label>
          <textarea
            className="w-full min-h-[100px] px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Please explain why you need to cancel this leave..."
            value={cancellationReason}
            onChange={(e) => setCancellationReason(e.target.value)}
            maxLength={500}
          />
          <p className="text-xs text-gray-500 mt-1">
            {cancellationReason.length}/500 characters
          </p>
        </div>
      </div>
    )}

    <DialogFooter>
      <Button 
        variant="outline" 
        onClick={() => {
          setShowCancelDialog(false);
          setCancellationReason('');
        }}
      >
        Keep Leave
      </Button>
      <Button 
        variant="destructive" 
        onClick={confirmCancelLeave}
        disabled={!cancellationReason || cancellationReason.trim() === ''}
      >
        Confirm Cancellation
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
    </main>
  );
};

export default LeaveList;
