import React, { useEffect, useContext, useCallback, useState } from 'react';
import { useNavigate } from "react-router-dom";
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Calendar, Clock, User, Briefcase } from 'lucide-react';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import ContentLayout from './ContentLayout';
import io from 'socket.io-client';
import OTTable from './OTTable';
import CompensatoryTable from './CompensatoryTable';
import DepartmentLeaderboard from './DepartmentLeaderboard';
import { Trophy } from 'lucide-react' ;
 
function EmployeeDashboard() {
  const { user } = useContext(AuthContext);
  const [data, setData] = useState({
    attendance: {
      todayStatus: 'Not Marked',
      checkInTime: null,
      checkOutTime: null,
      totalHoursToday: '0h 0m',
      monthlyPresent: 0,
      monthlyAbsent: 0,
      overtimeMinutes: 0,
      halfDay: null,
      currentShift: 'General (09:00-17:30)'
    },
    shift: {
      shiftName: 'General Shift',
      shiftTiming: '09:00 AM - 05:30 PM',
      breakTime: '1 hour',
      weeklyOff: 'Sunday',
      effectiveFrom: null,
      validUpto: null
    },
    employee: {
      name: '',
      employeeId: '',
      employeeType: '',
      department: '',
      designation: '',
    },
    leaveBalances: {
      casualLeave: 0,
      medicalLeave: 0,
      restrictedHolidays: 0,
      lwp: 0,
      compensatory: 0,
    },
    paidLeavesRemaining: 0,
    unpaidLeavesTaken: 0,
    restrictedHolidays: 0,
    medicalLeaves: 0,
    compensatoryLeaves: 0,
    compensatoryAvailable: [],
    leaveRecords: [],
    overtimeHours: 0,
    otClaimRecords: [],
    unclaimedOTRecords: [],
    claimedOTRecords: [],
    unclaimedCompRecords: [],
    claimedCompRecords: [],
    odRecords: [],
    birthdayMessage: '',
    workAnniversaryMessage: '',
    companyAnnouncements: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [socket, setSocket] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isEligible, setIsEligible] = useState(false);
  const [greeting, setGreeting] = useState('');
  const [quote, setQuote] = useState('');
  const [showLeaderboard, setShowLeaderboard] = useState(false);
   const navigate = useNavigate();
   // Helper: Convert compensatoryAvailable hours → days
// ✅ UPDATED: Correct conversion - 5 hours = 0.5 days (not 1 day)
const calculateCompensatoryDays = (hours = 0) => {
  if (hours <= 0) return 0;

  const fullDays = Math.floor(hours / 8);
  const remainingHours = hours % 8;
  
  // ✅ CRITICAL: 5-7.9 hours = 0.5 day (half day)
  const halfDays = remainingHours >= 5 ? 0.5 : 0;

  return fullDays + halfDays;
};
 useEffect(() => {
  const interval = setInterval(() => {
    // Get current IST time correctly using timeZone option
    const now = new Date();
    const istTime = new Date(
      now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
    );
    const hour = istTime.getHours();

    let greetingMsg;
    if (hour >= 4 && hour < 12) {
      greetingMsg = 'Good Morning';
    } else if (hour >= 12 && hour < 17) {
      greetingMsg = 'Good Afternoon';
    } else {
      greetingMsg = 'Good Evening';
    }

    setGreeting(greetingMsg);
    setCurrentTime(istTime);
  }, 1000);

  return () => clearInterval(interval);
}, []);


  // Set up WebSocket connection
  useEffect(() => {
    if (user?.employeeId) {
      const socketInstance = io(import.meta.env.VITE_APP_API_URL || 'http://52.66.243.94', {
        query: { employeeId: user.employeeId },
        transports: ['websocket', 'polling'],
        withCredentials: true,
      });

      socketInstance.on('connect', () => console.log('WebSocket connected'));
      socketInstance.on('connect_error', (err) => console.error('WebSocket connection error:', err.message));
      socketInstance.on('notification', () => {
        console.log('Received notification, refreshing dashboard data');
        fetchData();
      });

      setSocket(socketInstance);

      return () => {
        socketInstance.disconnect();
        console.log('WebSocket disconnected');
      };
    }
  }, [user?.employeeId]);

  // Fetch motivational quote
  const fetchQuote = useCallback(async () => {
    try {
      const response = await api.get('/dashboard/quote');
      setQuote(response.data.quote || '');
    } catch (err) {
      console.error('Error fetching quote:', err);
      // Fallback quotes if API fails
      const fallbackQuotes = [
        "The only way to do great work is to love what you do. - Steve Jobs",
        "Success is not final, failure is not fatal: It is the courage to continue that counts. - Winston Churchill",
        "Believe you can and you're halfway there. - Theodore Roosevelt",
        "Hard work beats talent when talent doesn't work hard. - Tim Notke",
        "The future depends on what you do today. - Mahatma Gandhi",
      ];
      setQuote(fallbackQuotes[Math.floor(Math.random() * fallbackQuotes.length)]);
    }
  }, []);

  // Main data fetching function
  const fetchData = useCallback(async () => {
    if (!user) {
      setError('User not authenticated. Please log in.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Get current time in IST
      const now = new Date();
      const istOffsetMs = 5.5 * 60 * 60 * 1000;
      const istNow = new Date(now.getTime() + istOffsetMs);

      // Initialize greeting based on IST time
      const hour = istNow.getHours();
      let greetingMsg;
      if (hour >= 4 && hour < 12) {
        greetingMsg = 'Good Morning';
      } else if (hour >= 12 && hour < 17) {
        greetingMsg = 'Good Afternoon';
      } else {
        greetingMsg = 'Good Evening';
      }
      setGreeting(greetingMsg);

      // Add debug logging for API calls
      console.log('Fetching attendance data for employee:', user.employeeId);
      
      // Fetch all required data in parallel
      const [
        employeesRes,
        employeeInfoRes,
        attendanceRes,
        shiftRes,
        leaveRecordsRes,
        otClaimRecordsRes,
        unclaimedOTRes,
        odRecordsRes,
        unclaimedCompRes,
        claimedCompRes,
        statsRes
      ] = await Promise.all([
        api.get('/employees').catch((err) => {
          console.error('Error fetching employees:', err);
          return { data: [] };
        }),
        api.get('/dashboard/employee-info').catch((err) => {
          console.error('Error fetching employee info:', err);
          return { data: {} };
        }),
        api.get('/dashboard/my-attendance').catch((err) => {
          console.error('Error fetching attendance:', err);
          return { 
            data: {
              todayStatus: 'Not Marked',
              checkInTime: null,
              checkOutTime: null,
              totalHoursToday: '0h 0m',
              monthlyPresent: 0,
              monthlyAbsent: 0,
              overtimeMinutes: 0,
              halfDay: null,
              currentShift: 'General (09:00-17:30)'
            }
          };
        }),
        api.get('/dashboard/my-shift').catch((err) => {
          console.error('Error fetching shift:', err);
          return { 
            data: {
              currentShift: {
                shiftName: 'General Shift',
                shiftTiming: '09:00 AM - 05:30 PM',
                breakTime: '1 hour',
                weeklyOff: 'Sunday',
                effectiveFrom: null,
                validUpto: null
              },
              employee: {
                name: '',
                employeeId: '',
                designation: '',
                department: ''
              }
            }
          };
        }),
        api.get('/leaves/my-leaves').catch((err) => {
          console.error('Error fetching leaves:', err);
          return { data: [] };
        }),
        api.get('/ot/claims/my-claims').catch((err) => {
          console.error('Error fetching OT claims:', err);
          return { data: { otClaimRecords: [] } };
        }),
        api.get('/ot/unclaimed').catch((err) => {
          console.error('Error fetching unclaimed OT:', err);
          return { data: [] };
        }),
        api.get('/od/my-od').catch((err) => {
          console.error('Error fetching OD records:', err);
          return { data: { odRecords: [] } };
        }),
        api.get('/compensatory/unclaimed').catch((err) => {
          console.error('Error fetching unclaimed comp:', err);
          return { data: [] };
        }),
        api.get('/compensatory', { params: { employeeId: user.employeeId, status: 'all' } }).catch((err) => {
          console.error('Error fetching compensatory:', err);
          return { data: { compClaims: [] } };
        }),
        api.get('/dashboard/employee-stats', {
          params: {
            attendanceView: 'monthly',
            fromDate: new Date(istNow.getFullYear(), istNow.getMonth(), 1).toISOString().split('T')[0],
            toDate: new Date(istNow.getFullYear(), istNow.getMonth() + 1, 0).toISOString().split('T')[0]
          }
        }).catch((err) => {
          console.error('Error fetching stats:', err);
          return { data: {} };
        })
      ]);

      // Process employee data
      const employees = Array.isArray(employeesRes.data) ? employeesRes.data : [];
      const employeeInfo = employeeInfoRes.data || {};
      const attendanceData = attendanceRes.data || {};
      const shiftData = shiftRes.data || {};
      const leaveRecords = leaveRecordsRes.data || [];
      const otClaimRecords = otClaimRecordsRes.data.otClaimRecords || [];
      const unclaimedOTRecords = unclaimedOTRes.data || [];
      const odRecords = odRecordsRes.data.odRecords || [];
      const unclaimedCompRecords = unclaimedCompRes.data || [];
      const claimedCompRecords = claimedCompRes.data.compClaims || [];
      const statsData = statsRes.data || {};

  

      // Log attendance data for debugging
      console.log('Attendance Data Received:', attendanceData);
      console.log('Shift Data Received:', shiftData);

      // Calculate birthday and work anniversary messages
      const birthdayEmployees = employees.filter(emp => {
        if (!emp.dateOfBirth) return false;
        const dob = new Date(emp.dateOfBirth);
        return dob.getMonth() === istNow.getMonth() && dob.getDate() === istNow.getDate();
      });

      const workAnniversaryEmployees = employees.filter(emp => {
        if (!emp.dateOfJoining) return false;
        const doj = new Date(emp.dateOfJoining);
        return doj.getMonth() === istNow.getMonth() && doj.getDate() === istNow.getDate();
      });

      const birthdayMessage = birthdayEmployees.length > 0 
        ? `Happy Birthday to ${birthdayEmployees.map(emp => emp.name).join(', ')}!` 
        : '';
      const workAnniversaryMessage = workAnniversaryEmployees.length > 0 
        ? `Happy Work Anniversary to ${workAnniversaryEmployees.map(emp => emp.name).join(', ')}!` 
        : '';

      // Check eligibility for OT claims
      const specialEligibleIds = ['23001', '21003', '23010'];
const sundayOnlyEligibleIds = ['16001'];
const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
let isEligibleEmployee = false;

    // Check special employee IDs first
if (specialEligibleIds.includes(user.employeeId)) {
  isEligibleEmployee = true;
  console.log('Employee eligible via special ID');
} 
// Check Sunday/Holiday only employees
else if (sundayOnlyEligibleIds.includes(user.employeeId)) {
  isEligibleEmployee = true;
  console.log('Employee eligible (Sunday/Holiday only)');
} 
// Check department and designation eligibility
else if (shiftData.employee) {
  const hasDepartment = eligibleDepartments.includes(shiftData.employee.department);
  const hasDesignation = eligibleDesignations.includes(shiftData.employee.designation);
  isEligibleEmployee = hasDepartment && hasDesignation;
  console.log('Department eligible:', hasDepartment, 'Designation eligible:', hasDesignation, 'Overall:', isEligibleEmployee);
}

setIsEligible(isEligibleEmployee);

      // Update state with real data
      setData({
        attendance: {
          todayStatus: attendanceData.todayStatus || 'Not Marked',
          checkInTime: attendanceData.checkInTime || null,
          checkOutTime: attendanceData.checkOutTime || null,
          totalHoursToday: attendanceData.totalHoursToday || '0h 0m',
          monthlyPresent: attendanceData.monthlyPresent || 0,
          monthlyAbsent: attendanceData.monthlyAbsent || 0,
          overtimeMinutes: attendanceData.overtimeMinutes || 0,
          halfDay: attendanceData.halfDay || null,
          currentShift: attendanceData.currentShift || 'General (09:00-17:30)'
        },
        shift: {
          shiftName: shiftData.currentShift?.shiftName || 'General Shift',
          shiftTiming: shiftData.currentShift?.shiftTiming || '09:00 AM - 05:30 PM',
          breakTime: shiftData.currentShift?.breakTime || '1 hour',
          weeklyOff: shiftData.currentShift?.weeklyOff || 'Sunday',
          effectiveFrom: shiftData.currentShift?.effectiveFrom || null,
          validUpto: shiftData.currentShift?.validUpto || null
        },
        employee: {
          name: shiftData.employee?.name || user.name || '',
          employeeId: shiftData.employee?.employeeId || user.employeeId || '',
          employeeType: employeeInfo.employeeType || '',
          department: shiftData.employee?.department || employeeInfo.department?.name || '',
          designation: shiftData.employee?.designation || employeeInfo.designation || '',
        },
        leaveBalances: {
          casualLeave: employeeInfo.paidLeaves || 0,
          medicalLeave: employeeInfo.medicalLeaves || 0,
          restrictedHolidays: employeeInfo.restrictedHolidays || 0,
          lwp: employeeInfo.unpaidLeavesTaken || 0,
        // ✅ Convert available hours to days using corrected function
    compensatory: calculateCompensatoryDays(employeeInfo.compensatoryAvailableHours || 0),
  },
        paidLeavesRemaining: employeeInfo.paidLeaves || 0,
        unpaidLeavesTaken: employeeInfo.unpaidLeavesTaken || 0,
        restrictedHolidays: employeeInfo.restrictedHolidays || 0,
        medicalLeaves: employeeInfo.medicalLeaves || 0,
        compensatoryLeaves: employeeInfo.compensatoryLeaves || 0,
    compensatoryAvailableHours: employeeInfo.compensatoryAvailableHours || 0,
compensatoryAvailable: employeeInfo.compensatoryAvailable || [], // keep if needed for table
        leaveRecords,
        overtimeHours: statsData.overtimeHours || 0,
        otClaimRecords,
        unclaimedOTRecords: unclaimedOTRecords.length > 0 ? unclaimedOTRecords : [],
        claimedOTRecords: otClaimRecords,
        unclaimedCompRecords,
        claimedCompRecords,
        odRecords,
        birthdayMessage,
        workAnniversaryMessage,
        companyAnnouncements: employeeInfo.companyAnnouncements || [],
      });
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      setError(err.response?.data?.message || 'Failed to fetch dashboard data. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Initial data fetch and quote fetch
  useEffect(() => {
    if (user) {
      fetchData();
      fetchQuote();
    }
  }, [fetchData, fetchQuote, user]);

  // Refresh data periodically (every 5 minutes)
  useEffect(() => {
    const refreshInterval = setInterval(() => {
      if (user) {
        fetchData();
      }
    }, 5 * 60 * 1000); // 5 minutes

    return () => clearInterval(refreshInterval);
  }, [fetchData, user]);

  if (loading) {
    return (
      <ContentLayout>
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-800 mx-auto mb-4"></div>
          <p className="text-lg font-semibold text-gray-700">Loading your dashboard...</p>
        </div>
      </ContentLayout>
    );
  }

  if (error) {
    return (
      <ContentLayout>
        <div className="text-center py-8 bg-red-50 rounded-lg mx-4">
          <p className="text-red-600 font-medium mb-4">{error}</p>
          <Button onClick={fetchData} className="mt-4 bg-blue-600 hover:bg-blue-700 text-white">
            Retry Loading Dashboard
          </Button>
        </div>
      </ContentLayout>
    );
  }

  const isConfirmedEmployee = data.employee.employeeType === 'Confirmed';

  const handleClick = () => {
    navigate("/employee/department-leaderboard");
  };

  return (
    <ContentLayout>
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="space-y-2">
              <div className="flex justify-between items-center">
  <div>
    <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-blue-600 to-blue-800 bg-clip-text text-transparent">
      {greeting}, {data.employee.name}!
    </h1>
  </div>

     
  
    {/* <Button 
      onClick={handleClick}
      className="bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600 text-white font-semibold shadow-lg hover:shadow-xl transition-all duration-300 flex items-center gap-2"
    >
      <Trophy className="h-5 w-5" />
      View Leaderboard
    </Button> */}
  
</div>

{/* 
{showLeaderboard && (
  <div className="animate-in fade-in duration-500">
    <DepartmentLeaderboard 
      userDepartment={data.employee.department}
      employeeId={data.employee.employeeId}
    />
  </div>
)} */}

            {quote && (
              <blockquote className="text-lg italic text-gray-700 bg-white/60 backdrop-blur-sm rounded-lg p-4 border-l-4 border-green-800 shadow-sm">
                <span className="text-blue-600 text-xl">❝</span> {quote} <span className="text-blue-600 text-xl">❞</span>
              </blockquote>
            )}
            <p className="text-gray-600 font-medium">
              {currentTime.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>

        


          {(data.birthdayMessage || data.workAnniversaryMessage) && (
            <div className="grid grid-cols-1 gap-4">
              {data.birthdayMessage && (
                <Card className="bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-lg hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1">
                  <CardContent className="p-4 text-center">
                    <p className="text-lg font-bold">
                      🎉 {data.birthdayMessage}
                    </p>
                  </CardContent>
                </Card>
              )}
              {data.workAnniversaryMessage && (
                <Card className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-lg hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1">
                  <CardContent className="p-4 text-center">
                    <p className="text-lg font-bold">
                      🎊 {data.workAnniversaryMessage}
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="border-0 shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:-translate-y-1 bg-white/80 backdrop-blur-sm border border-gray-100">
              <CardHeader className="pb-4 border-b border-gray-100">
                <CardTitle className="flex items-center gap-2 text-gray-800">
                  <Calendar className="h-5 w-5 text-blue-600" />
                  <span className="font-semibold">Today's Attendance</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-600">Status</span>
                  <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                    data.attendance.todayStatus === 'Present' || data.attendance.todayStatus.includes('Present') 
                      ? 'bg-green-100 text-green-800' 
                      : data.attendance.todayStatus === 'Absent' 
                        ? 'bg-red-100 text-red-800'
                        : data.attendance.todayStatus === 'Not Marked'
                          ? 'bg-gray-100 text-gray-800'
                          : 'bg-yellow-100 text-yellow-800'
                  }`}>
                    {data.attendance.todayStatus || 'Not Marked'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-600">Check In</span>
                  <span className="font-semibold text-gray-800">{data.attendance.checkInTime || 'Not yet'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-600">Check Out</span>
                  <span className="font-semibold text-gray-800">{data.attendance.checkOutTime || 'Not yet'}</span>
                </div>
                {/* <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-600">Hours Today</span>
                  <span className="font-semibold text-blue-600">{data.attendance.totalHoursToday || '0h 0m'}</span>
                </div> */}
                {data.attendance.overtimeMinutes > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-600">Overtime</span>
                    <span className="font-semibold text-purple-600">
                      {Math.floor(data.attendance.overtimeMinutes / 60)}h {data.attendance.overtimeMinutes % 60}m
                    </span>
                  </div>
                )}
                {data.attendance.halfDay && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-600">Half Day</span>
                    <span className="font-semibold text-orange-600">{data.attendance.halfDay}</span>
                  </div>
                )}
                {/* <div className="pt-4 border-t border-gray-100 grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-medium text-gray-500">This Month</p>
                    <p className="text-lg font-bold text-green-600">
                      {data.attendance.monthlyPresent || 0} Present
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-gray-500">Absents</p>
                    <p className="text-lg font-bold text-red-600">
                      {data.attendance.monthlyAbsent || 0} Days
                    </p>
                  </div>
                </div> */}
              </CardContent>
            </Card>

            <Card className="border-0 shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:-translate-y-1 bg-white/80 backdrop-blur-sm border border-gray-100">
              <CardHeader className="pb-4 border-b border-gray-100">
                <CardTitle className="flex items-center gap-2 text-gray-800">
                  <Clock className="h-5 w-5 text-purple-600" />
                  <span className="font-semibold">Current Shift Details</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-600">Shift</span>
                  <span className="font-semibold text-gray-800">{data.shift.shiftName || 'Not Assigned'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-600">Timing</span>
                  <span className="font-semibold text-gray-800">{data.shift.shiftTiming || '09:00 AM - 05:30 PM'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-600">Weekly Off</span>
                  <span className="font-semibold text-gray-800">{data.shift.weeklyOff || 'Sunday'}</span>
                </div>
                {(data.shift.effectiveFrom || data.shift.validUpto) && (
                  <div className="flex flex-col gap-2 bg-gray-50 p-3 rounded-lg">
                    {data.shift.effectiveFrom && (
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-gray-700">Effective From:</span>
                        <span className="text-gray-900 font-semibold">{new Date(data.shift.effectiveFrom).toLocaleDateString()}</span>
                      </div>
                    )}
                    {data.shift.validUpto && (
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-gray-700">Valid Until:</span>
                        <span className="text-gray-900 font-semibold">{new Date(data.shift.validUpto).toLocaleDateString()}</span>
                      </div>
                    )}
                  </div>
                )}
                <div className="pt-4 border-t border-gray-100">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-gray-500" />
                    <span className="text-sm font-medium text-gray-700">{data.employee.employeeId || 'N/A'}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <Briefcase className="h-4 w-4 text-gray-500" />
                    <span className="text-sm font-medium text-gray-700">
                      {data.employee.designation || 'N/A'}  {data.employee.department }
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-gray-800 mb-6 flex items-center gap-2">
              <span className="w-2 h-8 bg-gradient-to-b from-blue-500 to-purple-500 rounded-full"></span>
              Leave Balances
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              <Card className="bg-gradient-to-br from-blue-50 to-blue-100 border-0 shadow-md hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1 border border-blue-200">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-blue-700 flex items-center gap-2">
                    <span className="w-2 h-2 bg-blue-500 rounded-full"></span>
                    Casual Leave (CL)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-blue-600">
                    {data.leaveBalances.casualLeave}
                  </p>
                  <p className="text-sm text-blue-800 mt-1 font-medium">Days available</p>
                </CardContent>
              </Card>

              {isConfirmedEmployee && (
                <Card className="bg-gradient-to-br from-green-50 to-green-100 border-0 shadow-md hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1 border border-green-200">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-semibold text-green-700 flex items-center gap-2">
                      <span className="w-2 h-2 bg-green-500 rounded-full"></span>
                      Medical Leave (ML)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-3xl font-bold text-green-600">
                      {data.leaveBalances.medicalLeave}
                    </p>
                    <p className="text-sm text-green-800 mt-1 font-medium">Days available</p>
                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 mt-2 text-xs font-semibold bg-green-100 text-green-800">
                      Confirmed Employee
                    </span>
                  </CardContent>
                </Card>
              )}

              <Card className="bg-gradient-to-br from-orange-50 to-orange-100 border-0 shadow-md hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1 border border-orange-200">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-orange-700 flex items-center gap-2">
                    <span className="w-2 h-2 bg-orange-500 rounded-full"></span>
                    Restricted Holidays (RH)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-orange-600">
                    {data.leaveBalances.restrictedHolidays}
                  </p>
                  <p className="text-sm text-orange-800 mt-1 font-medium">Days remaining</p>
                </CardContent>
              </Card>

              <Card className="bg-gradient-to-br from-red-50 to-red-100 border-0 shadow-md hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1 border border-red-200">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-red-700 flex items-center gap-2">
                    <span className="w-2 h-2 bg-red-500 rounded-full"></span>
                    Unpaid Leave (LWP)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-red-600">
                    {data.leaveBalances.lwp}
                  </p>
                  <p className="text-sm text-red-800 mt-1 font-medium">Days taken</p>
                </CardContent>
              </Card>

      <Card className="bg-gradient-to-br from-purple-50 to-purple-100 border-0 shadow-md hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1 border border-purple-200">
  <CardHeader className="pb-3">
    <CardTitle className="text-base font-semibold text-purple-700 flex items-center gap-2">
      <span className="w-2 h-2 bg-purple-500 rounded-full"></span>
      Compensatory Leave
    </CardTitle>
  </CardHeader>
  <CardContent>
    {/* ✅ Display days calculated from hours */}
    <p className="text-3xl font-bold text-purple-600">
      {calculateCompensatoryDays(data.compensatoryAvailableHours)}
    </p>
    <p className="text-sm text-purple-800 mt-1 font-medium">
      Days available
    </p>
    
    {/* ✅ Show hours breakdown for clarity */}
    {data.compensatoryAvailableHours > 0 && (
      <div className="mt-3 pt-3 border-t border-purple-200">
        <p className="text-xs text-purple-700 text-center">
          {data.compensatoryAvailableHours} hours total
        </p>
        <p className="text-xs text-purple-600 mt-1 text-center">
          💡 8 hrs = 1 day, 5 hrs = 0.5 day
        </p>
      </div>
    )}
  </CardContent>
</Card>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 w-full max-w-7xl">
            {data.unclaimedCompRecords.length > 0 && (
              <Card className="border-0 shadow-xl hover:shadow-2xl transition-all duration-300 bg-white/80 backdrop-blur-sm border border-gray-100">
                <CardHeader>
                  <CardTitle className="text-xl font-semibold text-gray-800">Compensatory Records</CardTitle>
                </CardHeader>
                <CardContent>
                  <CompensatoryTable
                    unclaimedCompRecords={data.unclaimedCompRecords}
                    claimedCompRecords={data.claimedCompRecords}
                    onClaimSuccess={fetchData}
                  />
                </CardContent>
              </Card>
            )}

        {(data.unclaimedOTRecords.length > 0 || data.claimedOTRecords.length > 0) && (
  <Card className="border-0 shadow-xl hover:shadow-2xl transition-all duration-300 bg-white/80 backdrop-blur-sm border border-gray-100">
    <CardHeader>
      <CardTitle className="text-xl font-semibold text-gray-800 flex items-center gap-2">
        Overtime Records
        {isEligible && (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
            Eligible Employee
          </span>
        )}
      </CardTitle>
      <p className="text-sm text-gray-600 mt-2">
        You can claim overtime for hours worked beyond your shift. Claims must be submitted by 11:59 PM the next day.
      </p>
    </CardHeader>
    <CardContent>
      <OTTable
        unclaimedOTRecords={data.unclaimedOTRecords}
        claimedOTRecords={data.claimedOTRecords}
        onClaimSuccess={fetchData}
      />
    </CardContent>
  </Card>
)} 
          </div>
        </div>
      </div>
    </ContentLayout>
  );
}

export default EmployeeDashboard;