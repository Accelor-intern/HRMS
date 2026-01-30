import React, { useState, useEffect, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Download,
  User,
  Filter,
  X,
  Clock,
  FileText,
  TrendingUp,
  Search,
  AlertCircle,
  Eye,
} from 'lucide-react';

const SalaryCompilation = () => {
  const { user, loading: authLoading } = useContext(AuthContext);
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [compilationData, setCompilationData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [error, setError] = useState(null);
  
  const [filters, setFilters] = useState({
    employeeId: '',
    departmentId: 'all',
    dateFrom: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    dateTo: new Date().toISOString().split('T')[0],
    filterType: 'monthly'
  });

  const fetchWithAuth = async (url) => {
    const token = localStorage.getItem('token');
    
    if (!token) {
      throw new Error('No authentication token found. Please log in.');
    }

    const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
    const fullURL = `${baseURL}${url}`;

    const response = await fetch(fullURL, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      const text = await response.text();
      console.error('❌ Received non-JSON response:', text.substring(0, 200));
      throw new Error(`Server returned HTML instead of JSON`);
    }

    const data = await response.json();

    if (!response.ok) {
      console.error('❌ API Error:', data);
      throw new Error(data.message || `HTTP ${response.status}`);
    }

    return data;
  };

  useEffect(() => {
    if (!authLoading && user) {
      fetchDepartments();
      fetchEmployees();
    }
  }, [authLoading, user]);

  useEffect(() => {
    if (filters.filterType !== 'custom') {
      updateDatesByFilterType();
    }
  }, [filters.filterType]);

  const updateDatesByFilterType = () => {
    const today = new Date();
    let from, to;

    switch (filters.filterType) {
      case 'daily':
        from = to = today.toISOString().split('T')[0];
        break;
      case 'weekly':
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - today.getDay());
        from = weekStart.toISOString().split('T')[0];
        to = today.toISOString().split('T')[0];
        break;
      case 'monthly':
        from = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
        to = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().split('T')[0];
        break;
      case 'yearly':
        from = new Date(today.getFullYear(), 0, 1).toISOString().split('T')[0];
        to = new Date(today.getFullYear(), 11, 31).toISOString().split('T')[0];
        break;
      default:
        return;
    }

    setFilters(prev => ({ ...prev, dateFrom: from, dateTo: to }));
  };

  const fetchDepartments = async () => {
    try {
      setError(null);
      const data = await fetchWithAuth('/api/salary-compilation/departments');
      setDepartments(data || []);
    } catch (error) {
      console.error('❌ Failed to fetch departments:', error);
      setError(`Failed to load departments: ${error.message}`);
    }
  };

  const fetchEmployees = async () => {
    try {
      setError(null);
      const data = await fetchWithAuth('/api/salary-compilation/employees');
      setEmployees(data || []);
    } catch (error) {
      console.error('❌ Failed to fetch employees:', error);
      setError(`Failed to load employees: ${error.message}`);
    }
  };

  const fetchCompilationData = async () => {
    if (!user) {
      setError('You must be logged in to fetch data.');
      return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const params = new URLSearchParams({
        fromDate: filters.dateFrom,
        toDate: filters.dateTo,
      });
      if (filters.employeeId) params.append('employeeId', filters.employeeId);
      if (filters.departmentId !== 'all') params.append('departmentId', filters.departmentId);

      const query = params.toString();

      const [attendance, leaves, ods, compensatory, ots, balances, apologies] = await Promise.all([
        fetchWithAuth(`/api/salary-compilation/attendance?${query}`),
        fetchWithAuth(`/api/salary-compilation/leaves?${query}`),
        fetchWithAuth(`/api/salary-compilation/od?${query}`),
        fetchWithAuth(`/api/salary-compilation/compensatory?${query}`),
        fetchWithAuth(`/api/salary-compilation/ot?${query}`),
        fetchWithAuth(`/api/salary-compilation/employee-balances?${query}`),
        fetchWithAuth(`/api/salary-compilation/apology-counts?${query}`)
      ]);

      console.log('📊 Data received:', {
        attendance: attendance.attendance?.length || 0,
        leaves: leaves.leaves?.length || 0,
        ods: ods.odRecords?.length || 0,
        compensatory: compensatory.compensatoryClaims?.length || 0,
        ots: ots.otClaims?.length || 0,
        balances: balances.balances?.length || 0,
        apologies: apologies.apologyCounts?.length || 0
      });

      const consolidated = consolidateData(
        attendance.attendance || [],
        leaves.leaves || [],
        ods.odRecords || [],
        compensatory.compensatoryClaims || [],
        ots.otClaims || [],
        balances.balances || [],
        apologies.apologyCounts || []
      );

      setCompilationData(consolidated);
    } catch (error) {
      console.error('Failed to fetch compilation data:', error);
      setError(`Failed to fetch data: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  // ✅ FIXED: Consolidated data function with proper leave counting
  const consolidateData = (attendance, leaves, ods, compensatory, ots, balances, apologies) => {
    const employeeMap = new Map();

    // ✅ First, initialize from balances (all employees)
    balances.forEach(balance => {
      if (!employeeMap.has(balance.employeeId)) {
        employeeMap.set(balance.employeeId, {
          employeeId: balance.employeeId,
          name: balance.name,
          designation: balance.designation || 'N/A',
          department: balance.departmentName || 'N/A',
          attendance: {
            present: 0,
            absent: 0,
            halfDay: 0,
            lateArrival: 0,
            totalDays: 0
          },
          leaves: {
            casual: 0,
            medical: 0,
            lwp: 0,
            maternity: 0,
            paternity: 0,
            restricted: 0,
            emergency: 0,
            compensatory: 0,
            total: 0,
            pending: 0,
            approved: 0
          },
          od: { approved: 0, pending: 0, hours: 0, total: 0 },
          compensatory: { claimed: 0, hours: 0, pending: 0, approved: 0 },
          ot: { hours: 0, claims: 0, pending: 0, approved: 0 },
          balances: {
            paidLeaves: balance.paidLeaves || 0,
            medicalLeaves: balance.medicalLeaves || 0,
            restrictedHolidays: balance.restrictedHolidays || 0,
            compensatoryLeaves: balance.compensatoryLeaves || 0
          },
          apologyCount: 0,
          rawLeaves: [],
          rawOT: [],
          rawCompensatory: [],
          rawOD: []
        });
      }
    });

    // ✅ Add from attendance records (for employees not in balances)
    attendance.forEach(record => {
      if (!employeeMap.has(record.employeeId)) {
        employeeMap.set(record.employeeId, {
          employeeId: record.employeeId,
          name: record.name,
          designation: record.designation || 'N/A',
          department: record.departmentName || record.department?.name || 'N/A',
          attendance: {
            present: 0,
            absent: 0,
            halfDay: 0,
            lateArrival: 0,
            totalDays: 0
          },
          leaves: {
            casual: 0,
            medical: 0,
            lwp: 0,
            maternity: 0,
            paternity: 0,
            restricted: 0,
            emergency: 0,
            compensatory: 0,
            total: 0,
            pending: 0,
            approved: 0
          },
          od: { approved: 0, pending: 0, hours: 0, total: 0 },
          compensatory: { claimed: 0, hours: 0, pending: 0, approved: 0 },
          ot: { hours: 0, claims: 0, pending: 0, approved: 0 },
          balances: { paidLeaves: 0, medicalLeaves: 0, restrictedHolidays: 0, compensatoryLeaves: 0 },
          apologyCount: 0,
          rawLeaves: [],
          rawOT: [],
          rawCompensatory: [],
          rawOD: []
        });
      }

      const emp = employeeMap.get(record.employeeId);
      emp.attendance.totalDays++;
      
      const status = (record.status || '').toUpperCase();
      if (status.includes('PRESENT') || status === 'P') emp.attendance.present++;
      if (status.includes('ABSENT') || status.includes('AWI') || status === 'A') emp.attendance.absent++;
      if (status.includes('HALF') || status.includes('HD')) emp.attendance.halfDay++;
      if (status.includes('LA') || status.includes('LATE')) emp.attendance.lateArrival++;
    });

    // ✅ FIXED: Process leaves correctly
    leaves.forEach(leave => {
      // Get or create employee entry
      if (!employeeMap.has(leave.employeeId)) {
        employeeMap.set(leave.employeeId, {
          employeeId: leave.employeeId,
          name: leave.name,
          designation: leave.designation || 'N/A',
          department: leave.departmentName || leave.department?.name || 'N/A',
          attendance: { present: 0, absent: 0, halfDay: 0, lateArrival: 0, totalDays: 0 },
          leaves: {
            casual: 0, medical: 0, lwp: 0, maternity: 0, paternity: 0,
            restricted: 0, emergency: 0, compensatory: 0, total: 0, pending: 0, approved: 0
          },
          od: { approved: 0, pending: 0, hours: 0, total: 0 },
          compensatory: { claimed: 0, hours: 0, pending: 0, approved: 0 },
          ot: { hours: 0, claims: 0, pending: 0, approved: 0 },
          balances: { paidLeaves: 0, medicalLeaves: 0, restrictedHolidays: 0, compensatoryLeaves: 0 },
          apologyCount: 0,
          rawLeaves: [],
          rawOT: [],
          rawCompensatory: [],
          rawOD: []
        });
      }

      const emp = employeeMap.get(leave.employeeId);
      
      // Store raw leave for details view
      emp.rawLeaves.push(leave);
      
      // Calculate days for this leave
      const days = leave.calculatedDays || 1;
      
      // Determine leave type and count
      const leaveType = (leave.leaveType || '').toLowerCase();
      const status = leave.status;
      
      // Check if approved (for old status format or new status format)
      const isApproved = status === 'Approved' || 
        (status?.hod === 'Approved' && (status?.ceo === 'Approved' || status?.ceo === 'N/A'));
      const isPending = status === 'Pending' || status?.hod === 'Pending';
      
      // Count by type
      if (leaveType.includes('casual') || leaveType.includes('cl')) {
        emp.leaves.casual += days;
      } else if (leaveType.includes('medical')) {
        emp.leaves.medical += days;
      } else if (leaveType.includes('lwp') || leaveType.includes('without pay')) {
        emp.leaves.lwp += days;
      } else if (leaveType.includes('maternity')) {
        emp.leaves.maternity += days;
      } else if (leaveType.includes('paternity')) {
        emp.leaves.paternity += days;
      } else if (leaveType.includes('restricted')) {
        emp.leaves.restricted += days;
      } else if (leaveType.includes('emergency')) {
        emp.leaves.emergency += days;
      } else if (leaveType.includes('compensatory')) {
        emp.leaves.compensatory += days;
      }
      
      emp.leaves.total += days;
      
      if (isApproved) {
        emp.leaves.approved += days;
      } else if (isPending) {
        emp.leaves.pending += days;
      }
    });

    // ✅ Process OD records
    ods.forEach(od => {
      if (!employeeMap.has(od.employeeId)) {
        employeeMap.set(od.employeeId, {
          employeeId: od.employeeId,
          name: od.name,
          designation: od.designation || 'N/A',
          department: od.departmentName || 'N/A',
          attendance: { present: 0, absent: 0, halfDay: 0, lateArrival: 0, totalDays: 0 },
          leaves: {
            casual: 0, medical: 0, lwp: 0, maternity: 0, paternity: 0,
            restricted: 0, emergency: 0, compensatory: 0, total: 0, pending: 0, approved: 0
          },
          od: { approved: 0, pending: 0, hours: 0, total: 0 },
          compensatory: { claimed: 0, hours: 0, pending: 0, approved: 0 },
          ot: { hours: 0, claims: 0, pending: 0, approved: 0 },
          balances: { paidLeaves: 0, medicalLeaves: 0, restrictedHolidays: 0, compensatoryLeaves: 0 },
          apologyCount: 0,
          rawLeaves: [],
          rawOT: [],
          rawCompensatory: [],
          rawOD: []
        });
      }

      const emp = employeeMap.get(od.employeeId);
      emp.rawOD.push(od);
      emp.od.total++;
      
      // Check OD approval status
      const status = od.status;
      let isApproved = false;
      
      if (status instanceof Map) {
        isApproved = Array.from(status.values()).every(s => 
          s?.status === 'Approved' || s?.status === 'Allowed' || s?.status === 'Acknowledged'
        );
      } else if (typeof status === 'object' && status !== null) {
        const statusValues = Object.values(status);
        isApproved = statusValues.every(s => {
          if (typeof s === 'object') {
            return s?.status === 'Approved' || s?.status === 'Allowed' || s?.status === 'Acknowledged';
          }
          return s === 'Approved' || s === 'Allowed' || s === 'Acknowledged';
        });
      }
      
      if (isApproved) {
        emp.od.approved++;
        if (od.estimatedTime) emp.od.hours += parseInt(od.estimatedTime) || 0;
        if (od.hours) emp.od.hours += od.hours;
      } else {
        emp.od.pending++;
      }
    });

    // ✅ Process compensatory claims
    compensatory.forEach(comp => {
      if (!employeeMap.has(comp.employeeId)) {
        employeeMap.set(comp.employeeId, {
          employeeId: comp.employeeId,
          name: comp.name,
          designation: comp.designation || 'N/A',
          department: comp.departmentName || 'N/A',
          attendance: { present: 0, absent: 0, halfDay: 0, lateArrival: 0, totalDays: 0 },
          leaves: {
            casual: 0, medical: 0, lwp: 0, maternity: 0, paternity: 0,
            restricted: 0, emergency: 0, compensatory: 0, total: 0, pending: 0, approved: 0
          },
          od: { approved: 0, pending: 0, hours: 0, total: 0 },
          compensatory: { claimed: 0, hours: 0, pending: 0, approved: 0 },
          ot: { hours: 0, claims: 0, pending: 0, approved: 0 },
          balances: { paidLeaves: 0, medicalLeaves: 0, restrictedHolidays: 0, compensatoryLeaves: 0 },
          apologyCount: 0,
          rawLeaves: [],
          rawOT: [],
          rawCompensatory: [],
          rawOD: []
        });
      }

      const emp = employeeMap.get(comp.employeeId);
      emp.rawCompensatory.push(comp);
      
      const isApproved = comp.status?.admin === 'Acknowledged';
      const isPending = comp.status?.hod === 'Pending' || comp.status?.ceo === 'Pending';
      
      if (isApproved) {
        emp.compensatory.approved++;
        emp.compensatory.hours += comp.hours || 0;
      } else if (isPending) {
        emp.compensatory.pending++;
      }
      
      emp.compensatory.claimed++;
    });

    // ✅ Process OT claims
    ots.forEach(ot => {
      if (!employeeMap.has(ot.employeeId)) {
        employeeMap.set(ot.employeeId, {
          employeeId: ot.employeeId,
          name: ot.name,
          designation: ot.designation || 'N/A',
          department: ot.departmentName || 'N/A',
          attendance: { present: 0, absent: 0, halfDay: 0, lateArrival: 0, totalDays: 0 },
          leaves: {
            casual: 0, medical: 0, lwp: 0, maternity: 0, paternity: 0,
            restricted: 0, emergency: 0, compensatory: 0, total: 0, pending: 0, approved: 0
          },
          od: { approved: 0, pending: 0, hours: 0, total: 0 },
          compensatory: { claimed: 0, hours: 0, pending: 0, approved: 0 },
          ot: { hours: 0, claims: 0, pending: 0, approved: 0 },
          balances: { paidLeaves: 0, medicalLeaves: 0, restrictedHolidays: 0, compensatoryLeaves: 0 },
          apologyCount: 0,
          rawLeaves: [],
          rawOT: [],
          rawCompensatory: [],
          rawOD: []
        });
      }

      const emp = employeeMap.get(ot.employeeId);
      emp.rawOT.push(ot);
      emp.ot.claims++;
      
      // ✅ Count OT hours - check your OT approval status structure
      const isApproved = ot.status?.admin === 'Acknowledged' || 
        (ot.status?.hod === 'Approved' && ot.status?.ceo === 'Approved');
      const isPending = ot.status?.hod === 'Pending';
      
      if (isApproved) {
        emp.ot.approved++;
        emp.ot.hours += ot.hours || 0;
      } else if (isPending) {
        emp.ot.pending++;
      }
    });

    // ✅ Process apology counts
    apologies.forEach(apology => {
      const emp = employeeMap.get(apology.employeeId);
      if (emp) {
        emp.apologyCount += apology.count || 0;
      }
    });

    return Array.from(employeeMap.values());
  };

  const handleDownloadExcel = () => {
    const headers = [
      'Employee ID', 'Name', 'Designation', 'Department',
      'Present Days', 'Absent Days', 'Half Days', 'Late Arrivals',
      'Casual Leaves', 'Medical Leaves', 'LWP', 'Total Leaves', 'Pending Leaves', 'Approved Leaves',
      'OD Approved', 'OD Pending', 'OD Hours',
      'Comp Claims', 'Comp Hours Approved',
      'OT Claims', 'OT Hours Approved',
      'Apology Count',
      'Balance: Paid Leaves', 'Balance: Medical Leaves'
    ];

    const rows = compilationData.map(emp => [
      emp.employeeId,
      emp.name,
      emp.designation,
      emp.department,
      emp.attendance.present,
      emp.attendance.absent,
      emp.attendance.halfDay,
      emp.attendance.lateArrival,
      emp.leaves.casual,
      emp.leaves.medical,
      emp.leaves.lwp,
      emp.leaves.total,
      emp.leaves.pending,
      emp.leaves.approved,
      emp.od.approved,
      emp.od.pending,
      emp.od.hours,
      emp.compensatory.claimed,
      emp.compensatory.hours,
      emp.ot.claims,
      emp.ot.hours,
      emp.apologyCount,
      emp.balances.paidLeaves,
      emp.balances.medicalLeaves
    ]);

    const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Salary_Compilation_${filters.dateFrom}_to_${filters.dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Not Authenticated</AlertTitle>
          <AlertDescription>Please log in to access this page.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Salary Compilation Dashboard</h1>
            <p className="text-gray-600 mt-1">Consolidated view of attendance, leaves, OD, compensatory & OT</p>
          </div>
          <Button 
            onClick={handleDownloadExcel}
            disabled={compilationData.length === 0}
            className="bg-green-600 hover:bg-green-700 text-white"
          >
            <Download className="w-4 h-4 mr-2" />
            Download Excel
          </Button>
        </div>

        {/* Error Alert */}
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Filters */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Filter className="w-5 h-5" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <Label>Period</Label>
                <Select
                  value={filters.filterType}
                  onValueChange={(value) => setFilters(prev => ({ ...prev, filterType: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">Daily</SelectItem>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                    <SelectItem value="custom">Custom Range</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>From Date</Label>
                <Input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters(prev => ({ ...prev, dateFrom: e.target.value, filterType: 'custom' }))}
                />
              </div>

              <div>
                <Label>To Date</Label>
                <Input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters(prev => ({ ...prev, dateTo: e.target.value, filterType: 'custom' }))}
                />
              </div>

              <div>
                <Label>Employee ID</Label>
                <Input
                  placeholder="Enter ID"
                  value={filters.employeeId}
                  onChange={(e) => setFilters(prev => ({ ...prev, employeeId: e.target.value }))}
                />
              </div>

              <div>
                <Label>Department</Label>
                <Select
                  value={filters.departmentId}
                  onValueChange={(value) => setFilters(prev => ({ ...prev, departmentId: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Departments</SelectItem>
                    {departments.map(dept => (
                      <SelectItem key={dept._id} value={dept._id}>{dept.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex gap-3 mt-4">
              <Button onClick={fetchCompilationData} disabled={loading}>
                <Search className="w-4 h-4 mr-2" />
                {loading ? 'Loading...' : 'Fetch Data'}
              </Button>
              <Button 
                variant="outline" 
                onClick={() => {
                  setFilters({
                    employeeId: '',
                    departmentId: 'all',
                    dateFrom: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
                    dateTo: new Date().toISOString().split('T')[0],
                    filterType: 'monthly'
                  });
                  setCompilationData([]);
                  setError(null);
                }}
              >
                <X className="w-4 h-4 mr-2" />
                Clear
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Summary Cards */}
        {compilationData.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <Card className="bg-blue-50 border-blue-200">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-blue-600 font-medium">Total Employees</p>
                    <p className="text-3xl font-bold text-blue-900">{compilationData.length}</p>
                  </div>
                  <User className="w-8 h-8 text-blue-600" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-green-50 border-green-200">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-green-600 font-medium">Total OT Hours</p>
                    <p className="text-3xl font-bold text-green-900">
                      {compilationData.reduce((sum, emp) => sum + emp.ot.hours, 0)}
                    </p>
                  </div>
                  <Clock className="w-8 h-8 text-green-600" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-orange-50 border-orange-200">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-orange-600 font-medium">Total Leaves</p>
                    <p className="text-3xl font-bold text-orange-900">
                      {compilationData.reduce((sum, emp) => sum + emp.leaves.total, 0).toFixed(1)}
                    </p>
                  </div>
                  <FileText className="w-8 h-8 text-orange-600" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-purple-50 border-purple-200">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-purple-600 font-medium">Pending Leaves</p>
                    <p className="text-3xl font-bold text-purple-900">
                      {compilationData.reduce((sum, emp) => sum + emp.leaves.pending, 0).toFixed(1)}
                    </p>
                  </div>
                  <AlertCircle className="w-8 h-8 text-purple-600" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-indigo-50 border-indigo-200">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-indigo-600 font-medium">Avg Attendance</p>
                    <p className="text-3xl font-bold text-indigo-900">
                      {compilationData.length > 0 
                        ? Math.round(compilationData.reduce((sum, emp) => sum + emp.attendance.present, 0) / compilationData.length)
                        : 0}
                    </p>
                  </div>
                  <TrendingUp className="w-8 h-8 text-indigo-600" />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Data Table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-100">
                    <TableHead className="font-bold">Employee</TableHead>
                    <TableHead className="font-bold">Attendance</TableHead>
                    <TableHead className="font-bold">Leaves</TableHead>
                    <TableHead className="font-bold">OD</TableHead>
                    <TableHead className="font-bold">Compensatory</TableHead>
                    <TableHead className="font-bold">OT</TableHead>
                    <TableHead className="font-bold">Apology</TableHead>
                    <TableHead className="font-bold">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8">
                        <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full mx-auto" />
                        <p className="mt-2 text-gray-600">Loading data...</p>
                      </TableCell>
                    </TableRow>
                  ) : compilationData.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-gray-500">
                        No data found. Please adjust filters and click "Fetch Data".
                      </TableCell>
                    </TableRow>
                  ) : (
                    compilationData.map((emp) => (
                      <TableRow key={emp.employeeId} className="hover:bg-gray-50">
                        <TableCell>
                          <div>
                            <div className="font-medium">{emp.name}</div>
                            <div className="text-sm text-gray-500">{emp.employeeId}</div>
                            <div className="text-xs text-blue-600">{emp.department}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-sm">
                            <div className="text-green-600">✓ Present: {emp.attendance.present}</div>
                            <div className="text-red-600">✗ Absent: {emp.attendance.absent}</div>
                            <div className="text-orange-600">◐ Half: {emp.attendance.halfDay}</div>
                            <div className="text-yellow-600">⏰ Late: {emp.attendance.lateArrival}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-sm">
                            <div>CL: {emp.leaves.casual.toFixed(1)}</div>
                            <div>Medical: {emp.leaves.medical.toFixed(1)}</div>
                            <div>LWP: {emp.leaves.lwp.toFixed(1)}</div>
                            <div className="font-medium border-t pt-1">
                              Total: {emp.leaves.total.toFixed(1)}
                              {emp.leaves.pending > 0 && (
                                <Badge variant="outline" className="ml-1 text-xs bg-yellow-50">
                                  {emp.leaves.pending.toFixed(1)} pending
                                </Badge>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-sm">
                            <div className="text-green-600">Approved: {emp.od.approved}</div>
                            <div className="text-yellow-600">Pending: {emp.od.pending}</div>
                            <div className="font-medium">Hours: {emp.od.hours}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-sm">
                            <div>Claims: {emp.compensatory.claimed}</div>
                            <div className="text-green-600">Approved Hrs: {emp.compensatory.hours}</div>
                            {emp.compensatory.pending > 0 && (
                              <div className="text-yellow-600">Pending: {emp.compensatory.pending}</div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-sm">
                            <div>Claims: {emp.ot.claims}</div>
                            <div className="font-medium text-green-600">Approved Hrs: {emp.ot.hours}</div>
                            {emp.ot.pending > 0 && (
                              <div className="text-yellow-600">Pending: {emp.ot.pending}</div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-center">
                            <Badge variant={emp.apologyCount > 2 ? "destructive" : "outline"}>
                              {emp.apologyCount}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Button 
                            size="sm" 
                            variant="outline"
                            onClick={() => {
                              setSelectedEmployee(emp);
                              setDetailsOpen(true);
                            }}
                          >
                            <Eye className="w-4 h-4 mr-1" />
                            Details
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Details Dialog */}
        <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Employee Details - {selectedEmployee?.name}</DialogTitle>
            </DialogHeader>
            {selectedEmployee && (
              <div className="space-y-6">
                {/* Basic Info */}
                <div className="grid grid-cols-3 gap-4 p-4 bg-gray-50 rounded">
                  <div>
                    <p className="text-sm text-gray-600">Employee ID</p>
                    <p className="font-medium">{selectedEmployee.employeeId}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Department</p>
                    <p className="font-medium">{selectedEmployee.department}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600">Designation</p>
                    <p className="font-medium">{selectedEmployee.designation}</p>
                  </div>
                </div>

                {/* Leave Balance */}
                <div>
                  <h3 className="font-semibold mb-2">Leave Balances</h3>
                  <div className="grid grid-cols-4 gap-3">
                    <div className="p-3 bg-blue-50 rounded text-center">
                      <p className="text-xs text-gray-600">Paid Leaves</p>
                      <p className="text-xl font-bold text-blue-600">{selectedEmployee.balances.paidLeaves}</p>
                    </div>
                    <div className="p-3 bg-green-50 rounded text-center">
                      <p className="text-xs text-gray-600">Medical</p>
                      <p className="text-xl font-bold text-green-600">{selectedEmployee.balances.medicalLeaves}</p>
                    </div>
                    <div className="p-3 bg-purple-50 rounded text-center">
                      <p className="text-xs text-gray-600">Restricted</p>
                      <p className="text-xl font-bold text-purple-600">{selectedEmployee.balances.restrictedHolidays}</p>
                    </div>
                    <div className="p-3 bg-orange-50 rounded text-center">
                      <p className="text-xs text-gray-600">Compensatory</p>
                      <p className="text-xl font-bold text-orange-600">{selectedEmployee.balances.compensatoryLeaves}</p>
                    </div>
                  </div>
                </div>

                {/* Attendance Summary */}
                <div>
                  <h3 className="font-semibold mb-2">Attendance Summary</h3>
                  <div className="grid grid-cols-4 gap-3">
                    <div className="p-3 bg-green-50 rounded text-center">
                      <p className="text-xs text-gray-600">Present Days</p>
                      <p className="text-2xl font-bold text-green-600">{selectedEmployee.attendance.present}</p>
                    </div>
                    <div className="p-3 bg-red-50 rounded text-center">
                      <p className="text-xs text-gray-600">Absent Days</p>
                      <p className="text-2xl font-bold text-red-600">{selectedEmployee.attendance.absent}</p>
                    </div>
                    <div className="p-3 bg-orange-50 rounded text-center">
                      <p className="text-xs text-gray-600">Half Days</p>
                      <p className="text-2xl font-bold text-orange-600">{selectedEmployee.attendance.halfDay}</p>
                    </div>
                    <div className="p-3 bg-yellow-50 rounded text-center">
                      <p className="text-xs text-gray-600">Late Arrivals</p>
                      <p className="text-2xl font-bold text-yellow-600">{selectedEmployee.attendance.lateArrival}</p>
                    </div>
                  </div>
                </div>

                {/* Leave Details */}
                <div>
                  <h3 className="font-semibold mb-2">Leave Summary (Period)</h3>
                  <div className="p-4 bg-blue-50 rounded space-y-2">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex justify-between">
                        <span>Casual Leaves:</span>
                        <span className="font-medium">{selectedEmployee.leaves.casual.toFixed(1)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Medical Leaves:</span>
                        <span className="font-medium">{selectedEmployee.leaves.medical.toFixed(1)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>LWP:</span>
                        <span className="font-medium">{selectedEmployee.leaves.lwp.toFixed(1)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Compensatory:</span>
                        <span className="font-medium">{selectedEmployee.leaves.compensatory.toFixed(1)}</span>
                      </div>
                    </div>
                    <div className="flex justify-between pt-2 border-t">
                      <span className="font-semibold">Total Leaves:</span>
                      <span className="font-bold">{selectedEmployee.leaves.total.toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-green-600">Approved: {selectedEmployee.leaves.approved.toFixed(1)}</span>
                      <span className="text-yellow-600">Pending: {selectedEmployee.leaves.pending.toFixed(1)}</span>
                    </div>
                  </div>
                </div>

                {/* Raw Leaves List */}
                {selectedEmployee.rawLeaves.length > 0 && (
                  <div>
                    <h3 className="font-semibold mb-2">Leave Records ({selectedEmployee.rawLeaves.length})</h3>
                    <div className="max-h-40 overflow-y-auto border rounded">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-100 sticky top-0">
                          <tr>
                            <th className="p-2 text-left">Type</th>
                            <th className="p-2 text-left">Date(s)</th>
                            <th className="p-2 text-left">Days</th>
                            <th className="p-2 text-left">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedEmployee.rawLeaves.map((leave, idx) => (
                            <tr key={idx} className="border-t">
                              <td className="p-2">{leave.leaveType}</td>
                              <td className="p-2">
                                {leave.fullDay?.from ? (
                                  <>
                                    {new Date(leave.fullDay.from).toLocaleDateString()}
                                    {leave.fullDay.to && leave.fullDay.from !== leave.fullDay.to && 
                                      ` - ${new Date(leave.fullDay.to).toLocaleDateString()}`}
                                  </>
                                ) : leave.halfDay?.date ? (
                                  new Date(leave.halfDay.date).toLocaleDateString()
                                ) : 'N/A'}
                              </td>
                              <td className="p-2">{leave.calculatedDays?.toFixed(1) || '1'}</td>
                              <td className="p-2">
                                <Badge variant={
                                  leave.status === 'Approved' || leave.status?.hod === 'Approved' 
                                    ? 'default' 
                                    : 'outline'
                                }>
                                  {typeof leave.status === 'object' ? leave.status?.hod : leave.status}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* OT/OD/Compensatory Summary */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 bg-purple-50 rounded">
                    <p className="text-sm text-gray-600">OD Hours (Approved)</p>
                    <p className="text-xl font-bold text-purple-600">{selectedEmployee.od.hours}</p>
                    <p className="text-xs text-gray-500">
                      {selectedEmployee.od.approved} approved, {selectedEmployee.od.pending} pending
                    </p>
                  </div>
                  <div className="p-3 bg-indigo-50 rounded">
                    <p className="text-sm text-gray-600">Compensatory Hours</p>
                    <p className="text-xl font-bold text-indigo-600">{selectedEmployee.compensatory.hours}</p>
                    <p className="text-xs text-gray-500">{selectedEmployee.compensatory.claimed} claims</p>
                  </div>
                  <div className="p-3 bg-green-50 rounded">
                    <p className="text-sm text-gray-600">OT Hours (Approved)</p>
                    <p className="text-xl font-bold text-green-600">{selectedEmployee.ot.hours}</p>
                    <p className="text-xs text-gray-500">
                      {selectedEmployee.ot.claims} claims, {selectedEmployee.ot.pending} pending
                    </p>
                  </div>
                </div>

                {/* Apology Count */}
                <div className="p-4 bg-red-50 rounded flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-600">Apology Letters (This Month)</p>
                    <p className="text-2xl font-bold text-red-600">{selectedEmployee.apologyCount}</p>
                  </div>
                  {selectedEmployee.apologyCount > 2 && (
                    <Badge variant="destructive">Exceeds Limit</Badge>
                  )}
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default SalaryCompilation;