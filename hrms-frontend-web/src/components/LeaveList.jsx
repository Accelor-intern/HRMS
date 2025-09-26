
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
        const response = await axios.get('http://localhost:5000/api/leaves', {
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

  const getLeaveStatus = (approvalChain) => {
    if (approvalChain.some(item => item.status === 'Rejected')) {
      return { status: 'Rejected', variant: 'destructive' };
    }
    const allApproved = approvalChain.every(item => item.status === 'Approved');
    if (allApproved) {
      return { status: 'Approved', variant: 'secondary' };
    }
    return { status: 'Pending', variant: 'outline' };
  };

  const canCancelLeave = (approvalChain) => {
    return !approvalChain.some(item => item.status === 'Approved');
  };
  console.log('Date String:');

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
  if (leave.genre === 'half') return 0.5;
  if (leave.genre === 'short') return 0.25;

  if (leave.genre === 'full' && leave.fullDay?.from) {
    const from = new Date(leave.fullDay.from);
    const to = leave.fullDay.to ? new Date(leave.fullDay.to) : from; // default to same day if 'to' missing

    if (isNaN(from.getTime()) || isNaN(to.getTime())) return 0;

    const diffTime = Math.abs(to.getTime() - from.getTime());
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1; // ensures same-day = 1
  }

  return 0;
};

  const handleCancelLeave = (leave) => {
    setSelectedLeave(leave);
    setShowCancelDialog(true);
  };

  const confirmCancelLeave = async () => {
    if (selectedLeave) {
      try {
        const response = await axios.delete(`http://localhost:5000/api/leaves/${selectedLeave._id}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        console.log('Cancel Response:', response.data);
        setLeaves(prev => prev.filter(leave => leave._id !== selectedLeave._id));
        setFilteredLeaves(prev => prev.filter(leave => leave._id !== selectedLeave._id));
        toast({
          title: "Leave Cancelled",
          description: "Your leave request has been cancelled successfully."
        });
      } catch (error) {
        console.error('Cancel Error:', error.response ? error.response.data : error.message);
        toast({
          title: "Error",
          description: `Failed to cancel leave request: ${error.response?.statusText || error.message}`,
          variant: "destructive"
        });
      }
    }
    setShowCancelDialog(false);
    setSelectedLeave(null);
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
      const { status } = getLeaveStatus(leave.approvalChain);
      return status.toLowerCase() === filters.status.toLowerCase();
    });
  }

  setFilteredLeaves(filtered);
}, [leaves, searchTerm, filters]);

  if (loading) {
    return <div className="container mx-auto px-4 py-8">Loading...</div>;
  }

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
                    <SelectItem value="Casual or LWP">Casual Leave</SelectItem>
                    <SelectItem value="Sick Leave">Sick Leave</SelectItem>
                    <SelectItem value="Annual Leave">Annual Leave</SelectItem>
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

    <div className="space-y-4 max-h-[calc(100vh-200px)] overflow-y-auto">
          <AnimatePresence>
            {filteredLeaves && Array.isArray(filteredLeaves) ? (
              filteredLeaves.map((leave, index) => {
                const { status } = getLeaveStatus(leave.approvalChain);
                const duration = calculateDuration(leave);
                const canCancel = canCancelLeave(leave.approvalChain);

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
                                <h3 className="font-semibold text-lg text-gray-900">{leave.leaveType}</h3>
                                <p className="text-sm text-gray-600">Applied on {formatDate(leave.createdAt)}</p>
                              </div>
                              <span className={`inline-block px-2 py-1 rounded ${status === 'Approved' ? 'bg-green-100 text-green-800' : status === 'Rejected' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>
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
        {calculateDuration(leave)} day{calculateDuration(leave) !== 1 ? 's' : ''}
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
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedLeave(leave)}
                            >
                              View Details
                            </Button>
                            {canCancel && (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => handleCancelLeave(leave)}
                              >
                                Cancel Leave
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="mt-6 pt-4 border-t border-gray-200">
                          <h4 className="text-sm font-medium mb-3 text-gray-900">Approval Progress</h4>
                          <div className="flex flex-wrap gap-2">
                            {leave.approvalChain.map((approval, index) => (
                              <div
                                key={index}
                                className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm ${
                                  approval.status === 'Approved' && "bg-green-50 text-green-700",
                                  approval.status === 'Rejected' && "bg-red-50 text-red-700",
                                  approval.status === 'Pending' && "bg-yellow-50 text-yellow-700"
                                }`}
                              >
                                {getApprovalStepIcon(approval.status)}
                                <span className="font-medium">
                                  {approval.approver?.name || `Approver ${index + 1}`}
                                </span>
                                <span className="text-xs">({approval.status})</span>
                              </div>
                            ))}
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
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto" aria-describedby="leave-details-description">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                Leave Application Details
              </DialogTitle>
              <DialogDescription id="leave-details-description">
                Complete information about your leave request
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Employee ID</label>
                  <p className="text-sm text-gray-600">{selectedLeave.employeeId}</p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Name</label>
                  <p className="text-sm text-gray-600">{selectedLeave.name}</p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Designation</label>
                  <p className="text-sm text-gray-600">{selectedLeave.designation}</p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Leave Type</label>
                  <p className="text-sm text-gray-600">{selectedLeave.leaveType}</p>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-medium mb-3">Approval Chain Details</h4>
                <div className="space-y-3">
                  {selectedLeave.approvalChain.map((approval, index) => (
                    <div key={index} className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
                      <div className="flex items-center gap-3">
                        {getApprovalStepIcon(approval.status)}
                        <div>
                          <p className="font-medium">
                            {approval.approver?.name || `Approver ${index + 1}`}
                          </p>
                          <p className="text-sm text-gray-600">
                            Level {index + 1}
                          </p>
                        </div>
                      </div>
                      <span className={`px-2 py-1 rounded ${
                        approval.status === 'Approved' ? 'bg-green-100 text-green-800' :
                        approval.status === 'Rejected' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'
                      }`}>
                        {approval.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setSelectedLeave(null)}>
                Close
              </Button>
              {canCancelLeave(selectedLeave.approvalChain) && (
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

      <Dialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
        <DialogContent className="max-w-2xl" aria-describedby="cancel-leave-description">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <XCircle className="w-5 h-5 text-red-600" />
              Cancel Leave Application
            </DialogTitle>
            <DialogDescription id="cancel-leave-description">
              Are you sure you want to cancel this leave application? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {selectedLeave && (
            <div className="bg-gray-50 p-4 rounded-lg">
              <p className="font-medium">{selectedLeave.leaveType}</p>
              <p className="text-sm text-gray-600">
                {selectedLeave.fullDay 
                  ? `${formatDate(selectedLeave.fullDay.from)} - ${formatDate(selectedLeave.fullDay.to)}`
                  : formatDate(selectedLeave.halfDay?.date)
                }
              </p>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCancelDialog(false)}>
              Keep Leave
            </Button>
            <Button variant="destructive" onClick={confirmCancelLeave}>
              Cancel Leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
};

export default LeaveList;
