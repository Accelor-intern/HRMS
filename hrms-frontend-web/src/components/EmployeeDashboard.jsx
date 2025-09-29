import React, { useEffect, useContext, useCallback, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import ContentLayout from './ContentLayout';
import io from 'socket.io-client';
import OTTable from './OTTable';
import CompensatoryTable from './CompensatoryTable';
import Clock from 'react-clock';
import 'react-clock/dist/Clock.css';

function EmployeeDashboard() {
  const { user } = useContext(AuthContext);
  const [data, setData] = useState({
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

      // Fetch all data in parallel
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

      // Process birthday messages
      const birthdayEmployees = employees.filter(emp => {
        if (!emp.dateOfBirth) return false;
        const dob = new Date(emp.dateOfBirth);
        return dob.getMonth() === istNow.getMonth() && dob.getDate() === istNow.getDate();
      });

      // Process work anniversary messages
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

      // Random motivational quotes
      const quotes = [
        "The only way to do great work is to love what you do. - Steve Jobs",
        "Success is not final, failure is not fatal: It is the courage to continue that counts. - Winston Churchill",
        "Believe you can and you're halfway there. - Theodore Roosevelt",
        "Hard work beats talent when talent doesn't work hard. - Tim Notke",
        "The future depends on what you do today. - Mahatma Gandhi",
      ];
      const randomQuote = quotes[Math.floor(Math.random() * quotes.length)];
      setQuote(randomQuote);

      // Set greeting based on time
      const hour = istNow.getHours();
      const greetingMsg = hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening';
      setGreeting(greetingMsg);

      // Check OT eligibility
      const eligibleDepartments = ['Production', 'Mechanical', 'AMETL','Testing','Inspection'];
      const eligibleDesignations = ['Technician', 'Sr. Technician', 'Junior Engineer'];
      const isEligibleEmployee = eligibleDepartments.includes(employeeInfo.department?.name) && 
                                eligibleDesignations.includes(employeeInfo.designation);
      setIsEligible(isEligibleEmployee);

      setData({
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
      <div className="p-4 sm:p-6 space-y-6 sm:space-y-8 w-full max-w-7xl mx-auto">
        {/* Greeting and Quote */}
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl font-bold text-blue-900 mb-2 sm:mb-4">
            {greeting}, {user.name}!
          </h1>
          <p className="text-base sm:text-lg text-gray-700 italic">{quote}</p>
        </div>

        {/* Birthday and Work Anniversary Messages */}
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

        {/* Leave Balance Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-6">
          {/* Casual Leave */}
          <Card className="w-full bg-gradient-to-br from-blue-100 to-blue-200 shadow-md hover:shadow-lg transition-shadow">
            <CardHeader className="p-3 sm:p-4">
              <CardTitle className="text-base sm:text-lg font-semibold text-blue-900">
                Casual Leave (CL)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4 text-center">
              <p className="text-xl sm:text-2xl font-bold text-blue-700">Balance: {data.paidLeavesRemaining || 0}</p>
              <p className="text-sm sm:text-md text-blue-600">Available for use</p>
            </CardContent>
          </Card>

          {/* Medical Leave */}
          <Card className="w-full bg-gradient-to-br from-red-100 to-red-200 shadow-md hover:shadow-lg transition-shadow">
            <CardHeader className="p-3 sm:p-4">
              <CardTitle className="text-base sm:text-lg font-semibold text-red-900">
                Medical Leave (ML)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4 text-center">
              <p className="text-xl sm:text-2xl font-bold text-red-700">Balance: {data.medicalLeaves || 0}</p>
              <p className="text-sm sm:text-md text-red-600">For confirmed employees</p>
            </CardContent>
          </Card>

          {/* Restricted Holidays */}
          <Card className="w-full bg-gradient-to-br from-yellow-100 to-yellow-200 shadow-md hover:shadow-lg transition-shadow">
            <CardHeader className="p-3 sm:p-4">
              <CardTitle className="text-base sm:text-lg font-semibold text-yellow-900">
                Restricted Holidays (RH)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4 text-center">
              <p className="text-xl sm:text-2xl font-bold text-yellow-700">
                Balance: {data.restrictedHolidays || 0}
              </p>
              <p className="text-sm sm:text-md text-yellow-600">Out of 1 allowed</p>
            </CardContent>
          </Card>

          {/* Unpaid Leave */}
          <Card className="w-full bg-gradient-to-br from-purple-100 to-purple-200 shadow-md hover:shadow-lg transition-shadow">
            <CardHeader className="p-3 sm:p-4">
              <CardTitle className="text-base sm:text-lg font-semibold text-purple-900">
                Unpaid Leave (LWP)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4 text-center">
              <p className="text-xl sm:text-2xl font-bold text-purple-700">
                Taken: {data.unpaidLeavesTaken || 0}
              </p>
              <p className="text-sm sm:text-md text-purple-600">Days this year</p>
            </CardContent>
          </Card>

          {/* Compensatory Leave */}
          <Card className="w-full bg-gradient-to-br from-teal-100 to-teal-200 shadow-md hover:shadow-lg transition-shadow">
            <CardHeader className="p-3 sm:p-4">
              <CardTitle className="text-base sm:text-lg font-semibold text-teal-900">
                Compensatory Leave
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4 text-center">
              <p className="text-xl sm:text-2xl font-bold text-teal-700">
                Balance: {(data.compensatoryLeaves || 0)}h
              </p>
              <p className="text-sm sm:text-md text-teal-600">Available hours</p>
            </CardContent>
          </Card>

          {/* Clock Card - shown when space available
          <Card className="w-full sm:col-span-2 md:col-span-1 lg:col-span-2 xl:col-span-1 bg-gradient-to-br from-gray-100 to-gray-200 shadow-md hover:shadow-lg transition-shadow">
            <CardContent className="p-3 sm:p-4 h-full flex flex-col sm:flex-row items-center justify-around">
              <div className="flex items-center justify-center w-full sm:w-1/2 mb-4 sm:mb-0">
                <Clock value={currentTime} size={80} className="sm:w-[100px] md:w-[120px]" />
              </div>
              <div className="flex flex-col items-center justify-center w-full sm:w-1/2 space-y-1">
                <p className="text-2xl sm:text-3xl font-bold text-blue-900">
                  {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </p>
                <p className="text-xs sm:text-sm text-blue-900">
                  {currentTime.toLocaleDateString(undefined, {
                    weekday: 'long',
                    month: 'short',
                    day: 'numeric',
                  })}
                </p>
              </div>
            </CardContent>
          </Card> */}
        </div>

        {/* OT and Compensatory Records */}
        <div className="mt-8 grid grid-cols-1 gap-6 w-full max-w-7xl overflow-x-auto">
          {/* Compensatory Records */}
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

          {/* OT Records - Only show for eligible employees */}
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

          {/* Message for non-eligible employees */}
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
    </ContentLayout>
  );
}

export default EmployeeDashboard;