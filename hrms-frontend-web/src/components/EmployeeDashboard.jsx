import React, { useEffect, useContext, useCallback, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Calendar, Clock, User, Briefcase } from 'lucide-react';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import ContentLayout from './ContentLayout';
import io from 'socket.io-client';
import OTTable from './OTTable';
import CompensatoryTable from './CompensatoryTable';

function EmployeeDashboard() {
  const { user } = useContext(AuthContext);
  const [data, setData] = useState({
    attendance: {
      todayStatus: 'Present',
      checkInTime: '09:15 AM',
      checkOutTime: null,
      totalHoursToday: '4h 30m',
      monthlyPresent: 18,
      monthlyAbsent: 2,
    },
    shift: {
      shiftName: 'General Shift',
      shiftTiming: '09:00 AM - 05:30 PM',
      breakTime: '1 hour',
      weeklyOff: 'Sunday',
    },
    employee: {
      name: 'John Doe',
      employeeId: 'EMP001',
      employeeType: 'Confirmed',
      department: 'IT',
      designation: 'Software Developer',
    },
    leaveBalances: {
      casualLeave: 12,
      medicalLeave: 8,
      restrictedHolidays: 1,
      lwp: 0,
      compensatory: 2,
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

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (user?.employeeId) {
      const socketInstance = io(import.meta.env.VITE_APP_API_URL || 'http://localhost:5000', {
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

  const fetchData = useCallback(async () => {
    if (!user) {
      setError('User not authenticated. Please log in.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const now = new Date();
      const istOffsetMs = 5.5 * 60 * 60 * 1000;
      const istNow = new Date(now.getTime() + istOffsetMs);

      const [
        employeesRes,
        employeeInfoRes,
        leaveRecordsRes,
        otClaimRecordsRes,
        unclaimedOTRes,
        odRecordsRes,
        unclaimedCompRes,
        claimedCompRes
      ] = await Promise.all([
        api.get('/employees').catch(() => ({ data: [] })),
        api.get('/dashboard/employee-info').catch(() => ({ data: {} })),
        api.get('/leaves/my-leaves').catch(() => ({ data: [] })),
        api.get('/ot/claims/my-claims').catch(() => ({ data: { otClaimRecords: [] } })),
        api.get('/ot/unclaimed').catch(() => ({ data: [] })),
        api.get('/od/my-od').catch(() => ({ data: { odRecords: [] } })),
        api.get('/compensatory/unclaimed').catch(() => ({ data: [] })),
        api.get('/compensatory', { params: { employeeId: user.employeeId, status: 'all' } }).catch(() => ({ data: { compClaims: [] } })),
      ]);

      const employees = Array.isArray(employeesRes.data) ? employeesRes.data : [];
      const employeeInfo = employeeInfoRes.data || {};
      const leaveRecords = leaveRecordsRes.data || [];
      const otClaimRecords = otClaimRecordsRes.data.otClaimRecords || [];
      const unclaimedOTRecords = unclaimedOTRes.data || [];
      const odRecords = odRecordsRes.data.odRecords || [];
      const unclaimedCompRecords = unclaimedCompRes.data || [];
      const claimedCompRecords = claimedCompRes.data.compClaims || [];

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

      const quotes = [
        "The only way to do great work is to love what you do. - Steve Jobs",
        "Success is not final, failure is not fatal: It is the courage to continue that counts. - Winston Churchill",
        "Believe you can and you're halfway there. - Theodore Roosevelt",
        "Hard work beats talent when talent doesn't work hard. - Tim Notke",
        "The future depends on what you do today. - Mahatma Gandhi",
      ];
      const randomQuote = quotes[Math.floor(Math.random() * quotes.length)];
      setQuote(randomQuote);

      const hour = istNow.getHours();
      const greetingMsg = hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening';
      setGreeting(greetingMsg);

      const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
      const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
      const isEligibleEmployee = eligibleDepartments.includes(employeeInfo.department?.name) && 
                                eligibleDesignations.includes(employeeInfo.designation);
      setIsEligible(isEligibleEmployee);

      setData({
        attendance: {
          todayStatus: 'Present',
          checkInTime: '09:15 AM',
          checkOutTime: null,
          totalHoursToday: '4h 30m',
          monthlyPresent: 18,
          monthlyAbsent: 2,
        },
        shift: {
          shiftName: 'General Shift',
          shiftTiming: '09:00 AM - 05:30 PM',
          breakTime: '1 hour',
          weeklyOff: 'Sunday',
        },
        employee: {
          name: user.name || 'John Doe',
          employeeId: user.employeeId || 'EMP001',
          employeeType: employeeInfo.employeeType || 'Confirmed',
          department: employeeInfo.department?.name || 'IT',
          designation: employeeInfo.designation || 'Software Developer',
        },
        leaveBalances: {
          casualLeave: employeeInfo.paidLeaves || 0,
          medicalLeave: employeeInfo.medicalLeaves || 0,
          restrictedHolidays: employeeInfo.restrictedHolidays || 0,
          lwp: employeeInfo.unpaidLeavesTaken || 0,
          compensatory: employeeInfo.compensatoryLeaves || 0,
        },
        paidLeavesRemaining: employeeInfo.paidLeaves || 0,
        unpaidLeavesTaken: employeeInfo.unpaidLeavesTaken || 0,
        restrictedHolidays: employeeInfo.restrictedHolidays || 0,
        medicalLeaves: employeeInfo.medicalLeaves || 0,
        compensatoryLeaves: employeeInfo.compensatoryLeaves || 0,
        compensatoryAvailable: employeeInfo.compensatoryAvailable || [],
        leaveRecords,
        overtimeHours: employeeInfo.overtimeHours || 0,
        otClaimRecords,
        unclaimedOTRecords,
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

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const isConfirmedEmployee = data.employee.employeeType === 'Confirmed';

  if (loading) {
    return (
      <ContentLayout>
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p>Loading dashboard data...</p>
        </div>
      </ContentLayout>
    );
  }

  if (error) {
    return (
      <ContentLayout>
        <div className="text-center py-8 text-red-600">
          <p>{error}</p>
          <Button onClick={fetchData} className="mt-4">
            Retry
          </Button>
        </div>
      </ContentLayout>
    );
  }

  return (
    <ContentLayout>
      <div className="min-h-screen bg-background p-4 md:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="space-y-2">
            <h1 className="text-3xl md:text-4xl font-bold text-foreground">
              {greeting}, {data.employee.name}!
            </h1>
            <p className="text-muted-foreground">
              {currentTime.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>

          {data.birthdayMessage && (
            <Card className="bg-gradient-to-br from-pink-100 to-pink-200 shadow-md hover:shadow-lg transition-shadow">
              <CardContent className="p-3 sm:p-4 text-center">
                <p className="text-base sm:text-lg font-semibold text-pink-900">
                  {data.birthdayMessage}
                </p>
              </CardContent>
            </Card>
          )}
          {data.workAnniversaryMessage && (
            <Card className="bg-gradient-to-br from-green-100 to-green-200 shadow-md hover:shadow-lg transition-shadow">
              <CardContent className="p-3 sm:p-4 text-center">
                <p className="text-base sm:text-lg font-semibold text-green-900">
                  {data.workAnniversaryMessage}
                </p>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-primary" />
                  Today's Attendance
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Status</span>
                  <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-[hsl(var(--attendance-present))] text-[hsl(var(--attendance-present-foreground))]">
                    {data.attendance.todayStatus}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Check In</span>
                  <span className="font-semibold">{data.attendance.checkInTime}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Check Out</span>
                  <span className="font-semibold">{data.attendance.checkOutTime || 'Not yet'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Hours Today</span>
                  <span className="font-semibold text-primary">{data.attendance.totalHoursToday}</span>
                </div>
                <div className="pt-4 border-t grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground">This Month</p>
                    <p className="text-lg font-bold text-[hsl(var(--attendance-present))]">
                      {data.attendance.monthlyPresent} Present
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Absents</p>
                    <p className="text-lg font-bold text-[hsl(var(--attendance-absent))]">
                      {data.attendance.monthlyAbsent} Days
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-primary" />
                  Current Shift Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Shift</span>
                  <span className="font-semibold">{data.shift.shiftName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Timing</span>
                  <span className="font-semibold">{data.shift.shiftTiming}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Break Time</span>
                  <span className="font-semibold">{data.shift.breakTime}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Weekly Off</span>
                  <span className="font-semibold">{data.shift.weeklyOff}</span>
                </div>
                <div className="pt-4 border-t">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">{data.employee.employeeId}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <Briefcase className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">
                      {data.employee.designation} • {data.employee.department}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-foreground mb-4">Leave Balances</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              <Card className="bg-gradient-to-br from-[hsl(var(--casual-leave))]/10 to-[hsl(var(--casual-leave))]/5 border-[hsl(var(--casual-leave))]/20">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base text-[hsl(var(--casual-leave))]">
                    Casual Leave (CL)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-[hsl(var(--casual-leave))]">
                    {data.leaveBalances.casualLeave}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">Days available</p>
                </CardContent>
              </Card>

              {isConfirmedEmployee && (
                <Card className="bg-gradient-to-br from-[hsl(var(--medical-leave))]/10 to-[hsl(var(--medical-leave))]/5 border-[hsl(var(--medical-leave))]/20">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base text-[hsl(var(--medical-leave))]">
                      Medical Leave (ML)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                  <p className="text-3xl font-bold text-[hsl(var(--medical-leave))]">
                    {data.leaveBalances.medicalLeave}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">Days available</p>
                  <span className="inline-flex items-center rounded-full px-2.5 py-0.5 mt-2 text-xs font-semibold bg-secondary text-secondary-foreground">
                    Confirmed Employee
                  </span>
                </CardContent>
                </Card>
              )}

              <Card className="bg-gradient-to-br from-[hsl(var(--restricted-holiday))]/10 to-[hsl(var(--restricted-holiday))]/5 border-[hsl(var(--restricted-holiday))]/20">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base text-[hsl(var(--restricted-holiday))]">
                    Restricted Holidays (RH)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-[hsl(var(--restricted-holiday))]">
                    {data.leaveBalances.restrictedHolidays}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">Days remaining</p>
                </CardContent>
              </Card>

              <Card className="bg-gradient-to-br from-[hsl(var(--lwp))]/10 to-[hsl(var(--lwp))]/5 border-[hsl(var(--lwp))]/20">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base text-[hsl(var(--lwp))]">
                    Unpaid Leave (LWP)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-[hsl(var(--lwp))]">
                    {data.leaveBalances.lwp}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">Days taken</p>
                </CardContent>
              </Card>

              <Card className="bg-gradient-to-br from-[hsl(var(--compensatory))]/10 to-[hsl(var(--compensatory))]/5 border-[hsl(var(--compensatory))]/20">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base text-[hsl(var(--compensatory))]">
                    Compensatory Leave
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold text-[hsl(var(--compensatory))]">
                    {data.leaveBalances.compensatory}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">Days available</p>
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 w-full max-w-7xl overflow-x-auto">
            {data.unclaimedCompRecords.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base sm:text-lg">Compensatory Records</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <CompensatoryTable
                    unclaimedCompRecords={data.unclaimedCompRecords}
                    claimedCompRecords={data.claimedCompRecords}
                    onClaimSuccess={fetchData}
                  />
                </CardContent>
              </Card>
            )}

            {isEligible && (data.unclaimedOTRecords.length > 0 || data.claimedOTRecords.length > 0) && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                    Overtime Records
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                      Eligible Employee
                    </span>
                  </CardTitle>
                  <p className="text-sm text-gray-600">
                    You can claim overtime for hours worked beyond your shift. Claims must be submitted by 11:59 PM the next day.
                  </p>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <OTTable
                    unclaimedOTRecords={data.unclaimedOTRecords}
                    claimedOTRecords={data.claimedOTRecords}
                    onClaimSuccess={fetchData}
                  />
                </CardContent>
              </Card>
            )}

            {!isEligible && (
              <Card className="border-dashed border-2 border-gray-300">
                <CardContent className="p-6 text-center">
                  <p className="text-gray-600">
                    Overtime claims are available for employees in Production, Mechanical, Testing, Inspection and AMETL departments 
                    with Technician, Sr. Technician, or Junior Engineer designations.
                  </p>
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
