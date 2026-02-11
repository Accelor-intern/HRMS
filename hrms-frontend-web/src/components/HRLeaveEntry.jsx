import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Search, AlertCircle, Loader2, Calendar, Plus, FileText } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

const HRLeaveEntry = () => {
  const [viewMode, setViewMode] = useState('list'); // 'list' or 'create'
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [leaveCategory, setLeaveCategory] = useState(null);
  const [leaveDurationType, setLeaveDurationType] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [employeeSuggestions, setEmployeeSuggestions] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fetchingEntries, setFetchingEntries] = useState(true);
  
  const [hrLeaveEntries, setHrLeaveEntries] = useState([]);
  const [pastLeaves, setPastLeaves] = useState([]);
  const [longLeaves, setLongLeaves] = useState([]);
  
  const [formData, setFormData] = useState({
    fromDate: '',
    toDate: '',
    fromDuration: 'full',
    fromSession: '',
    toDuration: 'full',
    toSession: '',
    leaveType: '',
    reason: '',
    chargeGivenTo: ''
  });

  const [employees, setEmployees] = useState([]);
  const [totalDays, setTotalDays] = useState(0);
  const [sundayDeduction, setSundayDeduction] = useState(0);
  const [validationErrors, setValidationErrors] = useState([]);

  // Fetch all HR leave entries on component mount
  useEffect(() => {
    fetchHRLeaveEntries();
    fetchEmployees();
  }, []);

  const fetchHRLeaveEntries = async () => {
    setFetchingEntries(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('http://52.66.243.94/api/hr/leaves/manual-entries', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      
      if (response.ok) {
        const data = await response.json();
        setHrLeaveEntries(data.leaves || []);
        
        // Segregate past and long leaves
        const past = data.leaves.filter(leave => leave.genre === 'single' || leave.genre === 'half' || leave.genre === 'short');
        const long = data.leaves.filter(leave => leave.genre === 'multiple');
        
        setPastLeaves(past);
        setLongLeaves(long);
      }
    } catch (error) {
      console.error('Error fetching HR leave entries:', error);
    } finally {
      setFetchingEntries(false);
    }
  };

  const fetchEmployees = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('http://localhost:5000/api/employees', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      
      if (response.ok) {
        const data = await response.json();
        setEmployees(data);
      }
    } catch (error) {
      console.error('Error fetching employees:', error);
    }
  };

  useEffect(() => {
    const searchEmployees = async () => {
      if (searchQuery.length < 2) {
        setEmployeeSuggestions([]);
        setShowSuggestions(false);
        return;
      }

      setLoading(true);
      try {
        const token = localStorage.getItem('token');
        const response = await fetch(`http://52.66.243.94/api/hr/leaves/search-employees?query=${encodeURIComponent(searchQuery)}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        
        if (response.ok) {
          const data = await response.json();
          setEmployeeSuggestions(data.employees || []);
          setShowSuggestions(true);
        }
      } catch (error) {
        console.error('Error searching employees:', error);
        setEmployeeSuggestions([]);
      } finally {
        setLoading(false);
      }
    };

    const timeoutId = setTimeout(searchEmployees, 300);
    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  const checkFullWeekSunday = (fromDate, toDate) => {
    const start = new Date(fromDate);
    const end = new Date(toDate);
    
    let sundaysToDeduct = 0;
    let currentDate = new Date(start);
    
    while (currentDate <= end) {
      if (currentDate.getDay() === 1) {
        const monday = new Date(currentDate);
        const saturday = new Date(currentDate);
        saturday.setDate(saturday.getDate() + 5);
        
        if (saturday <= end || saturday.getTime() === end.getTime()) {
          sundaysToDeduct++;
        }
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    return sundaysToDeduct;
  };

  useEffect(() => {
    if (formData.fromDate && formData.toDate && leaveCategory === 'long') {
      const from = new Date(formData.fromDate);
      const to = new Date(formData.toDate);
      
      let workingDays = 0;
      let currentDate = new Date(from);
      
      while (currentDate <= to) {
        if (currentDate.getDay() !== 0) {
          workingDays += 1;
        }
        currentDate.setDate(currentDate.getDate() + 1);
      }
      
      if (formData.fromDuration === 'half') workingDays -= 0.5;
      else if (formData.fromDuration === 'short') workingDays -= 0.75;
      
      if (formData.toDuration === 'half') workingDays -= 0.5;
      else if (formData.toDuration === 'short') workingDays -= 0.75;
      
      const sundayDays = checkFullWeekSunday(formData.fromDate, formData.toDate);
      setSundayDeduction(sundayDays);
      
      setTotalDays(Math.max(0, workingDays + sundayDays));
    } else if (formData.fromDate && leaveCategory === 'past') {
      const days = formData.fromDuration === 'full' ? 1 : 
                   formData.fromDuration === 'half' ? 0.5 : 0.25;
      setTotalDays(days);
      setSundayDeduction(0);
    } else {
      setTotalDays(0);
      setSundayDeduction(0);
    }
  }, [formData.fromDate, formData.toDate, formData.fromDuration, formData.toDuration, leaveCategory]);

  const handleCategorySelection = (category) => {
    setLeaveCategory(category);
    setIsModalOpen(false);
    setLeaveDurationType(null);
  };

  const handleDurationSelection = (duration) => {
    setLeaveDurationType(duration);
    setFormData(prev => ({
      ...prev,
      fromDuration: duration === 'full' ? 'full' : duration === 'half' ? 'half' : duration === 'short' ? 'short' : 'full',
      toDate: '',
      toDuration: 'full',
      toSession: ''
    }));
  };

  const handleEmployeeSelect = (employee) => {
    setSelectedEmployee(employee);
    setShowSuggestions(false);
    setSearchQuery('');
    setEmployeeSuggestions([]);
  };

  const handleInputChange = (name, value) => {
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const validateForm = () => {
    const errors = [];
    
    if (!selectedEmployee) errors.push('Please select an employee');
    if (!formData.fromDate) errors.push('From date is required');
    
    if (leaveCategory === 'long' && !formData.toDate) {
      errors.push('To date is required for long leaves');
    }
    
    if (leaveCategory === 'past' && formData.toDate) {
      errors.push('To date should not be set for past single day leaves');
    }
    
    if ((formData.fromDuration === 'half' || formData.fromDuration === 'short') && !formData.fromSession) {
      errors.push('Session selection required for half/short day');
    }
    if (!formData.leaveType) errors.push('Leave type is required');
    if (!formData.reason) errors.push('Reason is required');
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const fromDate = new Date(formData.fromDate);
    
    if (leaveCategory === 'past' && fromDate >= today) {
      errors.push('Past leave entry must be for dates before today');
    }
    
    if (leaveCategory === 'long' && !formData.chargeGivenTo) {
      errors.push('Charge Given To is mandatory for long leaves');
    }
    
    setValidationErrors(errors);
    return errors.length === 0;
  };

  const handleSubmit = async () => {
    if (!validateForm()) {
      return;
    }

    setSubmitting(true);
    setValidationErrors([]);

    try {
      const token = localStorage.getItem('token');
      
      const submitData = {
        employeeId: selectedEmployee._id,
        leaveCategory,
        leaveDurationType,
        fromDate: formData.fromDate,
        toDate: formData.toDate || null,
        fromDuration: formData.fromDuration,
        fromSession: formData.fromSession || '',
        toDuration: formData.toDuration,
        toSession: formData.toSession || '',
        leaveType: formData.leaveType,
        reason: formData.reason,
        chargeGivenTo: formData.chargeGivenTo || null,
        hrEntry: true,
        sundayDeduction: sundayDeduction
      };

      const response = await fetch('http://52.66.243.94/api/hr/leaves/manual-entry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(submitData)
      });

      const data = await response.json();

      if (response.ok) {
        let balanceMsg = '';
        
        if (formData.leaveType === 'Leave Without Pay(LWP)') {
          balanceMsg = `Leave entry created successfully!\n\nLWP Days: ${data.balanceDeducted.lwpDays} days`;
        } else {
          balanceMsg = `Leave entry created successfully!\n\nBalance Deducted:\n- CL Days: ${data.balanceDeducted.clDays}\n- LWP Days: ${data.balanceDeducted.lwpDays}\n- Total: ${data.balanceDeducted.totalDays} days`;
        }
        
        if (data.sundayNote) {
          balanceMsg += `\n\nNote: ${data.sundayNote}`;
        }
        
        alert(balanceMsg);
        
        // Reset form and go back to list view
        setLeaveCategory(null);
        setLeaveDurationType(null);
        setSelectedEmployee(null);
        setSearchQuery('');
        setFormData({
          fromDate: '',
          toDate: '',
          fromDuration: 'full',
          fromSession: '',
          toDuration: 'full',
          toSession: '',
          leaveType: '',
          reason: '',
          chargeGivenTo: ''
        });
        setSundayDeduction(0);
        setViewMode('list');
        
        // Refresh the entries list
        fetchHRLeaveEntries();
      } else {
        setValidationErrors([data.message || 'Failed to submit leave entry']);
      }
    } catch (error) {
      console.error('Submission error:', error);
      setValidationErrors(['Network error. Please try again.']);
    } finally {
      setSubmitting(false);
    }
  };

  const getSessionOptions = () => {
    if (formData.fromDuration === 'half') {
      return [
        { value: 'first-half', label: 'First Half' },
        { value: 'second-half', label: 'Second Half' }
      ];
    } else if (formData.fromDuration === 'short') {
      return [
        { value: 'first-half', label: 'First Half (Short)' },
        { value: 'second-half', label: 'Second Half (Short)' }
      ];
    }
    return [];
  };

  const getMaxDateForPast = () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString().split('T')[0];
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  const getDurationBadge = (genre) => {
    const badges = {
      'short': { text: 'Short Leave', color: 'bg-yellow-100 text-yellow-800' },
      'half': { text: 'Half Day', color: 'bg-blue-100 text-blue-800' },
      'single': { text: 'Full Day', color: 'bg-green-100 text-green-800' },
      'multiple': { text: 'Multiple Days', color: 'bg-purple-100 text-purple-800' }
    };
    const badge = badges[genre] || { text: genre, color: 'bg-gray-100 text-gray-800' };
    return <span className={`px-2 py-1 rounded-full text-xs font-semibold ${badge.color}`}>{badge.text}</span>;
  };

  // LIST VIEW
  if (viewMode === 'list') {
    return (
      <div className="container mx-auto p-6">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold">HR Leave Entries</h1>
            <p className="text-gray-600 mt-1">Manage and view all manually created leave entries</p>
          </div>
          <Button 
            onClick={() => {
              setViewMode('create');
              setIsModalOpen(true);
            }}
            className="bg-green-600 hover:bg-green-700"
            size="lg"
          >
            <Plus className="mr-2 h-5 w-5" />
            Create New Entry
          </Button>
        </div>

        {fetchingEntries ? (
          <div className="flex justify-center items-center h-64">
            <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
            <span className="ml-3 text-gray-600">Loading entries...</span>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Past Leave Entries Section */}
            <Card>
              <CardHeader className="bg-blue-50">
                <CardTitle className="flex items-center text-xl">
                  <Calendar className="mr-2 h-5 w-5" />
                  📅 Past Leave Entries ({pastLeaves.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6">
                {pastLeaves.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <FileText className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                    No past leave entries found
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Employee</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Date</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Duration</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Leave Type</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Days</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Reason</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Charge To</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {pastLeaves.map((leave) => (
                          <tr key={leave._id} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <div className="font-medium">{leave.employee?.name || leave.name}</div>
                              <div className="text-sm text-gray-500">{leave.employee?.employeeId || leave.employeeId}</div>
                            </td>
                            <td className="px-4 py-3 text-sm">{formatDate(leave.fullDay?.from)}</td>
                            <td className="px-4 py-3">{getDurationBadge(leave.genre)}</td>
                            <td className="px-4 py-3 text-sm">{leave.leaveType}</td>
                            <td className="px-4 py-3 text-sm font-semibold">
                              {leave.leaveBalanceBreakdown?.totalDays || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-sm max-w-xs truncate" title={leave.reason}>
                              {leave.reason}
                            </td>
                            <td className="px-4 py-3 text-sm">
                              {leave.chargeGivenTo?.name || 'N/A'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Long Duration Leave Entries Section */}
            <Card>
              <CardHeader className="bg-purple-50">
                <CardTitle className="flex items-center text-xl">
                  <Calendar className="mr-2 h-5 w-5" />
                  🗓️ Long Duration Leave Entries ({longLeaves.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6">
                {longLeaves.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <FileText className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                    No long duration leave entries found
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Employee</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">From Date</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">To Date</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Leave Type</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Total Days</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Balance Used</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Reason</th>
                          <th className="px-4 py-3 text-left text-sm font-semibold">Charge To</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {longLeaves.map((leave) => (
                          <tr key={leave._id} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <div className="font-medium">{leave.employee?.name || leave.name}</div>
                              <div className="text-sm text-gray-500">{leave.employee?.employeeId || leave.employeeId}</div>
                            </td>
                            <td className="px-4 py-3 text-sm">{formatDate(leave.fullDay?.from)}</td>
                            <td className="px-4 py-3 text-sm">{formatDate(leave.fullDay?.to)}</td>
                            <td className="px-4 py-3 text-sm">{leave.leaveType}</td>
                            <td className="px-4 py-3 text-sm font-semibold">
                              {leave.leaveBalanceBreakdown?.totalDays || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-sm">
                              <div>CL: {leave.leaveBalanceBreakdown?.clDays || 0}</div>
                              <div className="text-red-600">LWP: {leave.leaveBalanceBreakdown?.lwpDays || 0}</div>
                            </td>
                            <td className="px-4 py-3 text-sm max-w-xs truncate" title={leave.reason}>
                              {leave.reason}
                            </td>
                            <td className="px-4 py-3 text-sm">
                              {leave.chargeGivenTo?.name || 'N/A'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    );
  }

  // CREATE VIEW (existing form)
  return (
    <div className="container mx-auto p-6">
      <div className="mb-4">
        <Button 
          variant="outline" 
          onClick={() => {
            setViewMode('list');
            setLeaveCategory(null);
            setLeaveDurationType(null);
            setIsModalOpen(false);
          }}
        >
          ← Back to List
        </Button>
      </div>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Select Leave Entry Type</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4">
            <Button 
              onClick={() => handleCategorySelection('past')}
              className="h-20 text-lg"
            >
              📅 Past Leave Entry
              <span className="block text-xs mt-1">Single day leaves already taken (before today)</span>
            </Button>
            <Button 
              onClick={() => handleCategorySelection('long')}
              className="h-20 text-lg"
              variant="secondary"
            >
              🗓️ Long Leave Entry
              <span className="block text-xs mt-1">Multiple day leaves only (with auto Sunday deduction)</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {leaveCategory === 'past' && !leaveDurationType && (
        <Dialog open={true} onOpenChange={() => {}}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Select Leave Duration Type (Past Leave)</DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-3 gap-4">
              <Button onClick={() => handleDurationSelection('short')}>
                Short Leave (0.25 Day)
              </Button>
              <Button onClick={() => handleDurationSelection('half')}>
                Half Day (0.5 Day)
              </Button>
              <Button onClick={() => handleDurationSelection('full')}>
                Full Day (1 Day)
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {leaveCategory === 'long' && !leaveDurationType && (
        <Dialog open={true} onOpenChange={() => {}}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Long Leave Entry</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Long leave entries are for multiple consecutive days only. Sunday deduction will be automatically applied for full working weeks.
                </AlertDescription>
              </Alert>
              <Button 
                onClick={() => handleDurationSelection('multiple')}
                className="w-full"
              >
                Continue with Multiple Days
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {leaveCategory && leaveDurationType && (
        <Card>
          <CardContent className="p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold">
                {leaveCategory === 'past' ? '📅 Past' : '🗓️ Long'} Leave Entry
                {leaveCategory === 'past' && (
                  <span className="text-base font-normal ml-2">
                    ({leaveDurationType === 'short' ? 'Short Leave' : 
                      leaveDurationType === 'half' ? 'Half Day' : 'Full Day'})
                  </span>
                )}
              </h2>
              <Button 
                variant="outline" 
                onClick={() => {
                  setLeaveCategory(null);
                  setLeaveDurationType(null);
                  setIsModalOpen(true);
                }}
              >
                Change Type
              </Button>
            </div>

            {leaveCategory === 'past' && (
              <Alert className="mb-4">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  ⚠️ Past Leave Entry: Single day only. Date must be before today. Charge Given To is optional.
                </AlertDescription>
              </Alert>
            )}

            {leaveCategory === 'long' && (
              <Alert className="mb-4">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  📌 Long Leave: If Monday to Saturday is selected, the following Sunday will be automatically deducted.
                  {sundayDeduction > 0 && (
                    <span className="block mt-2 font-semibold text-orange-600">
                      🗓️ {sundayDeduction} Sunday(s) will be auto-deducted from this leave range!
                    </span>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {formData.fromDuration === 'short' && (
              <Alert className="mb-4">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  📌 Note: Short leave (0.25 day) is only permitted for General Shift employees.
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-6">
              <div className="space-y-2 relative">
                <Label>Search Employee *</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    placeholder="Type name or employee ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                  {loading && (
                    <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-gray-400" />
                  )}
                </div>
                
                {showSuggestions && employeeSuggestions.length > 0 && (
                  <div className="absolute z-10 w-full bg-white border rounded-md shadow-lg mt-1 max-h-60 overflow-y-auto">
                    {employeeSuggestions.map(emp => (
                      <div
                        key={emp._id}
                        className="p-3 hover:bg-gray-100 cursor-pointer border-b"
                        onClick={() => handleEmployeeSelect(emp)}
                      >
                        <div className="font-medium">{emp.name}</div>
                        <div className="text-sm text-gray-600">
                          {emp.employeeId} | {emp.designation} | {emp.department?.[0]?.name || 'N/A'}
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          CL: {emp.paidLeaves} | ML: {emp.medicalLeaves} | Shift: {emp.shift || 'Not assigned'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {selectedEmployee && (
                <div className="bg-blue-50 p-4 rounded-lg space-y-2">
                  <div className="flex justify-between items-center mb-2">
                    <h3 className="font-semibold text-lg">Selected Employee</h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedEmployee(null);
                        setSearchQuery('');
                      }}
                    >
                      Change
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                      <span className="text-sm text-gray-600">Name:</span>
                      <div className="font-semibold">{selectedEmployee.name}</div>
                    </div>
                    <div>
                      <span className="text-sm text-gray-600">Employee ID:</span>
                      <div className="font-semibold">{selectedEmployee.employeeId}</div>
                    </div>
                    <div>
                      <span className="text-sm text-gray-600">Department:</span>
                      <div className="font-semibold">
                        {selectedEmployee.department?.[0]?.name || 'N/A'}
                      </div>
                    </div>
                    <div>
                      <span className="text-sm text-gray-600">Designation:</span>
                      <div className="font-semibold">{selectedEmployee.designation}</div>
                    </div>
                    <div>
                      <span className="text-sm text-gray-600">CL Balance:</span>
                      <div className="font-semibold text-green-600">{selectedEmployee.paidLeaves}</div>
                    </div>
                    <div>
                      <span className="text-sm text-gray-600">ML Balance:</span>
                      <div className="font-semibold text-blue-600">{selectedEmployee.medicalLeaves}</div>
                    </div>
                    <div>
                      <span className="text-sm text-gray-600">LWP Taken:</span>
                      <div className="font-semibold text-red-600">{selectedEmployee.unpaidLeavesTaken || 0}</div>
                    </div>
                    <div>
                      <span className="text-sm text-gray-600">Shift:</span>
                      <div className="font-semibold">{selectedEmployee.shift || 'General'}</div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="space-y-2">
                  <Label>From Date *</Label>
                  <Input
                    type="date"
                    value={formData.fromDate}
                    onChange={(e) => handleInputChange('fromDate', e.target.value)}
                    max={leaveCategory === 'past' ? getMaxDateForPast() : undefined}
                  />
                </div>

                {leaveCategory === 'long' && (
                  <div className="space-y-2">
                    <Label>To Date *</Label>
                    <Input
                      type="date"
                      value={formData.toDate}
                      onChange={(e) => handleInputChange('toDate', e.target.value)}
                      min={formData.fromDate}
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label>Total Days</Label>
                  <Input
                    value={`${totalDays} day(s)${sundayDeduction > 0 ? ` (incl. ${sundayDeduction} Sunday)` : ''}`}
                    disabled
                    className="bg-gray-100 font-bold text-lg"
                  />
                </div>
              </div>

              {leaveCategory === 'past' && (formData.fromDuration === 'half' || formData.fromDuration === 'short') && (
                <div className="space-y-2">
                  <Label>Session *</Label>
                  <Select
                    value={formData.fromSession}
                    onValueChange={(value) => handleInputChange('fromSession', value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select session" />
                    </SelectTrigger>
                    <SelectContent>
                      {getSessionOptions().map(opt => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <Label>Leave Type *</Label>
                <Select
                  value={formData.leaveType}
                  onValueChange={(value) => handleInputChange('leaveType', value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select leave type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Casual or LWP">Casual or LWP</SelectItem>
                    <SelectItem value="Medical">Medical</SelectItem>
                    <SelectItem value="Compensatory">Compensatory</SelectItem>
                    <SelectItem value="Restricted Holidays">Restricted Holidays</SelectItem>
                    <SelectItem value="Leave Without Pay(LWP)">Leave Without Pay (LWP)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Reason for Leave *</Label>
                <Textarea
                  value={formData.reason}
                  onChange={(e) => handleInputChange('reason', e.target.value)}
                  rows={3}
                  placeholder="Enter detailed reason..."
                />
              </div>

              <div className="space-y-2">
                <Label>
                  Charge Given To {leaveCategory === 'long' ? '*' : '(Optional)'}
                </Label>
                <Select
                  value={formData.chargeGivenTo}
                  onValueChange={(value) => handleInputChange('chargeGivenTo', value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select employee" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.filter(emp => emp._id !== selectedEmployee?._id).map(emp => (
                      <SelectItem key={emp._id} value={emp._id}>
                        {emp.name} ({emp.employeeId})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {validationErrors.length > 0 && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    <ul className="list-disc pl-4">
                      {validationErrors.map((error, idx) => (
                        <li key={idx}>{error}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex justify-end space-x-4">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => {
                    setViewMode('list');
                    setLeaveCategory(null);
                    setLeaveDurationType(null);
                  }}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button 
                  onClick={handleSubmit}
                  className="bg-green-600 hover:bg-green-700"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    'Submit Leave Entry'
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default HRLeaveEntry;