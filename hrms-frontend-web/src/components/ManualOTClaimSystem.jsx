import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Clock, DollarSign, AlertCircle, CheckCircle, XCircle, Loader2, TrendingUp, FileText } from 'lucide-react';

const ManualOTClaimSystem = () => {
  const [selectedDate, setSelectedDate] = useState('');
  const [projectDetails, setProjectDetails] = useState('');
  const [loading, setLoading] = useState(false);
  const [attendanceData, setAttendanceData] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [existingClaims, setExistingClaims] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);

  // Define yearly holidays (date format: MM-DD)
  const YEARLY_HOLIDAYS = [
    { date: '01-26', name: 'Republic Day' },
    { date: '03-04', name: 'Holi' },
    { date: '08-15', name: 'Independence Day' },
    { date: '10-02', name: 'Gandhi Jayanti' },
    { date: '11-07', name: 'Diwali' },
    { date: '11-09', name: 'Vishwakarma Day' },
    { date: '11-24', name: 'Guru Nanak Jayanti' }
  ];

  const getAuthToken = () => {
    return localStorage.getItem('token') || sessionStorage.getItem('token');
  };

  // Check if a date is Sunday
  const isSunday = (dateString) => {
    const date = new Date(dateString);
    return date.getDay() === 0;
  };

  // Check if a date is a yearly holiday
  const isYearlyHoliday = (dateString) => {
    const date = new Date(dateString);
    const monthDay = String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    return YEARLY_HOLIDAYS.find(holiday => holiday.date === monthDay);
  };

  // Parse time string to get hours and minutes
  const parseTime = (timeString) => {
    if (!timeString) return null;
    const [hours, minutes] = timeString.split(':').map(Number);
    return { hours, minutes, totalMinutes: hours * 60 + minutes };
  };

  // ============================================
  // FIXED OT CALCULATION LOGIC
  // ============================================
  const calculateOTHours = (attendance, selectedDate) => {
    if (!attendance || !attendance.timeIn || !attendance.timeOut) {
      return { otHours: 0, otMinutes: 0, isSpecialDay: false, specialDayType: null };
    }

    const dateObj = new Date(selectedDate);
    const isSundayDate = isSunday(selectedDate);
    const holidayInfo = isYearlyHoliday(selectedDate);
    
    // For Sundays and Yearly Holidays: Calculate total hours present (whole figures only)
    if (isSundayDate || holidayInfo) {
      const timeIn = parseTime(attendance.timeIn);
      const timeOut = parseTime(attendance.timeOut);
      
      if (timeIn && timeOut) {
        let totalMinutes = timeOut.totalMinutes - timeIn.totalMinutes;
        
        // Handle overnight shifts
        if (totalMinutes < 0) {
          totalMinutes += 24 * 60;
        }
        
        // Convert to whole hours (floor value)
        const wholeHours = Math.floor(totalMinutes / 60);
        
        return {
          otHours: wholeHours,
          otMinutes: 0,
          isSpecialDay: true,
          specialDayType: isSundayDate ? 'Sunday' : holidayInfo.name
        };
      }
    }

    // For regular days: Calculate OT beyond shift hours
    const timeIn = parseTime(attendance.timeIn);
    const timeOut = parseTime(attendance.timeOut);
    
    if (!timeIn || !timeOut) {
      return { otHours: 0, otMinutes: 0, isSpecialDay: false, specialDayType: null };
    }

    // Get shift timings
    const shiftMatch = attendance.currentShift?.match(/\((\d{2}:\d{2})-(\d{2}:\d{2})\)/);
    if (!shiftMatch) {
      return { otHours: 0, otMinutes: 0, isSpecialDay: false, specialDayType: null };
    }

    const shiftStart = parseTime(shiftMatch[1]);
    const shiftEnd = parseTime(shiftMatch[2]);

    // Calculate effective time in:
    // - If employee arrives BEFORE shift start: use shift start time (no credit for early arrival)
    // - If employee arrives AFTER shift start: floor to the hour (avoid double penalty for late arrival)
    let effectiveTimeIn;
    
    if (timeIn.totalMinutes < shiftStart.totalMinutes) {
      // Early arrival - use shift start time
      effectiveTimeIn = {
        hours: shiftStart.hours,
        minutes: shiftStart.minutes,
        totalMinutes: shiftStart.totalMinutes
      };
    } else {
      // Late arrival - floor to the hour to avoid double penalty
      const flooredHour = Math.floor(timeIn.totalMinutes / 60);
      effectiveTimeIn = {
        hours: flooredHour,
        minutes: 0,
        totalMinutes: flooredHour * 60
      };
    }

    // Calculate total work duration from effective time in
    let workMinutes = timeOut.totalMinutes - effectiveTimeIn.totalMinutes;
    if (workMinutes < 0) {
      workMinutes += 24 * 60;
    }

    // Calculate shift duration
    let shiftMinutes = shiftEnd.totalMinutes - shiftStart.totalMinutes;
    if (shiftMinutes < 0) {
      shiftMinutes += 24 * 60;
    }

    // OT is work beyond shift duration
    const otMinutesTotal = Math.max(0, workMinutes - shiftMinutes);
    const wholeOTHours = Math.floor(otMinutesTotal / 60);

    return {
      otHours: wholeOTHours,
      otMinutes: 0,
      isSpecialDay: false,
      specialDayType: null
    };
  };

  useEffect(() => {
    const fetchCurrentUser = async () => {
      try {
        const token = getAuthToken();
        const response = await fetch('http://localhost:5000/api/auth/me', {
          headers: { 'Authorization': 'Bearer ' + token }
        });
        
        if (response.ok) {
          const data = await response.json();
          setCurrentUser(data);
        }
      } catch (err) {
        console.error('Error fetching user:', err);
      }
    };
    
    fetchCurrentUser();
  }, []);

  const currentMonthStats = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const currentMonthClaims = existingClaims.filter(claim => {
      const claimDate = new Date(claim.date);
      return claimDate.getMonth() === currentMonth && 
             claimDate.getFullYear() === currentYear;
    });

    const totalHours = currentMonthClaims.reduce((sum, claim) => sum + (claim.hours || 0), 0);
    
    const approvedHours = currentMonthClaims
      .filter(claim => claim.status.admin === 'Acknowledged')
      .reduce((sum, claim) => sum + (claim.hours || 0), 0);

    const pendingHours = currentMonthClaims
      .filter(claim => 
        claim.status.hod === 'Pending' || 
        claim.status.hod === 'Submitted' ||
        (claim.status.hod === 'Approved' && claim.status.ceo === 'Pending') ||
        (claim.status.ceo === 'Approved' && claim.status.admin === 'Pending')
      )
      .reduce((sum, claim) => sum + (claim.hours || 0), 0);

    const rejectedHours = currentMonthClaims
      .filter(claim => 
        claim.status.hod === 'Rejected' || 
        claim.status.ceo === 'Rejected'
      )
      .reduce((sum, claim) => sum + (claim.hours || 0), 0);

    const totalClaims = currentMonthClaims.length;
    const monthName = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    return {
      monthName,
      totalHours,
      approvedHours,
      pendingHours,
      rejectedHours,
      totalClaims,
      currentMonthClaims
    };
  }, [existingClaims]);

  const fetchAttendanceForDate = async (date) => {
    if (!currentUser) return;
    
    setLoading(true);
    setError('');
    setAttendanceData(null);

    try {
      const token = getAuthToken();
      const response = await fetch('http://localhost:5000/api/ot/calculate-ot-from-punches', {
        method: 'POST',
        headers: { 
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ date: date })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to calculate OT: ' + response.status);
      }

      const data = await response.json();
      
      if (data.success && data.attendance) {
        // Calculate OT using FIXED logic
        const calculatedOT = calculateOTHours(data.attendance, date);
        
        const attendanceRecord = {
          ...data.attendance,
          ot: calculatedOT.otHours * 60, // Store in minutes for consistency
          otEligible: calculatedOT.otHours > 0,
          otHours: calculatedOT.otHours,
          isSpecialDay: calculatedOT.isSpecialDay,
          specialDayType: calculatedOT.specialDayType
        };
        
        setAttendanceData(attendanceRecord);
        await checkExistingClaim(date);
      } else {
        setError('Failed to calculate overtime');
      }
      
    } catch (err) {
      setError(err.message || 'Failed to fetch attendance data');
      console.error('Attendance fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  const checkExistingClaim = async (date) => {
    if (!currentUser) return;
    
    try {
      const token = getAuthToken();
      const url = 'http://localhost:5000/api/ot/check-claim?employeeId=' + currentUser.employeeId + '&date=' + date;
      const response = await fetch(url, {
        headers: { 
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        
        if (data.exists) {
          setError('You have already claimed OT for this date');
          setAttendanceData(null);
        }
      }
    } catch (err) {
      console.error('Error checking existing claim:', err);
    }
  };

  const handleDateChange = (e) => {
    const date = e.target.value;
    setSelectedDate(date);
    setError('');
    setSuccess('');
    
    if (date) {
      fetchAttendanceForDate(date);
    } else {
      setAttendanceData(null);
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError('');
    setSuccess('');

    if (!attendanceData) {
      setError('No attendance record found for selected date');
      setLoading(false);
      return;
    }

    if (!attendanceData.otEligible) {
      setError('You are not eligible for OT on this date');
      setLoading(false);
      return;
    }

    if (attendanceData.otHours === 0) {
      setError('No overtime hours available for this date');
      setLoading(false);
      return;
    }

    if (!projectDetails.trim()) {
      setError('Project details are required');
      setLoading(false);
      return;
    }

    try {
      const token = getAuthToken();
      const response = await fetch('http://localhost:5000/api/ot', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify({ 
          date: selectedDate, 
          hours: attendanceData.otHours, 
          projectDetails: projectDetails
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.message || 'Failed to submit OT claim');
      }

      setSuccess('OT claim submitted successfully! ' + attendanceData.otHours + ' hours');
      setProjectDetails('');
      setSelectedDate('');
      setAttendanceData(null);
      
      fetchExistingClaims();

    } catch (err) {
      setError(err.message || 'Failed to submit OT claim. Please try again.');
      console.error('OT submission error:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchExistingClaims = async () => {
    if (!currentUser) return;
    
    try {
      const token = getAuthToken();
      const response = await fetch('http://localhost:5000/api/ot/claims/my-claims', {
        headers: { 
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        setExistingClaims(data.otClaimRecords || []);
      }
    } catch (err) {
      console.error('Error fetching claims:', err);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchExistingClaims();
    }
  }, [currentUser]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'Approved':
      case 'Acknowledged':
        return 'bg-green-100 text-green-800';
      case 'Pending':
      case 'Submitted':
        return 'bg-yellow-100 text-yellow-800';
      case 'Rejected':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getOverallStatus = (claim) => {
    if (claim.status.hod === 'Rejected' || claim.status.ceo === 'Rejected') {
      return 'Rejected';
    }
    if (claim.status.admin === 'Acknowledged') {
      return 'Completed';
    }
    if (claim.status.ceo === 'Approved') {
      return 'Awaiting HR';
    }
    if (claim.status.hod === 'Approved' || claim.status.hod === 'Submitted') {
      return 'Awaiting CEO';
    }
    return 'Awaiting HOD';
  };

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="animate-spin h-12 w-12 text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600">Loading user data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 p-4">
      <div className="max-w-6xl mx-auto">
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <h1 className="text-3xl font-bold text-gray-800 mb-2">Manual OT Claim</h1>
          <p className="text-gray-600">Submit overtime claims for any past working day</p>
          <p className="text-sm text-gray-500 mt-2">
            Logged in as: <span className="font-semibold">{currentUser.name} ({currentUser.employeeId})</span>
          </p>
        </div>

        <div className="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl shadow-lg p-6 mb-6 text-white">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center">
              <TrendingUp className="h-8 w-8 mr-3" />
              <div>
                <h2 className="text-xl font-bold">OT Summary</h2>
                <p className="text-indigo-200 text-sm">{currentMonthStats.monthName}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-indigo-200 text-sm">Total Claims</p>
              <p className="text-3xl font-bold">{currentMonthStats.totalClaims}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white/20 backdrop-blur-sm rounded-lg p-4">
              <div className="flex items-center mb-2">
                <Clock className="h-5 w-5 mr-2" />
                <span className="text-sm text-indigo-100">Total Hours</span>
              </div>
              <p className="text-3xl font-bold">{currentMonthStats.totalHours}</p>
              <p className="text-xs text-indigo-200 mt-1">hours claimed</p>
            </div>

            <div className="bg-white/20 backdrop-blur-sm rounded-lg p-4">
              <div className="flex items-center mb-2">
                <CheckCircle className="h-5 w-5 mr-2 text-green-300" />
                <span className="text-sm text-indigo-100">Approved</span>
              </div>
              <p className="text-3xl font-bold text-green-300">{currentMonthStats.approvedHours}</p>
              <p className="text-xs text-indigo-200 mt-1">hours approved</p>
            </div>

            <div className="bg-white/20 backdrop-blur-sm rounded-lg p-4">
              <div className="flex items-center mb-2">
                <Clock className="h-5 w-5 mr-2 text-yellow-300" />
                <span className="text-sm text-indigo-100">Pending</span>
              </div>
              <p className="text-3xl font-bold text-yellow-300">{currentMonthStats.pendingHours}</p>
              <p className="text-xs text-indigo-200 mt-1">hours pending</p>
            </div>

            <div className="bg-white/20 backdrop-blur-sm rounded-lg p-4">
              <div className="flex items-center mb-2">
                <XCircle className="h-5 w-5 mr-2 text-red-300" />
                <span className="text-sm text-indigo-100">Rejected</span>
              </div>
              <p className="text-3xl font-bold text-red-300">{currentMonthStats.rejectedHours}</p>
              <p className="text-xs text-indigo-200 mt-1">hours rejected</p>
            </div>
          </div>

          {currentMonthStats.totalHours > 0 && (
            <div className="mt-4">
              <div className="flex justify-between text-sm mb-1">
                <span className="text-indigo-200">Approval Progress</span>
                <span className="font-semibold">
                  {Math.round((currentMonthStats.approvedHours / currentMonthStats.totalHours) * 100)}%
                </span>
              </div>
              <div className="w-full bg-white/20 rounded-full h-3">
                <div 
                  className="bg-green-400 h-3 rounded-full transition-all duration-500"
                  style={{ 
                    width: (currentMonthStats.approvedHours / currentMonthStats.totalHours * 100) + '%'
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold text-gray-800 mb-4">Create New Claim</h2>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Select Date
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-3 h-5 w-5 text-gray-400" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={handleDateChange}
                    max={new Date().toISOString().split('T')[0]}
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
              </div>

              {loading && (
                <div className="flex items-center justify-center p-4 bg-blue-50 rounded-lg">
                  <Loader2 className="animate-spin h-5 w-5 text-blue-600 mr-2" />
                  <span className="text-blue-600">Loading attendance data...</span>
                </div>
              )}

              {attendanceData && !loading && (
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-4 rounded-lg border border-blue-200">
                  {attendanceData.isSpecialDay && (
                    <div className="mb-3 p-3 bg-purple-100 border-2 border-purple-300 rounded-lg">
                      <p className="text-sm font-semibold text-purple-800 flex items-center">
                        <AlertCircle className="h-4 w-4 mr-2" />
                        Special Day: {attendanceData.specialDayType}
                      </p>
                      <p className="text-xs text-purple-700 mt-1">
                        Full working hours count as OT
                      </p>
                    </div>
                  )}

                  <h3 className="font-semibold text-gray-800 mb-3 flex items-center">
                    <Clock className="h-5 w-5 mr-2 text-blue-600" />
                    Attendance Details
                  </h3>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-gray-600">Time In:</span>
                      <p className="font-semibold text-gray-800">{attendanceData.timeIn || '-'}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Time Out:</span>
                      <p className="font-semibold text-gray-800">{attendanceData.timeOut || '-'}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Shift:</span>
                      <p className="font-semibold text-gray-800">{attendanceData.currentShift}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Status:</span>
                      <p className="font-semibold text-green-600">{attendanceData.status}</p>
                    </div>
                  </div>
                  
                  {attendanceData.otHours > 0 && (
                    <div className="mt-4 p-3 bg-white rounded-lg border-2 border-green-300">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm text-gray-600">Available OT Hours</p>
                          <p className="text-2xl font-bold text-green-600">
                            {attendanceData.otHours} hours
                          </p>
                          {!attendanceData.isSpecialDay && (
                            <p className="text-xs text-gray-500 mt-1">
                              (Early arrivals use shift start time)
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {attendanceData.otHours === 0 && (
                    <div className="mt-3 p-3 bg-yellow-50 rounded-lg border border-yellow-200">
                      <p className="text-sm text-yellow-800 flex items-center">
                        <AlertCircle className="h-4 w-4 mr-2" />
                        No overtime hours available for this date
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Project Details *
                </label>
                <textarea
                  value={projectDetails}
                  onChange={(e) => setProjectDetails(e.target.value)}
                  placeholder="Describe the work performed during overtime"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  rows="4"
                  disabled={!attendanceData || attendanceData.otHours === 0}
                />
              </div>

              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start">
                  <XCircle className="h-5 w-5 text-red-600 mr-2 flex-shrink-0 mt-0.5" />
                  <span className="text-sm text-red-800">{error}</span>
                </div>
              )}

              {success && (
                <div className="p-3 bg-green-50 border border-green-200 rounded-lg flex items-start">
                  <CheckCircle className="h-5 w-5 text-green-600 mr-2 flex-shrink-0 mt-0.5" />
                  <span className="text-sm text-green-800">{success}</span>
                </div>
              )}

              <button
                onClick={handleSubmit}
                disabled={loading || !attendanceData || attendanceData.otHours === 0 || !projectDetails.trim()}
                className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors flex items-center justify-center"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin h-5 w-5 mr-2" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <DollarSign className="h-5 w-5 mr-2" />
                    Submit OT Claim
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-gray-800">Recent Claims</h2>
              {currentMonthStats.totalClaims > 0 && (
                <span className="text-sm text-gray-500 bg-gray-100 px-3 py-1 rounded-full">
                  {currentMonthStats.totalClaims} this month
                </span>
              )}
            </div>
            
            {existingClaims.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <FileText className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>No claims submitted yet</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[500px] overflow-y-auto">
                {existingClaims.map((claim, idx) => {
                  const claimDate = new Date(claim.date);
                  const now = new Date();
                  const isCurrentMonth = claimDate.getMonth() === now.getMonth() && 
                                         claimDate.getFullYear() === now.getFullYear();
                  
                  return (
                    <div 
                      key={idx} 
                      className={'border rounded-lg p-4 hover:shadow-md transition-shadow ' + (isCurrentMonth ? 'border-indigo-200 bg-indigo-50/30' : 'border-gray-200')}
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-gray-800">
                              {new Date(claim.date).toLocaleDateString('en-GB', { 
                                day: '2-digit', 
                                month: 'short', 
                                year: 'numeric' 
                              })}
                            </p>
                            {isCurrentMonth && (
                              <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">
                                This month
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-gray-600">{claim.hours} hours</p>
                        </div>
                        <span className={'px-3 py-1 rounded-full text-xs font-semibold ' + getStatusColor(getOverallStatus(claim))}>
                          {getOverallStatus(claim)}
                        </span>
                      </div>
                      
                      <p className="text-sm text-gray-600 mb-3 line-clamp-2">{claim.projectDetails}</p>
                      
                      <div className="flex items-center gap-2 text-xs flex-wrap">
                        <span className={'px-2 py-1 rounded ' + getStatusColor(claim.status.hod)}>
                          HOD: {claim.status.hod}
                        </span>
                        <span className={'px-2 py-1 rounded ' + getStatusColor(claim.status.ceo)}>
                          CEO: {claim.status.ceo}
                        </span>
                        <span className={'px-2 py-1 rounded ' + getStatusColor(claim.status.admin)}>
                          HR: {claim.status.admin}
                        </span>
                      </div>
                      
                      {claim.remarks && (
                        <div className="mt-2 p-2 bg-gray-50 rounded text-xs text-gray-700">
                          <span className="font-semibold">Remarks:</span> {claim.remarks}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h3 className="font-semibold text-blue-900 mb-3 flex items-center">
            <AlertCircle className="h-5 w-5 mr-2" />
            Important Information - UPDATED LOGIC
          </h3>
          <ul className="space-y-2 text-sm text-blue-800">
            <li>• <strong>Sundays & Holidays:</strong> All working hours are counted as OT (in whole hours)</li>
            <li>• <strong>Regular Days - Early Arrival:</strong> If you arrive BEFORE shift start time, your OT calculation starts from shift start time (no credit for early arrival)</li>
            <li>• <strong>Regular Days - Late Arrival:</strong> If you arrive AFTER shift start time, your time is floored to the hour to avoid double penalty</li>
            <li>• <strong>Example:</strong> Shift 09:00-17:30, Arrive 08:54, Leave 18:04 → Effective time: 09:00-18:04 = 0 hours OT (not 1 hour)</li>
            <li>• <strong>Yearly Holidays:</strong> Republic Day (26 Jan), Holi (4 Mar), Independence Day (15 Aug), Gandhi Jayanti (2 Oct), Diwali (7 Nov), Vishwakarma Day (9 Nov), Guru Nanak Jayanti (24 Nov)</li>
            <li>• OT hours are always calculated in whole numbers (e.g., 2 hours, not 2.5 hours)</li>
            <li>• Claims require approval from HOD → CEO → HR acknowledgment</li>
            <li>• Ensure project details accurately describe the work performed</li>
            <li>• Only one claim per date is allowed</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default ManualOTClaimSystem;