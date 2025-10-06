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
  Undo
} from 'lucide-react';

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

  const fixedHolidays = [
    new Date(2025, 0, 26), // Republic Day
    new Date(2025, 2, 14), // Holi (approx)
    new Date(2025, 7, 15), // Independence Day
    new Date(2025, 9, 2), // Gandhi Jayanti
    new Date(2025, 9, 21), // Dussehra (approx)
    new Date(2025, 9, 22), // Diwali (approx)
    new Date(2025, 10, 5), // Christmas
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
      console.log("API Response:", response.data);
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
  
  // Reset time to midnight for accurate date comparison
  fromDate.setUTCHours(0, 0, 0, 0);
  toDate.setUTCHours(0, 0, 0, 0);
  
  let current = new Date(fromDate);

  while (current <= toDate) {
    const isFromOrToDate = current.getTime() === fromDate.getTime() || 
                           current.getTime() === toDate.getTime();
    
    // NEW: Only include working days OR medical/restricted holidays
    // Don't include Sundays/holidays for regular leaves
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

 const categorizeApprovals = (approvalsList) => {
  const userId = user.id;
  const pending = [];
  const past = [];
  
  approvalsList.forEach(approval => {
    const chain = approval.approvalChain || [];
    const myIndex = chain.findIndex(c => c.approver._id.toString() === userId);
    
    if (myIndex === -1) return;
    
    const userChain = chain[myIndex];
    const isPending = userChain.status === 'Pending';
    
    // Check if all previous approvers have approved
    const previousApproved = chain.slice(0, myIndex).every(c => 
      c.status === 'Approved' || c.status === 'Partial' || c.status === 'Acknowledged'
    );
    
    // Only show in pending if it's my turn AND previous approved
    if (isPending && previousApproved) {
      pending.push(approval);
    } else if (!isPending) {
      past.push(approval);
    }
  });
  
  return { pending, past };
};

  const categorizedApprovals = categorizeApprovals(approvals);
  const currentApprovals = activeTab === 'pending' ? categorizedApprovals.pending : categorizedApprovals.past;

  const filteredApprovals = currentApprovals.filter(approval => {
    const genreLower = approval.genre.toLowerCase();
    const matchesCategory = selectedCategory === 'all' ||
      (selectedCategory === 'short' && genreLower === 'short') ||
      (selectedCategory === 'half' && genreLower === 'half') ||
      (selectedCategory === 'full' && !approval.fullDay.to && genreLower === 'full') ||
      (selectedCategory === 'multiple' && approval.fullDay.to && genreLower === 'full') ||
      (selectedCategory === 'medical' && approval.leaveType.toLowerCase() === 'medical');
    const matchesSearch = approval.name.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesSearch;
  });

 const handleReviewLeave = (leave) => {
  setSelectedLeave(leave);
  
  // Get available dates (either previously approved or all original dates)
  const availableDays = leave.approvedDates && leave.approvedDates.length > 0
    ? leave.approvedDates.map(d => ({
        date: d.date,
        duration: d.duration,
        session: d.session || ''
      }))
    : getLeaveDays(leave, false);
  
  setSelectedDates(availableDays); // Default all available dates as approved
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

  

const handleApproveReject = async () => {
  try {
    // USE CONTEXT USER INSTEAD OF ADDITIONAL API CALL
    // Check if current user is HR using the user from context
    const isHR = user?.employeeId === "123456";

    // Get available dates (previously approved or original)
    const availableDays = selectedLeave.approvedDates && selectedLeave.approvedDates.length > 0
      ? selectedLeave.approvedDates.map(d => ({
          date: d.date,
          duration: d.duration,
          session: d.session || ''
        }))
      : getLeaveDays(selectedLeave, false);

    // HR can only acknowledge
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

    // Regular approval/rejection logic
    const rejectedDates = availableDays.filter(d => 
      !selectedDates.some(s => s.date === d.date)
    );

    // Validate: cannot approve/reject dates not in available list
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

    // Require remarks if rejecting any dates
    if (rejectedDates.length > 0 && !remarks.trim()) {
      toast({
        title: "Remarks Required",
        description: "Please provide remarks when rejecting any dates",
        variant: "destructive"
      });
      return;
    }

    // Determine status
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
  // Use the corrected getLeaveDays which excludes Sundays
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

 const renderApprovalCard = (approval) => {
  const userId = user.id;
  const userApproval = approval.approvalChain.find(chain => chain.approver._id.toString() === userId);
  const approvalStatus = userApproval ? userApproval.status : 'Unknown';
  const showUndo = approvalStatus !== 'Pending' && isSameMonth(new Date(approval.updatedAt), new Date());
  const isPending = approvalStatus === 'Pending';

  return (
    <Card key={approval._id} className="p-6 hover:shadow-lg transition-all duration-200 border border-gray-200">
      {/* Existing card header */}
      <div className="flex items-start justify-between mb-4">
        <div className="space-y-1">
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
        </div>
        <div className="flex items-center gap-2">
          <div className={`px-3 py-1 rounded-full text-xs font-medium border ${getStatusColor(approvalStatus)}`}>
            {approvalStatus}
          </div>
          {isPending ? (
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => handleReviewLeave(approval)}
              className="text-blue-600 border-blue-200 hover:bg-blue-50"
            >
              <Eye className="h-4 w-4 mr-1" />
              Review
            </Button>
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
              {showUndo && (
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
      
      {/* Existing card content */}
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

        {/* Show approved/rejected dates summary for past approvals */}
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
              <span className="font-medium text-gray-600">Your Remarks: </span>
              {userApproval.remarks}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
};

  const renderCategorySection = () => {
    const categoryLabels = {
      all: 'All Requests',
      short: 'Short Leave',
      half: 'Half Day Leave',
      full: 'Full Day Leave',
      multiple: 'Multiple Day Leave',
      medical: 'Medical Leave'
    };

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-600" />
            {categoryLabels[selectedCategory]} ({filteredApprovals.length})
          </h3>
          
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-gray-500" />
            <select 
              value={selectedCategory} 
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Requests</option>
              <option value="short">Short Leave</option>
              <option value="half">Half Day Leave</option>
              <option value="full">Full Day Leave</option>
              <option value="multiple">Multiple Day Leave</option>
              <option value="medical">Medical Leave</option>
            </select>
          </div>
        </div>

        <Input
          placeholder="Search by name..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="max-w-md"
        />

   <div className="grid gap-4 overflow-y-auto pr-2" style={{ maxHeight: 'calc(100vh - 400px)' }}>
  {filteredApprovals.length > 0 ? (
    filteredApprovals.map(renderApprovalCard)
  ) : (
    <Card className="p-8 text-center bg-gray-50">
      <div className="space-y-2">
        <FileText className="h-12 w-12 mx-auto text-gray-400" />
        <h3 className="font-medium text-gray-600">No {categoryLabels[selectedCategory].toLowerCase()}</h3>
        <p className="text-sm text-gray-500">
          {activeTab === 'pending' ? 'No pending requests in this category' : 'No past requests in this category'}
        </p>
      </div>
    </Card>
  )}
</div>
      </div>
    );
  };

  if (loading || authLoading || !user) return <div className="min-h-screen flex items-center justify-center text-gray-600">Loading...</div>;

 return (
  <div className="min-h-screen bg-gray-50 overflow-y-auto">
    <div className="container mx-auto p-6 space-y-6 pb-20">
        {showHeader && (
          <>
            <div className="space-y-2">
              <h1 className="text-3xl font-bold text-gray-900">Leave Approvals Management</h1>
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
                Pending Approvals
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
                Past Approvals
              </button>
            </div>

        <div className="space-y-4">
          {renderCategorySection()}
        </div>

 {reviewDialogOpen && (
  <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
    <div className="bg-white rounded-lg max-w-md w-full p-6 space-y-4 max-h-[80vh] overflow-y-auto">
      <div>
        <h3 className="text-lg font-semibold">
          {selectedLeave?.approvalChain.find(c => c.approver._id.toString() === user.id)?.status === 'Pending' 
            ? 'Review Leave Request' 
            : 'Leave Request Details'}
        </h3>
        <p className="text-sm text-gray-600">
          {user.employeeId === "123456" 
            ? `Acknowledge ${selectedLeave?.name}'s leave request.`
            : selectedLeave?.approvalChain.find(c => c.approver._id.toString() === user.id)?.status === 'Pending'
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

   {/* Show available dates (from previous approver or original) */}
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

          {/* Date Selection - Hide for HR and non-pending statuses */}
          {user.employeeId !== "123456" && 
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

          {/* Remarks - Show for pending, hide for read-only view */}
          {selectedLeave?.approvalChain.find(c => c.approver._id.toString() === user.id)?.status === 'Pending' && (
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

      {/* Conditional action buttons */}
      {selectedLeave?.approvalChain.find(c => c.approver._id.toString() === user.id)?.status === 'Pending' ? (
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