import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
  Phone,
  ArrowUpDown,
  ChevronDown,
  Maximize2,
  RefreshCw
} from 'lucide-react';

import { useToast } from '@/hooks/use-toast';
import axios from 'axios';

const LeaveList = () => {
  const [leaves, setLeaves] = useState([]);
  const [filteredLeaves, setFilteredLeaves] = useState([]);
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [showExtensionDialog, setShowExtensionDialog] = useState(false);
  const [extensionType, setExtensionType] = useState('');
  const [extensionRemarks, setExtensionRemarks] = useState('');
  
  // Filter states
  const [filters, setFilters] = useState({
    leaveType: 'all',
    status: 'all',
    month: 'all',
    year: 'all',
    dateFrom: '',
    dateTo: '',
    sortBy: 'newest' // newest, oldest
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [cancellationReason, setCancellationReason] = useState('');
  const [uniqueLeaveTypes, setUniqueLeaveTypes] = useState([]);

  useEffect(() => {
    const fetchLeaves = async () => {
      setLoading(true);
      const token = localStorage.getItem('token');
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
        const response = await axios.get('http://localhost:5000/api/leaves', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (response.data && Array.isArray(response.data.leaves)) {
          setLeaves(response.data.leaves);
          setFilteredLeaves(response.data.leaves);
        } else {
          setLeaves([]);
          setFilteredLeaves([]);
          toast({
            title: "Error",
            description: "Invalid data format from server.",
            variant: "destructive"
          });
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

  useEffect(() => {
    if (leaves && leaves.length > 0) {
      const types = [...new Set(leaves.map(leave => leave.leaveType))];
      setUniqueLeaveTypes(types);
    }
  }, [leaves]);

  // Advanced filtering logic
  useEffect(() => {
    let filtered = [...leaves];

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(leave => 
        leave.leaveType.toLowerCase().includes(searchTerm.toLowerCase()) ||
        leave.reason.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (leave.employee?.name || '').toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Leave type filter
    if (filters.leaveType !== 'all') {
      filtered = filtered.filter(leave => leave.leaveType === filters.leaveType);
    }

    // Status filter
    if (filters.status !== 'all') {
      filtered = filtered.filter(leave => {
        const { status } = getLeaveStatus(leave);
        return status.toLowerCase() === filters.status.toLowerCase();
      });
    }

    // Month filter
    if (filters.month !== 'all') {
      filtered = filtered.filter(leave => {
        const leaveDate = new Date(leave.fullDay.from);
        return leaveDate.getMonth() === parseInt(filters.month);
      });
    }

    // Year filter
    if (filters.year !== 'all') {
      filtered = filtered.filter(leave => {
        const leaveDate = new Date(leave.fullDay.from);
        return leaveDate.getFullYear() === parseInt(filters.year);
      });
    }

    // Date range filter
    if (filters.dateFrom) {
      filtered = filtered.filter(leave => {
        const leaveDate = new Date(leave.fullDay.from);
        const filterDate = new Date(filters.dateFrom);
        return leaveDate >= filterDate;
      });
    }

    if (filters.dateTo) {
      filtered = filtered.filter(leave => {
        const leaveDate = new Date(leave.fullDay.from);
        const filterDate = new Date(filters.dateTo);
        return leaveDate <= filterDate;
      });
    }

    // Sorting
    filtered.sort((a, b) => {
      const dateA = new Date(a.createdAt);
      const dateB = new Date(b.createdAt);
      
      if (filters.sortBy === 'newest') {
        return dateB - dateA;
      } else {
        return dateA - dateB;
      }
    });

    setFilteredLeaves(filtered);
  }, [leaves, searchTerm, filters]);

  const getStatusBadge = (status) => {
    const statusConfig = {
      'Approved': { color: 'bg-green-100 text-green-800 border-green-300', icon: '✓' },
      'Rejected': { color: 'bg-red-100 text-red-800 border-red-300', icon: '✗' },
      'Partially Approved': { color: 'bg-yellow-100 text-yellow-800 border-yellow-300', icon: '◐' },
      'Partial': { color: 'bg-orange-100 text-orange-800 border-orange-300', icon: '◑' },
      'Pending': { color: 'bg-blue-100 text-blue-800 border-blue-300', icon: '⧗' },
      'Acknowledged': { color: 'bg-purple-100 text-purple-800 border-purple-300', icon: '✓' },
      'Cancelled': { color: 'bg-gray-100 text-gray-600 border-gray-300', icon: '🗑️' },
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
    if (leave.status === 'Cancelled') {
      return { status: 'Cancelled', variant: 'secondary' };
    }

    const approvalChain = Array.isArray(leave?.approvalChain) ? leave.approvalChain : [];

    if (approvalChain.length === 0) {
      return { status: leave.status || 'Pending', variant: 'outline' };
    }

    if (approvalChain.some(item => item.status === 'Rejected')) {
      return { status: 'Rejected', variant: 'destructive' };
    }

    if (approvalChain.some(item => item.status === 'Pending')) {
      return { status: 'Pending', variant: 'outline' };
    }

    const allApprovedOrEquivalent = approvalChain.every(item =>
      ['Approved', 'Partial', 'Partially Approved', 'Acknowledged'].includes(item.status)
    );

    if (allApprovedOrEquivalent) {
      return { status: 'Approved', variant: 'secondary' };
    }

    return { status: 'Pending', variant: 'outline' };
  };

  const canCancelLeave = (leave) => {
    if (leave.status === 'Cancelled') return false;
    
    const hasAnyRejection = leave.approvalChain.some(chain => 
      chain.status === "Rejected"
    );
    if (hasAnyRejection) return false;
    
    let endDate = null;
    
    if (leave.genre === 'full' && leave.fullDay) {
      endDate = leave.fullDay.to ? new Date(leave.fullDay.to) : new Date(leave.fullDay.from);
    } else if (leave.genre === 'half' && leave.halfDay) {
      endDate = new Date(leave.halfDay.date);
    } else if (leave.genre === 'short' && leave.shortLeave) {
      endDate = new Date(leave.shortLeave.date);
    }
    
    if (endDate) {
      endDate.setHours(23, 59, 59, 999);
      const currentDate = new Date();
      
      if (currentDate > endDate) {
        return false;
      }
    }
    
    return true;
  };

  // NEW: Check if leave can be extended
  const canExtendLeave = (leave) => {
    // Cannot extend if cancelled or rejected
    if (leave.status === 'Cancelled') return { canExtend: false, reason: 'Leave is cancelled' };
    
    const hasAnyRejection = leave.approvalChain.some(chain => chain.status === "Rejected");
    if (hasAnyRejection) return { canExtend: false, reason: 'Leave is rejected' };

    // Must be for today only
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const leaveDate = new Date(leave.fullDay.from);
    leaveDate.setHours(0, 0, 0, 0);
    
    if (leaveDate.getTime() !== today.getTime()) {
      return { canExtend: false, reason: 'Can only extend today\'s leave' };
    }

    // Must be single day
    if (leave.fullDay.to) {
      return { canExtend: false, reason: 'Can only extend single-day leaves' };
    }

    // Must be pending approval
    const isPending = leave.approvalChain.some(chain => chain.status === 'Pending');
    if (!isPending) {
      return { canExtend: false, reason: 'Leave must be pending approval' };
    }

    const fromDuration = leave.fullDay.fromDuration;
    const fromSession = leave.fullDay.fromSession;

    // Short leave can extend to half or full
    if (fromDuration === 'short') {
      return { 
        canExtend: true, 
        options: ['half', 'full'],
        current: { duration: fromDuration, session: fromSession }
      };
    }

    // Half day morning can extend to full
    if (fromDuration === 'half' && fromSession === 'forenoon') {
      return { 
        canExtend: true, 
        options: ['full'],
        current: { duration: fromDuration, session: fromSession }
      };
    }

    return { canExtend: false, reason: 'This leave type cannot be extended' };
  };

  const handleExtendLeave = (leave) => {
    const extensionCheck = canExtendLeave(leave);
    if (!extensionCheck.canExtend) {
      toast({
        title: "Cannot Extend",
        description: extensionCheck.reason,
        variant: "destructive"
      });
      return;
    }

    setSelectedLeave(leave);
    setShowExtensionDialog(true);
    setExtensionType('');
    setExtensionRemarks('');
  };

  const confirmExtendLeave = async () => {
    if (!extensionType) {
      toast({
        title: "Error",
        description: "Please select an extension type",
        variant: "destructive"
      });
      return;
    }

    try {
      const response = await axios.put(
        `http://localhost:5000/api/leaves/${selectedLeave._id}/extend`,
        {
          newDuration: extensionType,
          remarks: extensionRemarks.trim() || 'Extended leave duration'
        },
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        }
      );

      toast({
        title: "Leave Extended Successfully",
        description: response.data.message || `Leave extended to ${extensionType} day`,
      });

      // Refetch leaves
      const token = localStorage.getItem('token');
      const fetchResponse = await axios.get('http://localhost:5000/api/leaves', {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (fetchResponse.data && Array.isArray(fetchResponse.data.leaves)) {
        setLeaves(fetchResponse.data.leaves);
        setFilteredLeaves(fetchResponse.data.leaves);
      }

      setShowExtensionDialog(false);
      setSelectedLeave(null);
    } catch (error) {
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to extend leave",
        variant: "destructive"
      });
    }
  };

  const getCancelButtonInfo = (leave) => {
    if (leave.status === 'Cancelled') {
      return { text: 'Already Cancelled', disabled: true };
    }
    
    const hasAnyRejection = leave.approvalChain.some(chain => 
      chain.status === "Rejected"
    );
    if (hasAnyRejection) {
      return { text: 'Cannot Cancel (Rejected)', disabled: true };
    }
    
    let endDate = null;
    
    if (leave.fullDay?.to) {
      endDate = new Date(leave.fullDay.to);
    } else if (leave.fullDay?.from) {
      endDate = new Date(leave.fullDay.from);
    } else if (leave.halfDay?.date) {
      endDate = new Date(leave.halfDay.date);
    } else if (leave.shortLeave?.date) {
      endDate = new Date(leave.shortLeave.date);
    }
    
    if (endDate && !isNaN(endDate.getTime())) {
      endDate.setHours(23, 59, 59, 999);
      const currentDate = new Date();
      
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
    if (leave.genre === 'half') return 0.5;
    if (leave.genre === 'short') return 0.25;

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
          `http://localhost:5000/api/leaves/${selectedLeave._id}`, 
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
        
        const token = localStorage.getItem('token');
        const fetchResponse = await axios.get('http://localhost:5000/api/leaves', {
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

  const clearFilters = () => {
    setFilters({
      leaveType: 'all',
      status: 'all',
      month: 'all',
      year: 'all',
      dateFrom: '',
      dateTo: '',
      sortBy: 'newest'
    });
    setSearchTerm('');
  };

  const getMonths = () => {
    return [
      { value: '0', label: 'January' },
      { value: '1', label: 'February' },
      { value: '2', label: 'March' },
      { value: '3', label: 'April' },
      { value: '4', label: 'May' },
      { value: '5', label: 'June' },
      { value: '6', label: 'July' },
      { value: '7', label: 'August' },
      { value: '8', label: 'September' },
      { value: '9', label: 'October' },
      { value: '10', label: 'November' },
      { value: '11', label: 'December' }
    ];
  };

  const getYears = () => {
    const currentYear = new Date().getFullYear();
    return [
      { value: String(currentYear - 1), label: String(currentYear - 1) },
      { value: String(currentYear), label: String(currentYear) },
      { value: String(currentYear + 1), label: String(currentYear + 1) }
    ];
  };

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
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent mb-2">
            My Leave Applications
          </h1>
          <p className="text-gray-600">Track your leave requests and approval status</p>
        </div>

        {/* Professional Filter Section */}
        <Card className="mb-6 shadow-lg border-0 bg-white/80 backdrop-blur-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-xl">
                <Filter className="w-5 h-5 text-blue-600" />
                Filters & Search
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowFilters(!showFilters)}
                className="text-blue-600 hover:text-blue-700 hover:bg-blue-50"
              >
                <ChevronDown className={`w-4 h-4 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
                {showFilters ? 'Hide' : 'Show'} Filters
              </Button>
            </div>
          </CardHeader>
          
          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <CardContent className="space-y-6">
                  {/* Search Bar */}
                  <div>
                    <label className="text-sm font-medium mb-2 block text-gray-700">Search</label>
                    <Input
                      placeholder="Search by leave type, reason, or name..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                    />
                  </div>

                  {/* Filter Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Leave Type */}
                    <div>
                      <label className="text-sm font-medium mb-2 block text-gray-700">Leave Type</label>
                      <Select value={filters.leaveType} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, leaveType: value }))
                      }>
                        <SelectTrigger className="border-gray-300">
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

                    {/* Status */}
                    <div>
                      <label className="text-sm font-medium mb-2 block text-gray-700">Status</label>
                      <Select value={filters.status} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, status: value }))
                      }>
                        <SelectTrigger className="border-gray-300">
                          <SelectValue placeholder="All Status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Status</SelectItem>
                          <SelectItem value="pending">Pending</SelectItem>
                          <SelectItem value="approved">Approved</SelectItem>
                          <SelectItem value="rejected">Rejected</SelectItem>
                          <SelectItem value="cancelled">Cancelled</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Month */}
                    <div>
                      <label className="text-sm font-medium mb-2 block text-gray-700">Month</label>
                      <Select value={filters.month} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, month: value }))
                      }>
                        <SelectTrigger className="border-gray-300">
                          <SelectValue placeholder="All Months" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Months</SelectItem>
                          {getMonths().map(month => (
                            <SelectItem key={month.value} value={month.value}>
                              {month.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Year */}
                    <div>
                      <label className="text-sm font-medium mb-2 block text-gray-700">Year</label>
                      <Select value={filters.year} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, year: value }))
                      }>
                        <SelectTrigger className="border-gray-300">
                          <SelectValue placeholder="All Years" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Years</SelectItem>
                          {getYears().map(year => (
                            <SelectItem key={year.value} value={year.value}>
                              {year.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Date Range */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium mb-2 block text-gray-700">From Date</label>
                      <Input
                        type="date"
                        value={filters.dateFrom}
                        onChange={(e) => setFilters(prev => ({ ...prev, dateFrom: e.target.value }))}
                        className="border-gray-300"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block text-gray-700">To Date</label>
                      <Input
                        type="date"
                        value={filters.dateTo}
                        onChange={(e) => setFilters(prev => ({ ...prev, dateTo: e.target.value }))}
                        className="border-gray-300"
                      />
                    </div>
                  </div>

                  {/* Sort & Actions */}
                  <div className="flex flex-wrap items-center gap-4 pt-4 border-t">
                    <div className="flex items-center gap-2">
                      <ArrowUpDown className="w-4 h-4 text-gray-500" />
                      <label className="text-sm font-medium text-gray-700">Sort by:</label>
                      <Select value={filters.sortBy} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, sortBy: value }))
                      }>
                        <SelectTrigger className="w-40 border-gray-300">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="newest">Newest First</SelectItem>
                          <SelectItem value="oldest">Oldest First</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="ml-auto flex gap-2">
                      <Button 
                        variant="outline" 
                        onClick={clearFilters}
                        className="border-gray-300 hover:bg-gray-50"
                      >
                        <X className="w-4 h-4 mr-2" />
                        Clear All
                      </Button>
                      <Button 
                        className="bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        <Filter className="w-4 h-4 mr-2" />
                        Apply Filters ({filteredLeaves.length})
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>

        {/* Results Summary */}
        <div className="mb-4 text-sm text-gray-600">
          Showing <span className="font-semibold text-blue-600">{filteredLeaves.length}</span> of{' '}
          <span className="font-semibold">{leaves.length}</span> leave applications
        </div>

        {/* Leave Cards */}
        <div className="space-y-4">
          <AnimatePresence>
            {filteredLeaves && Array.isArray(filteredLeaves) ? (
              filteredLeaves.map((leave, index) => {
                const { status } = getLeaveStatus(leave);
                const canCancel = canCancelLeave(leave);
                const extensionCheck = canExtendLeave(leave);

                return (
                  <motion.div
                    key={leave._id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.3, delay: index * 0.05 }}
                  >
                    <Card className="shadow-md hover:shadow-xl transition-all duration-300 border-0 bg-white/90 backdrop-blur-sm">
                      <CardContent className="p-6">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="flex-1 space-y-3">
                            <div className="flex items-start justify-between">
                              <div>
                                <h3 className="font-semibold text-lg text-gray-900">
                                  {leave.leaveType === 'Emergency' ? 'Unplanned Leave' : leave.leaveType}
                                </h3>
                                <p className="text-sm text-gray-600">
                                  Applied on <span className="font-medium">{formatDate(leave.createdAt)}</span>
                                </p>
                              </div>
                              <span className={`inline-block px-3 py-1.5 rounded-full font-medium text-sm ${
                                status === 'Approved' ? 'bg-green-100 text-green-800 border border-green-200' : 
                                status === 'Rejected' ? 'bg-red-100 text-red-800 border border-red-200' : 
                                status === 'Cancelled' ? 'bg-gray-100 text-gray-800 border border-gray-200' :
                                'bg-yellow-100 text-yellow-800 border border-yellow-200'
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
                            
                            {/* Extension Button */}
                            {extensionCheck.canExtend && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleExtendLeave(leave)}
                                className="border-blue-500 text-blue-600 hover:bg-blue-50"
                              >
                                <Maximize2 className="w-4 h-4 mr-1" />
                                Extend Leave
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="mt-6 pt-4 border-t border-gray-200">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 bg-gradient-to-r from-gray-50 to-blue-50 rounded-lg">
                            <p className="text-sm font-bold text-gray-800">
                              {(() => {
                                if (leave.status === 'Cancelled') return "🚫 Leave Cancelled";
                                const { status } = getLeaveStatus(leave);
                                if (status === 'Approved') return "✅ Leave Fully Approved";
                                if (status === 'Rejected') return "❌ Leave Rejected";
                                if (status === 'Partially Approved') return "🔶 Leave Partially Approved";
                                if (status === 'Pending') return "⏳ Leave Pending Approval";
                                return "— Status Unknown —";
                              })()}
                            </p>
                            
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
                                background: "linear-gradient(90deg, transparent 0%, #3b82f6 50%, transparent 100%)",
                                backgroundSize: "200% 100%"
                              }}
                            >
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedLeave(leave)}
                                className="font-bold relative z-10 text-blue-600 border-blue-400 hover:bg-blue-50 hover:text-blue-700 transition-all"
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
            <Card className="shadow-md">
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

      {/* Extension Dialog */}
      <Dialog open={showExtensionDialog} onOpenChange={setShowExtensionDialog}>
        <DialogContent className="max-w-md" aria-describedby="extend-leave-description">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Maximize2 className="w-5 h-5 text-blue-600" />
              Extend Leave Duration
            </DialogTitle>
            <DialogDescription id="extend-leave-description">
              Extend your same-day leave to a longer duration
            </DialogDescription>
          </DialogHeader>

          {selectedLeave && (() => {
            const extensionCheck = canExtendLeave(selectedLeave);
            return (
              <div className="space-y-4">
                <div className="bg-blue-50 p-4 rounded-lg">
                  <p className="text-sm font-medium text-blue-900">Current Leave</p>
                  <p className="text-sm text-blue-700">
                    {selectedLeave.fullDay.fromDuration === 'short' ? 'Short Leave' : 'Half Day'} - {selectedLeave.fullDay.fromSession}
                  </p>
                  <p className="text-xs text-blue-600 mt-1">
                    Date: {formatDate(selectedLeave.fullDay.from)}
                  </p>
                </div>

                <div>
                  <Label>Extend To <span className="text-red-500">*</span></Label>
                  <Select value={extensionType} onValueChange={setExtensionType}>
                    <SelectTrigger className="mt-2">
                      <SelectValue placeholder="Select extension type" />
                    </SelectTrigger>
                    <SelectContent>
                      {extensionCheck.options?.map(option => (
                        <SelectItem key={option} value={option}>
                          {option === 'half' ? 'Half Day' : 'Full Day'}
                          {option === 'half' && ' (+0.25 days)'}
                          {option === 'full' && selectedLeave.fullDay.fromDuration === 'short' && ' (+0.75 days)'}
                          {option === 'full' && selectedLeave.fullDay.fromDuration === 'half' && ' (+0.5 days)'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {extensionType && (
                  <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                    <p className="text-xs font-medium text-amber-900 mb-1">Balance Impact:</p>
                    <p className="text-xs text-amber-700">
                      {(() => {
                        let deduction = 0;
                        if (selectedLeave.fullDay.fromDuration === 'short' && extensionType === 'half') deduction = 0.25;
                        if (selectedLeave.fullDay.fromDuration === 'short' && extensionType === 'full') deduction = 0.75;
                        if (selectedLeave.fullDay.fromDuration === 'half' && extensionType === 'full') deduction = 0.5;
                        return `Additional ${deduction} day(s) will be deducted from your leave balance`;
                      })()}
                    </p>
                  </div>
                )}

                <div>
                  <Label>Remarks (Optional)</Label>
                  <Textarea
                    placeholder="Reason for extending leave..."
                    value={extensionRemarks}
                    onChange={(e) => setExtensionRemarks(e.target.value)}
                    className="mt-2 min-h-20"
                    maxLength={200}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    {extensionRemarks.length}/200 characters
                  </p>
                </div>
              </div>
            );
          })()}

          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => {
                setShowExtensionDialog(false);
                setExtensionType('');
                setExtensionRemarks('');
              }}
            >
              Cancel
            </Button>
            <Button 
              onClick={confirmExtendLeave}
              disabled={!extensionType}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              Confirm Extension
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Dialog (existing) */}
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
 
    </main>
  );
};
export default LeaveList;