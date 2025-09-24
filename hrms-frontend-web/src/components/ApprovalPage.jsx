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
        date: d.date,
        duration: d.duration,
        session: d.session || ''
      }));
    }

    const days = [];
    const fromDate = new Date(leave.fullDay.from);
    const toDate = leave.fullDay.to ? new Date(leave.fullDay.to) : fromDate;
    let current = new Date(fromDate);

    while (current <= toDate) {
      if (!isHoliday(current)) {
        let duration = 'full';
        let session = '';
        if (current.getTime() === fromDate.getTime()) {
          duration = leave.fullDay.fromDuration || 'full';
          session = leave.fullDay.fromSession || '';
        } else if (current.getTime() === toDate.getTime()) {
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
      const previousApproved = chain.slice(0, myIndex).every(c => c.status === 'Approved');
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
    const availableDays = getLeaveDays(leave);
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

  const handleApproveReject = async () => {
    const availableDays = getLeaveDays(selectedLeave);
    const numSelected = selectedDates.length;
    const numTotal = availableDays.length;
    const rejectedDates = availableDays.filter(d => !selectedDates.some(s => s.date === d.date));

    let status = 'Approved';
    if (numSelected === 0) {
      status = 'Rejected';
    }

    const hasRejections = numSelected < numTotal;
    if (hasRejections && !remarks.trim()) {
      toast({
        title: "Remarks Required",
        description: "Please provide remarks when rejecting any dates",
        variant: "destructive"
      });
      return;
    }

    try {
      await axios.put(`${import.meta.env.VITE_APP_API_URL}/leaves/${selectedLeave._id}/approve`, {
        status,
        remarks: remarks.trim() || 'N/A',
        approvedDates: selectedDates,
        rejectedDates,
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      toast({
        title: `Leave ${status}`,
        description: `Successfully ${status.toLowerCase()} the leave request`,
        variant: status === 'Approved' ? 'default' : 'destructive'
      });
      setReviewDialogOpen(false);
      setSelectedLeave(null);
      fetchApprovals();
    } catch (err) {
      toast({
        title: "Error",
        description: 'Failed to process approval',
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
    const daysList = getLeaveDays(leave, false); // Original for display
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

    return (
      <Card key={approval._id} className="p-6 hover:shadow-lg transition-all duration-200 border border-gray-200">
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
            {approvalStatus === 'Pending' ? (
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => handleReviewLeave(approval)}
                className="text-blue-600 border-blue-200 hover:bg-blue-50"
              >
                <Eye className="h-4 w-4 mr-1" />
                Review
              </Button>
            ) : showUndo ? (
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => handleUndo(approval)}
                className="text-gray-600 hover:text-blue-600"
              >
                <Undo className="h-4 w-4 mr-1" />
                Undo
              </Button>
            ) : null}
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

          {approvalStatus !== 'Pending' && (
            <div className="pt-2 border-t border-gray-200">
              <div className="text-sm">
                <span className="font-medium text-gray-600">Remarks: </span>{userApproval?.remarks || 'No remarks'}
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

        <div className="grid gap-4 max-h-[calc(100vh-400px)] overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100">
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
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto p-6 space-y-6">
        {showHeader && (
          <>
            <div className="space-y-2">
              <h1 className="text-3xl font-bold text-gray-900">Leave Approvals Management</h1>
              <p className="text-gray-600">Review and manage leave requests from your team members</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card className="p-4 bg-yellow-50 border-yellow-200">
                <div className="text-sm font-medium text-yellow-800 mb-1">Pending Approvals</div>
                <div className="text-2xl font-bold text-yellow-900">{categorizedApprovals.pending.length}</div>
              </Card>
              
              <Card className="p-4 bg-green-50 border-green-200">
                <div className="text-sm font-medium text-green-800 mb-1">Approved This Month</div>
                <div className="text-2xl font-bold text-green-900">{categorizedApprovals.past.filter(a => {
                  const userApproval = a.approvalChain.find(chain => chain.approver._id.toString() === user.id);
                  if (!userApproval || userApproval.status !== 'Approved') return false;
                  const updatedDate = new Date(a.updatedAt);
                  const currentDate = new Date();
                  return updatedDate.getMonth() === currentDate.getMonth() && updatedDate.getFullYear() === currentDate.getFullYear();
                }).length}</div>
              </Card>
              
              <Card className="p-4 bg-blue-50 border-blue-200">
                <div className="text-sm font-medium text-blue-800 mb-1">Total Requests</div>
                <div className="text-2xl font-bold text-blue-900">{approvals.length}</div>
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
                <h3 className="text-lg font-semibold">Review Leave Request</h3>
                <p className="text-sm text-gray-600">
                  Review and approve or reject {selectedLeave?.name}'s leave request. Select dates to approve.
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

                  <div className="space-y-2">
                    <Label>Dates to Approve</Label>
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {getLeaveDays(selectedLeave).map((day, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Checkbox 
                            checked={selectedDates.some(d => d.date === day.date)}
                            onCheckedChange={() => toggleDateSelection(day)}
                          />
                          <span>{formatDate(day.date)} - {day.duration}{day.session ? ` (${day.session})` : ''}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>
                      Remarks {selectedDates.length < getLeaveDays(selectedLeave).length && <span className="text-red-500">*</span>}
                    </Label>
                    <Textarea
                      placeholder="Add your remarks..."
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className="min-h-20"
                    />
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-4">
                <Button 
                  variant="outline" 
                  onClick={() => setReviewDialogOpen(false)}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button 
                  onClick={handleApproveReject}
                  className="flex-1"
                >
                  Submit
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ApprovalPage;