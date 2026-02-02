import React, { useState, useEffect, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import axios from 'axios';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
  Eye,
  Users,
  ChevronUp,
  ChevronDown,
  Undo,
  Check,
  ArrowUpDown,
  X as XIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const ApprovalPage = () => {
  const { user, loading: authLoading } = useContext(AuthContext);
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [activeTab, setActiveTab] = useState('pending');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [showHeader, setShowHeader] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDates, setSelectedDates] = useState([]);
  const { toast } = useToast();

  // Filter states
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({
    month: 'all',
    year: 'all',
    dateFrom: '',
    dateTo: '',
    sortBy: 'newest'
  });

  // Bulk approval states (CEO only)
  const [selectedLeaves, setSelectedLeaves] = useState([]);
  const [showBulkApprovalDialog, setShowBulkApprovalDialog] = useState(false);
  const [bulkRemarks, setBulkRemarks] = useState('');
  
  // ✅ NEW: CEO Panel View States (HR only)
  const [viewMode, setViewMode] = useState('my-approvals'); // 'my-approvals' or 'ceo-panel'
  const [ceoPanelApprovals, setCeoPanelApprovals] = useState([]);
  const [ceoInfo, setCeoInfo] = useState(null);

  const fixedHolidays = [
    new Date(2025, 0, 26),
    new Date(2025, 2, 14),
    new Date(2025, 7, 15),
    new Date(2025, 9, 2),
    new Date(2025, 9, 21),
    new Date(2025, 9, 22),
    new Date(2025, 10, 5),
  ];

  const isHoliday = (date) => date.getDay() === 0 || fixedHolidays.some(h => h.toDateString() === date.toDateString());

  useEffect(() => {
    if (!authLoading && user) {
      fetchApprovals();
    }
  }, [authLoading, user]);

  const fetchApprovals = async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/leaves/my-approvals`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      setApprovals(response.data.leaves || []);
    } catch (err) {
      console.error("Fetch approvals error:", err.response ? err.response.data : err.message);
      toast({
        title: "Error",
        description: 'Failed to fetch approvals. Check server connection or authentication.',
        variant: "destructive"
      });
      setApprovals([]);
    } finally {
      setLoading(false);
    }
  };

  // ✅ NEW: Fetch CEO Panel for HR
  const fetchCEOPanelForHR = async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/leaves/ceo-panel-for-hr`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      setCeoPanelApprovals(response.data.leaves || []);
      setCeoInfo(response.data.ceoInfo);
    } catch (err) {
      console.error("Fetch CEO panel error:", err.response ? err.response.data : err.message);
      toast({
        title: "Error",
        description: 'Failed to fetch CEO panel. Check permissions.',
        variant: "destructive"
      });
      setCeoPanelApprovals([]);
    } finally {
      setLoading(false);
    }
  };

  const getLeaveDays = (leave, useApproved = true) => {
    if (useApproved && leave.approvedDates && leave.approvedDates.length > 0) {
      return leave.approvedDates.map(d => ({
        date: typeof d.date === 'string' ? d.date : new Date(d.date).toISOString().split('T')[0],
        duration: d.duration,
        session: d.session || ''
      }));
    }

    const days = [];
    const fromDate = new Date(leave.fullDay.from);
    const toDate = leave.fullDay.to ? new Date(leave.fullDay.to) : fromDate;
    
    fromDate.setUTCHours(0, 0, 0, 0);
    toDate.setUTCHours(0, 0, 0, 0);
    
    let current = new Date(fromDate);

    while (current <= toDate) {
      const isFromOrToDate = current.getTime() === fromDate.getTime() || 
                             current.getTime() === toDate.getTime();
      
      const isWorkingDay = !isHoliday(current);
      const allowNonWorkingDay = leave.leaveType?.toLowerCase() === 'medical' || 
                                 leave.leaveType?.toLowerCase().includes('restricted');
      
      if (isWorkingDay || (allowNonWorkingDay && isFromOrToDate)) {
        let duration = 'full';
        let session = '';
        
        if (current.getTime() === fromDate.getTime()) {
          duration = leave.fullDay.fromDuration || 'full';
          session = leave.fullDay.fromSession || '';
        } else if (current.getTime() === toDate.getTime() && leave.fullDay.to) {
          duration = leave.fullDay.toDuration || 'full';
          session = leave.fullDay.toSession || '';
        }
        
        days.push({
          date: current.toISOString().split('T')[0],
          duration,
          session
        });
      }
      current.setDate(current.getDate() + 1);
    }
    return days;
  };

  const calculateDays = (daysList) => {
    return daysList.reduce((sum, d) => {
      if (d.duration === 'full') return sum + 1;
      if (d.duration === 'half') return sum + 0.5;
      if (d.duration === 'short') return sum + 0.25;
      return sum;
    }, 0);
  };

  // ✅ UPDATED: categorizeApprovals with CEO panel support
  const categorizeApprovals = (approvalsList, isCEOPanel = false) => {
    const userId = user.id;
    const pending = [];
    const past = [];
    
    approvalsList.forEach(approval => {
      const chain = approval.approvalChain || [];
      
      if (isCEOPanel) {
        // For CEO panel view by HR
        const ceoApproval = chain.find(c => c.approver.loginType === 'CEO');
        if (!ceoApproval) return;
        
        const isPending = ceoApproval.status === 'Pending';
        
        // Check if all previous approvers have approved
        const ceoIndex = chain.findIndex(c => c.approver.loginType === 'CEO');
        const previousApproved = chain.slice(0, ceoIndex).every(c => 
          c.status === 'Approved' || c.status === 'Partial' || c.status === 'Acknowledged'
        );
        
        if (isPending && previousApproved) {
          pending.push(approval);
        } else if (!isPending) {
          past.push(approval);
        }
      } else {
        // Original logic for my approvals
        const myIndex = chain.findIndex(c => c.approver._id.toString() === userId);
        
        if (myIndex === -1) return;
        
        const userChain = chain[myIndex];
        const isPending = userChain.status === 'Pending';
        
        const previousApproved = chain.slice(0, myIndex).every(c => 
          c.status === 'Approved' || c.status === 'Partial' || c.status === 'Acknowledged'
        );
        
        if (isPending && previousApproved) {
          pending.push(approval);
        } else if (!isPending) {
          past.push(approval);
        }
      }
    });
    
    return { pending, past };
  };

  // ✅ UPDATED: Use viewMode to determine which approvals to show
  const categorizedApprovals = viewMode === 'ceo-panel' 
    ? categorizeApprovals(ceoPanelApprovals, true)
    : categorizeApprovals(approvals, false);
    
  const currentApprovals = activeTab === 'pending' ? categorizedApprovals.pending : categorizedApprovals.past;

  // Advanced filtering with month/year/date/sort
  const getFilteredApprovals = () => {
    let filtered = [...currentApprovals];

    // Category filter
    const genreLower = selectedCategory.toLowerCase();
    if (selectedCategory !== 'all') {
      filtered = filtered.filter(approval => {
        const approvalGenre = approval.genre.toLowerCase();
        if (selectedCategory === 'short' && approvalGenre === 'short') return true;
        if (selectedCategory === 'half' && approvalGenre === 'half') return true;
        if (selectedCategory === 'full' && !approval.fullDay.to && approvalGenre === 'full') return true;
        if (selectedCategory === 'multiple' && approval.fullDay.to && approvalGenre === 'full') return true;
        if (selectedCategory === 'medical' && approval.leaveType.toLowerCase() === 'medical') return true;
        return false;
      });
    }

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(approval =>
        approval.name.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Month filter
    if (filters.month !== 'all') {
      filtered = filtered.filter(approval => {
        const leaveDate = new Date(approval.fullDay.from);
        return leaveDate.getMonth() === parseInt(filters.month);
      });
    }

    // Year filter
    if (filters.year !== 'all') {
      filtered = filtered.filter(approval => {
        const leaveDate = new Date(approval.fullDay.from);
        return leaveDate.getFullYear() === parseInt(filters.year);
      });
    }

    // Date range filter
    if (filters.dateFrom) {
      filtered = filtered.filter(approval => {
        const leaveDate = new Date(approval.fullDay.from);
        const filterDate = new Date(filters.dateFrom);
        return leaveDate >= filterDate;
      });
    }

    if (filters.dateTo) {
      filtered = filtered.filter(approval => {
        const leaveDate = new Date(approval.fullDay.from);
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

    return filtered;
  };

  const filteredApprovals = getFilteredApprovals();

  const handleReviewLeave = (leave) => {
    setSelectedLeave(leave);
    
    const availableDays = leave.approvedDates && leave.approvedDates.length > 0
      ? leave.approvedDates.map(d => ({
          date: d.date,
          duration: d.duration,
          session: d.session || ''
        }))
      : getLeaveDays(leave, false);
    
    setSelectedDates(availableDays);
    setRemarks('');
    setReviewDialogOpen(true);
  };

  const handleUndo = async (leave) => {
    try {
      await axios.put(`${import.meta.env.VITE_APP_API_URL}/leaves/${leave._id}/undo`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      toast({
        title: "Undo Successful",
        description: "The approval has been undone and set back to pending.",
      });
      fetchApprovals();
    } catch (err) {
      toast({
        title: "Error",
        description: err.response?.data?.message || 'Failed to undo approval',
        variant: "destructive"
      });
    }
  };

  const toggleDateSelection = (dateObj) => {
    const exists = selectedDates.some(d => d.date === dateObj.date);
    if (exists) {
      setSelectedDates(selectedDates.filter(d => d.date !== dateObj.date));
    } else {
      setSelectedDates([...selectedDates, dateObj]);
    }
  };

  // Bulk approval functions (CEO only)
  const isCEO = user?.loginType === 'CEO';

  const toggleSelectLeave = (leaveId) => {
    setSelectedLeaves(prev => 
      prev.includes(leaveId) 
        ? prev.filter(id => id !== leaveId)
        : [...prev, leaveId]
    );
  };

  const toggleSelectAll = () => {
    if (selectedLeaves.length === filteredApprovals.length) {
      setSelectedLeaves([]);
    } else {
      setSelectedLeaves(filteredApprovals.map(a => a._id));
    }
  };

  const handleBulkApproval = () => {
    if (selectedLeaves.length === 0) {
      toast({
        title: "No Leaves Selected",
        description: "Please select at least one leave to approve",
        variant: "destructive"
      });
      return;
    }
    setShowBulkApprovalDialog(true);
  };

  const confirmBulkApproval = async () => {
    try {
      const approvalPromises = selectedLeaves.map(leaveId => {
        const leave = approvals.find(a => a._id === leaveId);
        const availableDays = leave.approvedDates && leave.approvedDates.length > 0
          ? leave.approvedDates
          : getLeaveDays(leave, false);

        return axios.put(
          `${import.meta.env.VITE_APP_API_URL}/leaves/${leaveId}/approve`,
          {
            approvedDates: availableDays,
            rejectedDates: [],
            remarks: bulkRemarks.trim() || 'Bulk approved by CEO'
          },
          {
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
          }
        );
      });

      await Promise.all(approvalPromises);

      toast({
        title: "Bulk Approval Successful",
        description: `${selectedLeaves.length} leave request(s) approved successfully`,
      });

      setSelectedLeaves([]);
      setBulkRemarks('');
      setShowBulkApprovalDialog(false);
      fetchApprovals();
    } catch (err) {
      console.error('Bulk approval error:', err);
      toast({
        title: "Error",
        description: err.response?.data?.message || 'Failed to approve some leaves',
        variant: "destructive"
      });
    }
  };

  const handleApproveReject = async () => {
    try {
      const isHR = user?.employeeId === "123456";

      const availableDays = selectedLeave.approvedDates && selectedLeave.approvedDates.length > 0
        ? selectedLeave.approvedDates.map(d => ({
            date: d.date,
            duration: d.duration,
            session: d.session || ''
          }))
        : getLeaveDays(selectedLeave, false);

      if (isHR) {
        await axios.put(`${import.meta.env.VITE_APP_API_URL}/leaves/${selectedLeave._id}/approve`, {
          approvedDates: availableDays,
          rejectedDates: [],
          remarks: remarks.trim() || 'Acknowledged by HR'
        }, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        
        toast({
          title: "Leave Acknowledged",
          description: "Leave request has been acknowledged successfully"
        });
        setReviewDialogOpen(false);
        setSelectedLeave(null);
        fetchApprovals();
        return;
      }

      const rejectedDates = availableDays.filter(d => 
        !selectedDates.some(s => s.date === d.date)
      );

      const invalidSelectedDates = selectedDates.filter(selected => 
        !availableDays.some(avail => avail.date === selected.date)
      );
      
      if (invalidSelectedDates.length > 0) {
        toast({
          title: "Invalid Selection",
          description: "Cannot approve dates that were already rejected by previous approver",
          variant: "destructive"
        });
        return;
      }

      if (rejectedDates.length > 0 && !remarks.trim()) {
        toast({
          title: "Remarks Required",
          description: "Please provide remarks when rejecting any dates",
          variant: "destructive"
        });
        return;
      }

      let actionType;
      if (rejectedDates.length === 0 && selectedDates.length > 0) {
        actionType = 'Approved';
      } else if (selectedDates.length === 0) {
        actionType = 'Rejected';
      } else {
        actionType = 'Partial';
      }

      await axios.put(`${import.meta.env.VITE_APP_API_URL}/leaves/${selectedLeave._id}/approve`, {
        approvedDates: selectedDates,
        rejectedDates,
        remarks: remarks.trim() || 'N/A'
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });

      const successMessage = actionType === 'Approved' 
        ? 'All dates approved successfully'
        : actionType === 'Rejected'
        ? 'Leave request rejected'
        : `${selectedDates.length} date(s) approved, ${rejectedDates.length} date(s) rejected`;

      toast({
        title: `Leave ${actionType}`,
        description: successMessage,
        variant: actionType === 'Rejected' ? 'destructive' : 'default'
      });
      
      setReviewDialogOpen(false);
      setSelectedLeave(null);
      fetchApprovals();
    } catch (err) {
      console.error('Approval error:', err);
      toast({
        title: "Error",
        description: err.response?.data?.message || 'Failed to process approval',
        variant: "destructive"
      });
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const formatDuration = (leave) => {
    const daysList = getLeaveDays(leave, false);
    const days = calculateDays(daysList);
    
    if (!leave.fullDay.to) {
      const dur = leave.fullDay.fromDuration || 'full';
      const ses = leave.fullDay.fromSession ? ` (${leave.fullDay.fromSession})` : '';
      return dur === 'full' ? 'Full Day' : dur === 'half' ? `Half Day${ses}` : `Short Leave${ses}`;
    }
    return `${days} days`;
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'Pending': return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'Approved': return 'bg-green-100 text-green-800 border-green-200';
      case 'Rejected': return 'bg-red-100 text-red-800 border-red-200';
      default: return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getCategoryIcon = (genre) => {
    const genreLower = genre.toLowerCase();
    switch (genreLower) {
      case 'short': return <Clock className="h-4 w-4" />;
      case 'half': return <AlertCircle className="h-4 w-4" />;
      case 'full': return <Calendar className="h-4 w-4" />;
      default: return <FileText className="h-4 w-4" />;
    }
  };

  const isSameMonth = (date1, date2) => {
    return date1.getMonth() === date2.getMonth() && date1.getFullYear() === date2.getFullYear();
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

  const clearFilters = () => {
    setFilters({
      month: 'all',
      year: 'all',
      dateFrom: '',
      dateTo: '',
      sortBy: 'newest'
    });
    setSearchTerm('');
    setSelectedCategory('all');
  };

  // ✅ UPDATED: renderApprovalCard with CEO panel view support
  const renderApprovalCard = (approval) => {
    const userId = user.id;
    const isHR = user?.employeeId === "123456";
    const isCEOPanelView = viewMode === 'ceo-panel';
    
    let userApproval, approvalStatus, showUndo, isPending;
    
    if (isCEOPanelView) {
      // CEO panel view - find CEO's approval status
      userApproval = approval.approvalChain.find(chain => chain.approver.loginType === 'CEO');
      approvalStatus = userApproval ? userApproval.status : 'Unknown';
      showUndo = false; // HR cannot undo CEO's actions
      isPending = approvalStatus === 'Pending';
    } else {
      // Normal my-approvals view
      userApproval = approval.approvalChain.find(chain => chain.approver._id.toString() === userId);
      approvalStatus = userApproval ? userApproval.status : 'Unknown';
      showUndo = approvalStatus !== 'Pending' && isSameMonth(new Date(approval.updatedAt), new Date());
      isPending = approvalStatus === 'Pending';
    }
    
    const isSelected = selectedLeaves.includes(approval._id);

    return (
      <Card key={approval._id} className={`p-6 hover:shadow-lg transition-all duration-200 border ${isSelected ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-start gap-3 flex-1">
            {/* CEO Bulk Selection Checkbox - ONLY in normal view, not CEO panel view */}
            {!isCEOPanelView && isCEO && activeTab === 'pending' && isPending && (
              <Checkbox
                checked={isSelected}
                onCheckedChange={() => toggleSelectLeave(approval._id)}
                className="mt-1"
              />
            )}
            
            <div className="space-y-1 flex-1">
              <div className="flex items-center gap-2 text-lg font-semibold">
                <User className="h-5 w-5 text-blue-600" />
                {approval.name}
              </div>
              <div className="flex items-center gap-4 text-sm text-gray-600">
                <span className="flex items-center gap-1">
                  <Building2 className="h-4 w-4" />
                  {approval.designation}
                </span>
                <span>ID: {approval.employeeId}</span>
              </div>
              {/* Display Applied Date */}
              <div className="text-xs text-gray-500">
                Applied on: <span className="font-medium">{formatDate(approval.createdAt)}</span>
              </div>
              {/* CEO Panel View - Show who the approver is */}
              {isCEOPanelView && userApproval && (
                <div className="text-xs text-purple-600 bg-purple-50 px-2 py-1 rounded inline-block mt-1">
                  CEO: {userApproval.approver.name}
                </div>
              )}
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <div className={`px-3 py-1 rounded-full text-xs font-medium border ${getStatusColor(approvalStatus)}`}>
              {approvalStatus}
            </div>
            {isPending ? (
              isCEOPanelView ? (
                // HR viewing CEO panel - Show disabled button with tooltip
                <div className="relative group">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    disabled
                    className="text-gray-400 border-gray-300 cursor-not-allowed"
                  >
                    <Eye className="h-4 w-4 mr-1" />
                    View Only
                  </Button>
                  <div className="absolute bottom-full right-0 mb-2 hidden group-hover:block bg-gray-900 text-white text-xs rounded py-1 px-2 whitespace-nowrap z-10">
                    This is CEO's approval - View only
                  </div>
                </div>
              ) : (
                // Normal approval view
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => handleReviewLeave(approval)}
                  className="text-blue-600 border-blue-200 hover:bg-blue-50"
                >
                  <Eye className="h-4 w-4 mr-1" />
                  Review
                </Button>
              )
            ) : (
              <>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => {
                    setSelectedLeave(approval);
                    setReviewDialogOpen(true);
                  }}
                  className="text-gray-600 border-gray-200 hover:bg-gray-50"
                >
                  <Eye className="h-4 w-4 mr-1" />
                  View Details
                </Button>
                {showUndo && !isCEOPanelView && (
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={() => handleUndo(approval)}
                    className="text-gray-600 hover:text-blue-600"
                  >
                    <Undo className="h-4 w-4 mr-1" />
                    Undo
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
        
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                {getCategoryIcon(approval.genre)}
                <span className="font-medium">{approval.leaveType} Leave</span>
                <div className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs">
                  {approval.genre}
                </div>
              </div>
              
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <Calendar className="h-4 w-4" />
                <span>
                  {formatDate(approval.fullDay.from)}
                  {approval.fullDay.to && ` - ${formatDate(approval.fullDay.to)}`}
                </span>
              </div>
              
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <Clock className="h-4 w-4" />
                <span>{formatDuration(approval)}</span>
              </div>
            </div>
            
            <div className="space-y-2">
              <div className="text-sm">
                <span className="font-medium text-gray-600">Reason: </span>{approval.reason}
              </div>
              
              {approval.emergencyContact && (
                <div className="text-sm text-gray-600">
                  <span className="font-medium">Emergency Contact: </span>{approval.emergencyContact}
                </div>
              )}
              <div className="text-sm text-gray-600">
                <span className="font-medium">Charge Given To: </span>{approval.chargeGivenTo?.name || 'N/A'}
              </div>
            </div>
          </div>

          {!isPending && (approval.approvedDates?.length > 0 || approval.rejectedDates?.length > 0) && (
            <div className="pt-2 border-t border-gray-200 space-y-2">
              {approval.approvedDates && approval.approvedDates.length > 0 && (
                <div className="text-sm">
                  <span className="font-medium text-green-600">✓ Approved Dates ({approval.approvedDates.length}): </span>
                  <span className="text-gray-600">
                    {calculateDays(approval.approvedDates)} days
                  </span>
                </div>
              )}
              {approval.rejectedDates && approval.rejectedDates.length > 0 && (
                <div className="text-sm">
                  <span className="font-medium text-red-600">✗ Rejected Dates ({approval.rejectedDates.length}): </span>
                  <span className="text-gray-600">
                    {calculateDays(approval.rejectedDates)} days
                  </span>
                </div>
              )}
            </div>
          )}

          {!isPending && userApproval?.remarks && (
            <div className="pt-2 border-t border-gray-200">
              <div className="text-sm">
                <span className="font-medium text-gray-600">
                  {isCEOPanelView ? "CEO's Remarks: " : "Your Remarks: "}
                </span>
                {userApproval.remarks}
              </div>
            </div>
          )}
        </div>
      </Card>
    );
  };

  if (loading || authLoading || !user) return <div className="min-h-screen flex items-center justify-center text-gray-600">Loading...</div>;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-purple-50 to-blue-50 overflow-y-auto">
      <div className="container mx-auto p-6 space-y-6 pb-20">
        {showHeader && (
          <>
            <div className="space-y-2">
              <h1 className="text-4xl font-bold bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent">
                Leave Approvals Management
              </h1>
              <p className="text-gray-600">Review and manage leave requests from your team members</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="p-4 bg-yellow-50 border-yellow-200">
                <div className="text-sm font-medium text-yellow-800 mb-1">Pending Approvals</div>
                <div className="text-2xl font-bold text-yellow-900">
                  {categorizedApprovals.pending.length}
                </div>
                <p className="text-xs text-yellow-700 mt-1">Awaiting your action</p>
              </Card>
              
              <Card className="p-4 bg-green-50 border-green-200">
                <div className="text-sm font-medium text-green-800 mb-1">Approved This Month</div>
                <div className="text-2xl font-bold text-green-900">
                  {categorizedApprovals.past.filter(a => {
                    const userApproval = a.approvalChain.find(
                      chain => chain.approver._id.toString() === user.id
                    );
                    if (!userApproval || 
                        (userApproval.status !== 'Approved' && 
                         userApproval.status !== 'Partial' && 
                         userApproval.status !== 'Acknowledged')) return false;
                    
                    const updatedDate = new Date(a.updatedAt);
                    const currentDate = new Date();
                    return updatedDate.getMonth() === currentDate.getMonth() && 
                           updatedDate.getFullYear() === currentDate.getFullYear();
                  }).length}
                </div>
                <p className="text-xs text-green-700 mt-1">Actions completed</p>
              </Card>
              
              <Card className="p-4 bg-red-50 border-red-200">
                <div className="text-sm font-medium text-red-800 mb-1">Rejected This Month</div>
                <div className="text-2xl font-bold text-red-900">
                  {categorizedApprovals.past.filter(a => {
                    const userApproval = a.approvalChain.find(
                      chain => chain.approver._id.toString() === user.id
                    );
                    if (!userApproval || userApproval.status !== 'Rejected') return false;
                    
                    const updatedDate = new Date(a.updatedAt);
                    const currentDate = new Date();
                    return updatedDate.getMonth() === currentDate.getMonth() && 
                           updatedDate.getFullYear() === currentDate.getFullYear();
                  }).length}
                </div>
                <p className="text-xs text-red-700 mt-1">Requests rejected</p>
              </Card>
            </div>
          </>
        )}
        
        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={() => setShowHeader(!showHeader)}
            className="flex items-center gap-2"
          >
            {showHeader ? (
              <>
                <ChevronUp className="h-4 w-4" /> Hide Header
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" /> Show Header
              </>
            )}
          </Button>
        </div>

        {/* ✅ NEW: View Mode Toggle (HR Only) + Pending/Past Tabs */}
        <div className="space-y-4">
          {/* View Mode Toggle (HR Only) */}
          {user?.employeeId === "123456" && (
            <div className="flex space-x-1 bg-purple-100 p-1 rounded-lg max-w-lg">
              <button
                onClick={() => {
                  setViewMode('my-approvals');
                  fetchApprovals();
                }}
                className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  viewMode === 'my-approvals' 
                    ? 'bg-white text-gray-900 shadow-sm' 
                    : 'text-gray-700 hover:text-gray-900'
                }`}
              >
                <User className="h-4 w-4" />
                My Approvals
              </button>
              <button
                onClick={() => {
                  setViewMode('ceo-panel');
                  fetchCEOPanelForHR();
                }}
                className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  viewMode === 'ceo-panel' 
                    ? 'bg-white text-gray-900 shadow-sm' 
                    : 'text-gray-700 hover:text-gray-900'
                }`}
              >
                <Building2 className="h-4 w-4" />
                CEO Panel View
              </button>
            </div>
          )}

          {/* Pending/Past Tabs */}
          <div className="flex space-x-1 bg-gray-100 p-1 rounded-lg max-w-md">
            <button
              onClick={() => setActiveTab('pending')}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                activeTab === 'pending' 
                  ? 'bg-white text-gray-900 shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <AlertCircle className="h-4 w-4" />
              Pending {viewMode === 'ceo-panel' ? 'for CEO' : 'Approvals'}
            </button>
            <button
              onClick={() => setActiveTab('past')}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                activeTab === 'past' 
                  ? 'bg-white text-gray-900 shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              Past {viewMode === 'ceo-panel' ? 'CEO' : ''} Approvals
            </button>
          </div>
        </div>

        {/* ✅ NEW: CEO Panel View Info Banner */}
        {viewMode === 'ceo-panel' && (
          <Card className="p-4 bg-gradient-to-r from-purple-50 to-blue-50 border-purple-200">
            <div className="flex items-start gap-3">
              <Building2 className="w-5 h-5 text-purple-600 mt-0.5" />
              <div className="flex-1">
                <h3 className="font-semibold text-purple-900">CEO Panel View (Read-Only)</h3>
                <p className="text-sm text-purple-700 mt-1">
                  You are viewing requests that are in CEO's approval queue. 
                  {ceoInfo && <span className="font-medium"> CEO: {ceoInfo.name} ({ceoInfo.employeeId})</span>}
                </p>
                <p className="text-xs text-purple-600 mt-1">
                  You can view details but cannot approve/reject. These actions are reserved for the CEO.
                </p>
              </div>
            </div>
          </Card>
        )}

        {/* Professional Filter Section */}
        <Card className="shadow-lg border-0 bg-white/80 backdrop-blur-sm">
          <div className="p-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-lg font-semibold">
                <Filter className="w-5 h-5 text-purple-600" />
                Filters & Search
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowFilters(!showFilters)}
                className="text-purple-600 hover:text-purple-700 hover:bg-purple-50"
              >
                <ChevronDown className={`w-4 h-4 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
                {showFilters ? 'Hide' : 'Show'} Filters
              </Button>
            </div>

            <AnimatePresence>
              {showFilters && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  {/* Search */}
                  <div>
                    <label className="text-sm font-medium mb-2 block">Search by Name</label>
                    <Input
                      placeholder="Search employee name..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="max-w-md"
                    />
                  </div>

                  {/* Filter Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Category */}
                    <div>
                      <label className="text-sm font-medium mb-2 block">Category</label>
                      <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Requests</SelectItem>
                          <SelectItem value="short">Short Leave</SelectItem>
                          <SelectItem value="half">Half Day Leave</SelectItem>
                          <SelectItem value="full">Full Day Leave</SelectItem>
                          <SelectItem value="multiple">Multiple Day Leave</SelectItem>
                          <SelectItem value="medical">Medical Leave</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Month */}
                    <div>
                      <label className="text-sm font-medium mb-2 block">Month</label>
                      <Select value={filters.month} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, month: value }))
                      }>
                        <SelectTrigger>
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
                      <label className="text-sm font-medium mb-2 block">Year</label>
                      <Select value={filters.year} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, year: value }))
                      }>
                        <SelectTrigger>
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

                    {/* Sort */}
                    <div>
                      <label className="text-sm font-medium mb-2 block">Sort By</label>
                      <Select value={filters.sortBy} onValueChange={(value) => 
                        setFilters(prev => ({ ...prev, sortBy: value }))
                      }>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="newest">Newest First</SelectItem>
                          <SelectItem value="oldest">Oldest First</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Date Range */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium mb-2 block">From Date</label>
                      <Input
                        type="date"
                        value={filters.dateFrom}
                        onChange={(e) => setFilters(prev => ({ ...prev, dateFrom: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">To Date</label>
                      <Input
                        type="date"
                        value={filters.dateTo}
                        onChange={(e) => setFilters(prev => ({ ...prev, dateTo: e.target.value }))}
                      />
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex justify-end gap-2 pt-4 border-t">
                    <Button 
                      variant="outline" 
                      onClick={clearFilters}
                    >
                      <XIcon className="w-4 h-4 mr-2" />
                      Clear All
                    </Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </Card>

        {/* CEO Bulk Approval Section - ONLY in normal view, not CEO panel */}
        {!viewMode.includes('ceo-panel') && isCEO && activeTab === 'pending' && filteredApprovals.length > 0 && (
          <Card className="p-4 bg-gradient-to-r from-purple-50 to-blue-50 border-purple-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={selectedLeaves.length === filteredApprovals.length}
                  onCheckedChange={toggleSelectAll}
                />
                <span className="font-medium">
                  {selectedLeaves.length === 0 
                    ? 'Select all pending leaves' 
                    : `${selectedLeaves.length} leave(s) selected`}
                </span>
              </div>
              <Button
                onClick={handleBulkApproval}
                disabled={selectedLeaves.length === 0}
                className="bg-purple-600 hover:bg-purple-700 text-white"
              >
                <Check className="w-4 h-4 mr-2" />
                Approve Selected ({selectedLeaves.length})
              </Button>
            </div>
          </Card>
        )}

        {/* Results Count */}
        <div className="text-sm text-gray-600">
          Showing <span className="font-semibold text-purple-600">{filteredApprovals.length}</span> of{' '}
          <span className="font-semibold">{currentApprovals.length}</span> {activeTab} approvals
        </div>

        {/* Approvals List */}
        <div className="grid gap-4 overflow-y-auto pr-2" style={{ maxHeight: 'calc(100vh - 400px)' }}>
          {filteredApprovals.length > 0 ? (
            filteredApprovals.map(renderApprovalCard)
          ) : (
            <Card className="p-8 text-center bg-gray-50">
              <div className="space-y-2">
                <FileText className="h-12 w-12 mx-auto text-gray-400" />
                <h3 className="font-medium text-gray-600">No approvals found</h3>
                <p className="text-sm text-gray-500">
                  {activeTab === 'pending' ? 'No pending requests match your filters' : 'No past requests match your filters'}
                </p>
              </div>
            </Card>
          )}
        </div>

        {/* Bulk Approval Dialog */}
        {showBulkApprovalDialog && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg max-w-md w-full p-6 space-y-4">
              <div>
                <h3 className="text-lg font-semibold flex items-center gap-2">
                  <Check className="w-5 h-5 text-purple-600" />
                  Bulk Approve {selectedLeaves.length} Leave Request(s)
                </h3>
                <p className="text-sm text-gray-600 mt-1">
                  All selected leaves will be fully approved
                </p>
              </div>

              <div className="space-y-2">
                <Label>Remarks (Optional)</Label>
                <Textarea
                  placeholder="Add remarks for bulk approval..."
                  value={bulkRemarks}
                  onChange={(e) => setBulkRemarks(e.target.value)}
                  className="min-h-20"
                />
              </div>

              <div className="flex gap-2 pt-4">
                <Button 
                  variant="outline" 
                  onClick={() => {
                    setShowBulkApprovalDialog(false);
                    setBulkRemarks('');
                  }}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button 
                  onClick={confirmBulkApproval}
                  className="flex-1 bg-purple-600 hover:bg-purple-700"
                >
                  Approve All
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ✅ UPDATED: Review Dialog with CEO Panel View Support */}
        {reviewDialogOpen && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg max-w-md w-full p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <h3 className="text-lg font-semibold">
                  {selectedLeave?.approvalChain.find(c => 
                    viewMode === 'ceo-panel' 
                      ? c.approver.loginType === 'CEO' 
                      : c.approver._id.toString() === user.id
                  )?.status === 'Pending' 
                    ? 'Review Leave Request' 
                    : 'Leave Request Details'}
                </h3>
                <p className="text-sm text-gray-600">
                  {user.employeeId === "123456" 
                    ? `Acknowledge ${selectedLeave?.name}'s leave request.`
                    : selectedLeave?.approvalChain.find(c => 
                        viewMode === 'ceo-panel' 
                          ? c.approver.loginType === 'CEO' 
                          : c.approver._id.toString() === user.id
                      )?.status === 'Pending'
                    ? `Review and approve or reject ${selectedLeave?.name}'s leave request. Select dates to approve.`
                    : `View details of ${selectedLeave?.name}'s leave request.`
                  }
                </p>
              </div>

              {selectedLeave && (
                <div className="space-y-4">
                  <div className="bg-gray-50 p-4 rounded-lg space-y-2">
                    <h4 className="font-semibold">{selectedLeave.name}</h4>
                    <p className="text-sm text-gray-600">{selectedLeave.designation} • {selectedLeave.employeeId}</p>
                    <div className="text-sm">
                      <span className="font-medium">Leave Type: </span>{selectedLeave.leaveType}
                    </div>
                    <div className="text-sm">
                      <span className="font-medium">Duration: </span>{formatDuration(selectedLeave)}
                    </div>
                    <div className="text-sm">
                      <span className="font-medium">Date: </span>{formatDate(selectedLeave.fullDay.from)}{selectedLeave.fullDay.to && ` - ${formatDate(selectedLeave.fullDay.to)}`}
                    </div>
                    <div className="text-sm">
                      <span className="font-medium">Reason: </span>{selectedLeave.reason}
                    </div>
                    <div className="text-sm">
                      <span className="font-medium">Charge Given To: </span>{selectedLeave.chargeGivenTo?.name || 'N/A'}
                    </div>
                  </div>

                  {/* Show available dates */}
                  {(() => {
                    const availableDays = selectedLeave.approvedDates && selectedLeave.approvedDates.length > 0
                      ? selectedLeave.approvedDates.map(d => ({
                          date: typeof d.date === 'string' ? d.date : new Date(d.date).toISOString().split('T')[0],
                          duration: d.duration,
                          session: d.session || ''
                        }))
                      : getLeaveDays(selectedLeave, false);

                    return availableDays.length > 0 && (
                      <div className="bg-blue-50 p-3 rounded-lg">
                        <p className="text-xs font-medium text-blue-800 mb-2">
                          Available Dates ({availableDays.length} date{availableDays.length !== 1 ? 's' : ''}):
                        </p>
                        <ul className="text-xs text-blue-700 space-y-1.5">
                          {availableDays.map((day, idx) => {
                            const isFirstDay = idx === 0;
                            const isLastDay = idx === availableDays.length - 1;
                            const hasMultipleDays = availableDays.length > 1;
                            
                            return (
                              <li key={idx} className="flex items-start gap-1">
                                <span className="font-medium">{formatDate(day.date)}:</span>
                                <span>
                                  {day.duration === 'full' ? 'Full Day' : 
                                   day.duration === 'half' ? 'Half Day' : 
                                   'Short Leave'}
                                  {day.session && (
                                    <span className="ml-1 text-blue-800 font-medium">
                                      ({day.session}
                                      {hasMultipleDays && isFirstDay ? ' - First Day' : ''}
                                      {hasMultipleDays && isLastDay && !isFirstDay ? ' - Last Day' : ''})
                                    </span>
                                  )}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })()}

                  {/* Show previously rejected dates if any */}
                  {selectedLeave.rejectedDates && selectedLeave.rejectedDates.length > 0 && (
                    <div className="bg-red-50 p-3 rounded-lg">
                      <p className="text-xs font-medium text-red-800 mb-1">
                        Previously Rejected Dates ({selectedLeave.rejectedDates.length} date{selectedLeave.rejectedDates.length !== 1 ? 's' : ''}):
                      </p>
                      <ul className="text-xs text-red-700 space-y-1">
                        {selectedLeave.rejectedDates.map((rd, idx) => (
                          <li key={idx}>
                            {formatDate(rd.date)} - {rd.duration}
                            {rd.session ? ` (${rd.session})` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Status History */}
                  {selectedLeave.statusHistory && selectedLeave.statusHistory.length > 0 && (
                    <div className="bg-purple-50 p-3 rounded-lg">
                      <p className="text-xs font-medium text-purple-800 mb-2">Approval History:</p>
                      <div className="space-y-2">
                        {selectedLeave.statusHistory.map((history, idx) => (
                          <div key={idx} className="text-xs text-purple-700 border-l-2 border-purple-300 pl-2">
                            <div className="font-medium">
                              Level {history.approverLevel} - {history.action}
                            </div>
                            {history.approvedDates && history.approvedDates.length > 0 && (
                              <div className="text-green-700">
                                ✓ Approved: {history.approvedDates.length} date(s)
                              </div>
                            )}
                            {history.rejectedDates && history.rejectedDates.length > 0 && (
                              <div className="text-red-700">
                                ✗ Rejected: {history.rejectedDates.length} date(s)
                              </div>
                            )}
                            {history.remarks && history.remarks !== 'N/A' && (
                              <div className="italic mt-1">"{history.remarks}"</div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Date Selection - Hide for HR and non-pending statuses and CEO panel view */}
                  {user.employeeId !== "123456" && 
                   viewMode !== 'ceo-panel' &&
                   selectedLeave?.approvalChain.find(c => c.approver._id.toString() === user.id)?.status === 'Pending' && (
                    <div className="space-y-2">
                      <Label className="flex items-center justify-between">
                        <span>Select Dates to Approve</span>
                        <span className="text-xs text-gray-500">
                          ({selectedDates.length} of {(() => {
                            const availableDays = selectedLeave.approvedDates?.length > 0
                              ? selectedLeave.approvedDates
                              : getLeaveDays(selectedLeave, false);
                            return availableDays.length;
                          })()} selected)
                        </span>
                      </Label>
                      <div className="space-y-2 max-h-40 overflow-y-auto border rounded p-2 bg-white">
                        {(() => {
                          const availableDays = selectedLeave.approvedDates && selectedLeave.approvedDates.length > 0
                            ? selectedLeave.approvedDates.map(d => ({
                                date: typeof d.date === 'string' ? d.date : new Date(d.date).toISOString().split('T')[0],
                                duration: d.duration,
                                session: d.session || ''
                              }))
                            : getLeaveDays(selectedLeave, false);

                          return availableDays.map((day, idx) => (
                            <div key={idx} className="flex items-center gap-2 hover:bg-gray-50 p-1 rounded">
                              <Checkbox 
                                checked={selectedDates.some(d => d.date === day.date)}
                                onCheckedChange={() => toggleDateSelection(day)}
                              />
                              <span className="text-sm">
                                {formatDate(day.date)} - <span className="font-medium">{day.duration}</span>
                                {day.session ? ` (${day.session})` : ''}
                              </span>
                            </div>
                          ));
                        })()}
                      </div>
                      {selectedDates.length === 0 && (
                        <p className="text-xs text-orange-600">
                          ⚠ No dates selected will result in full rejection
                        </p>
                      )}
                    </div>
                  )}

                  {/* Remarks - Show for pending, hide for read-only view and CEO panel */}
                  {viewMode !== 'ceo-panel' &&
                   selectedLeave?.approvalChain.find(c => c.approver._id.toString() === user.id)?.status === 'Pending' && (
                    <div className="space-y-2">
                      <Label>
                        Remarks
                        {user.employeeId !== "123456" && 
                         selectedDates.length < (() => {
                           const availableDays = selectedLeave.approvedDates?.length > 0
                             ? selectedLeave.approvedDates
                             : getLeaveDays(selectedLeave, false);
                           return availableDays.length;
                         })() && 
                         <span className="text-red-500 ml-1">*</span>
                        }
                      </Label>
                      <Textarea
                        placeholder={
                          user.employeeId === "123456" 
                            ? "Add your remarks (optional)..." 
                            : "Add your remarks (required when rejecting dates)..."
                        }
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        className="min-h-20"
                      />
                    </div>
                  )}

                  {/* CL/LWP Breakdown if available */}
                  {selectedLeave.leaveBalanceBreakdown && 
                   (selectedLeave.leaveBalanceBreakdown.clDays > 0 || 
                    selectedLeave.leaveBalanceBreakdown.lwpDays > 0) && (
                    <div className="bg-amber-50 p-3 rounded-lg">
                      <p className="text-xs font-medium text-amber-800 mb-1">Leave Balance Impact:</p>
                      <div className="text-xs text-amber-700 space-y-1">
                        {selectedLeave.leaveBalanceBreakdown.clDays > 0 && (
                          <div>CL Days: {selectedLeave.leaveBalanceBreakdown.clDays}</div>
                        )}
                        {selectedLeave.leaveBalanceBreakdown.lwpDays > 0 && (
                          <div>LWP Days: {selectedLeave.leaveBalanceBreakdown.lwpDays}</div>
                        )}
                        <div className="font-medium">
                          Total: {selectedLeave.leaveBalanceBreakdown.totalDays} days
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ✅ UPDATED: Conditional action buttons with CEO panel view support */}
              {selectedLeave?.approvalChain.find(c => 
                viewMode === 'ceo-panel' 
                  ? c.approver.loginType === 'CEO' 
                  : c.approver._id.toString() === user.id
              )?.status === 'Pending' ? (
                viewMode === 'ceo-panel' ? (
                  // HR viewing CEO panel - Show disabled acknowledge with message
                  <div className="space-y-2 pt-4">
                    <div className="bg-purple-50 border border-purple-200 rounded p-3 text-sm text-purple-800">
                      <strong>View Only Mode:</strong> This request is pending CEO approval. You can view details but cannot take action.
                    </div>
                    <div className="flex justify-end">
                      <Button 
                        onClick={() => {
                          setReviewDialogOpen(false);
                          setSelectedLeave(null);
                        }}
                      >
                        Close
                      </Button>
                    </div>
                  </div>
                ) : (
                  // Normal approval mode
                  <div className="flex gap-2 pt-4">
                    <Button 
                      variant="outline" 
                      onClick={() => {
                        setReviewDialogOpen(false);
                        setSelectedLeave(null);
                        setSelectedDates([]);
                        setRemarks('');
                      }}
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button 
                      onClick={handleApproveReject}
                      className="flex-1"
                      disabled={
                        user.employeeId !== "123456" && 
                        selectedDates.length > 0 && 
                        selectedDates.length < (() => {
                          const availableDays = selectedLeave?.approvedDates?.length > 0
                            ? selectedLeave.approvedDates
                            : getLeaveDays(selectedLeave, false);
                          return availableDays.length;
                        })() && 
                        !remarks.trim()
                      }
                    >
                      {user.employeeId === "123456" ? "Acknowledge" : "Submit"}
                    </Button>
                  </div>
                )
              ) : (
                <div className="flex justify-end pt-4">
                  <Button 
                    onClick={() => {
                      setReviewDialogOpen(false);
                      setSelectedLeave(null);
                    }}
                  >
                    Close
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ApprovalPage;