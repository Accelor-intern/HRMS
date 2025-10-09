import React, { useEffect, useState, useContext, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import ContentLayout from './ContentLayout';
import Pagination from './Pagination';
import { Card, CardContent } from '../components/ui/card';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '../components/ui/table';
import { Button } from '../components/ui/button';
import { Label } from '../components/ui/label';
import { Input } from '../components/ui/input';
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from '../components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../components/ui/dialog';

// Helper to normalize department field from any format to { _id, name }
const normalizeDepartment = (deptField, departmentsList = []) => {
  // Case 1: Already normalized object
  if (deptField && typeof deptField === 'object' && deptField._id && deptField.name) {
    return deptField;
  }

  // Case 2: String (ObjectId)
  if (typeof deptField === 'string') {
    const match = departmentsList.find(d => d._id === deptField);
    return match || { _id: deptField, name: `Dept-${deptField.slice(0,6)}...` };
  }

  // Case 3: Array of strings
  if (Array.isArray(deptField) && deptField.length > 0) {
    return deptField.map(id => {
      const match = departmentsList.find(d => d._id === id);
      return match || { _id: id, name: `Dept-${id.slice(0,6)}...` };
    });
  }

  // Case 4: Array of objects (populated)
  if (Array.isArray(deptField) && deptField.length > 0 && typeof deptField[0] === 'object') {
    return deptField; // Assume already populated
  }

  // Default fallback
  return null;
};

const SHIFT_CONFIG = {
  'General (09:00-17:30)': {
    firstHalfStart: '09:00',
    firstHalfLateWindow: '09:10',
    secondHalfStart: '13:30',
    secondHalfLateWindow: '13:40',
    shiftEnd: '17:30',
  },
  'Shift A (06:00-14:30)': {
    firstHalfStart: '06:00',
    firstHalfLateWindow: '06:10',
    secondHalfStart: '10:30',
    secondHalfLateWindow: '10:40',
    shiftEnd: '14:30',
  },
  'Shift B (14:00-22:30)': {
    firstHalfStart: '14:00',
    firstHalfLateWindow: '14:10',
    secondHalfStart: '18:00',
    secondHalfLateWindow: '18:10',
    shiftEnd: '22:30',
  },
  'Shift C (22:00-06:30)': {
    firstHalfStart: '22:00',
    firstHalfLateWindow: '22:10',
    secondHalfStart: '02:00',
    secondHalfLateWindow: '02:10',
    shiftEnd: '06:30',
  },
};

const READ_ONLY_MANAGERS = ['23004'];

function Attendance() {
  const { user } = useContext(AuthContext);
 const initialFilters = useMemo(
  () => ({
    employeeId: '',  // 🔥 CHANGED: Don't pre-fill for managers
    name: '',        // 🔥 CHANGED: Don't pre-fill for managers
    departmentId:
      user?.loginType === 'HOD' && user?.department ? user.department._id : 'all',
    fromDate: new Date().toISOString().split('T')[0],
    toDate: new Date().toISOString().split('T')[0],
    status: 'all',
  }),
  [user]
);
  const [attendance, setAttendance] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [filters, setFilters] = useState(initialFilters);
  const [availableStatuses, setAvailableStatuses] = useState(['all']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [absenceAlerts, setAbsenceAlerts] = useState({});
  const [apologizeOpen, setApologizeOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [employeeRoles, setEmployeeRoles] = useState({});
  const [reason, setReason] = useState('');
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [rejectionOpen, setRejectionOpen] = useState(false);
  const [approvalReason, setApprovalReason] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [apologyCounts, setApologyCounts] = useState({});
const [isManager, setIsManager] = useState(false); // 🔥 NEW: Track if user is a manager

  const fetchDepartments = useCallback(async () => {
    try {
      const res = await api.get('/departments');
      setDepartments(res.data);
    } catch (err) {
      console.error('Error fetching departments:', err);
      setError('Failed to load departments');
    }
  }, []);

  const formatDateDisplay = (dateStr) => {
    const dateUTC = new Date(dateStr);
    const dateIST = new Date(dateUTC.getTime() + 5.5 * 60 * 60 * 1000);
    return dateIST.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const fetchAttendance = useCallback(async (filterParams) => {
  setLoading(true);
  setError(null);
  
  try {
    const normalizedFilters = { ...filterParams };
    
    // Auto-fill toDate if missing
    if (normalizedFilters.fromDate && !normalizedFilters.toDate) {
      normalizedFilters.toDate = normalizedFilters.fromDate;
    }
    
    // Validate date range
    if (
      normalizedFilters.fromDate &&
      normalizedFilters.toDate &&
      new Date(normalizedFilters.toDate) < new Date(normalizedFilters.fromDate)
    ) {
      setError('To Date cannot be earlier than From Date.');
      setLoading(false);
      return;
    }
    
    // 🔥 FIX: Remove 'all' and empty values from filters
    if (normalizedFilters.departmentId === 'all') {
      delete normalizedFilters.departmentId;
    }
    if (normalizedFilters.status === 'all') {
      delete normalizedFilters.status;
    }
    if (!normalizedFilters.employeeId || normalizedFilters.employeeId.trim() === '') {
      delete normalizedFilters.employeeId;
    }
    if (!normalizedFilters.name || normalizedFilters.name.trim() === '') {
      delete normalizedFilters.name;
    }

    console.log('📡 Fetching attendance with filters:', normalizedFilters);

    // Fetch attendance data
    const res = await api.get('/attendance', { params: normalizedFilters });
    const attendanceData = res.data.attendance || [];
    
    console.log(`✅ Received ${attendanceData.length} attendance records`);
    
    setAttendance(attendanceData);
    setTotal(res.data.total || 0);

    // Update available statuses for Employee view
    if (user?.loginType === 'Employee') {
      const uniqueStatuses = [
        'all',
        ...new Set(attendanceData.map((record) => record.status.split(' & ')[0])),
      ];
      setAvailableStatuses(uniqueStatuses);
    }

    // Fetch absence alerts for Admin
    if (user?.loginType === 'Admin') {
      try {
        const alertsRes = await api.get('/attendance/absence-alerts');
        const alerts = alertsRes.data.reduce((acc, alert) => {
          acc[alert.employeeId] = alert;
          return acc;
        }, {});
        setAbsenceAlerts(alerts);
      } catch (err) {
        console.warn('Could not fetch absence alerts:', err.message);
      }
    }

    // Fetch apology counts
    try {
      const currentMonth = new Date().toISOString().slice(0, 7); // "2025-01"
      const countsRes = await api.get('/attendance/apology-counts', {
        params: { month: currentMonth },
      });
      setApologyCounts(countsRes.data || {});
    } catch (err) {
      console.warn('Could not fetch apology counts:', err.message);
      setApologyCounts({});
    }

    // Set error message if no records found
    if (attendanceData.length === 0) {
      setError('No attendance records found for the selected filters.');
    } else {
      setError(null); // 🔥 FIX: Clear error when records are found
    }
    
  } catch (err) {
    console.error('Error fetching attendance:', err);
    setError(err.response?.data?.message || 'Failed to fetch attendance data');
  } finally {
    setLoading(false);
  }
}, [user?.loginType]); // 🔥 FIX: Only depend on loginType, not entire user object

  const fetchEmployees = useCallback(async () => {
    try {
      const res = await api.get(`/employees/by-department/${user?.department?._id}`);
      setEmployees(res.data);
    } catch (err) {
      console.error('Error fetching employees:', err);
      setError('Failed to load employees');
    }
  }, [user?.department?._id]);

  useEffect(() => {
    if (user?.loginType === 'HOD' && user?.department?._id) {
      fetchEmployees();
    }
  }, [user, fetchEmployees]);
useEffect(() => {
  const initializeData = async () => {
    if (!user) return;

    setLoading(true);
    setError(null);

    try {
      console.log('🚀 Initializing Attendance page');

      // Fetch departments
      let fullDeptList = [];
      try {
        const deptRes = await api.get('/departments');
        fullDeptList = deptRes.data.filter(dept => dept._id && dept.name?.trim() !== '');
        setDepartments(fullDeptList);
      } catch (err) {
        console.error('Failed to fetch departments:', err.message);
      }

      // 🔥 FIXED: Check if user is a manager
      if (user?.loginType === 'Employee') {
        try {
          const managedRes = await api.get(`/employees/managed-by/${user.employeeId}`);
          const managedEmployees = managedRes.data;

          if (managedEmployees.length > 0) {
            console.log(`👔 User is a MANAGER managing ${managedEmployees.length} employees`);
            setIsManager(true);
            setEmployees([
              { employeeId: user.employeeId, name: user.name },
              ...managedEmployees
            ]);
            
            // 🔥 FIXED: Show ALL managed employees by default
            await fetchAttendance({
              fromDate: new Date().toISOString().split('T')[0],
              toDate: new Date().toISOString().split('T')[0],
              status: 'all',
            });
          } else {
            // Regular employee - only show their own
            setIsManager(false);
            await fetchAttendance({
              employeeId: user.employeeId,
              name: user.name,
              fromDate: new Date().toISOString().split('T')[0],
              toDate: new Date().toISOString().split('T')[0],
              status: 'all',
            });
          }
        } catch (err) {
          console.warn('Could not fetch managed employees:', err.message);
          await fetchAttendance({
            employeeId: user.employeeId,
            name: user.name,
            fromDate: new Date().toISOString().split('T')[0],
            toDate: new Date().toISOString().split('T')[0],
            status: 'all',
          });
        }
      }
      
      // HOD logic (unchanged)
      else if (user?.loginType === 'HOD' && user?.department) {
        let hodDepts = normalizeDepartment(user.department, fullDeptList);
        
        if (!Array.isArray(hodDepts)) {
          hodDepts = hodDepts ? [hodDepts] : [];
        }

        const validDepts = hodDepts.filter(d => d && d.name && d.name !== 'Unknown');
        setDepartments(validDepts.length > 0 ? validDepts : [{ _id: '', name: 'Unknown' }]);

        const deptIds = validDepts.map(d => d._id).filter(Boolean);
        if (deptIds.length > 0) {
          try {
            const empRes = await api.get(`/employees/by-department/${deptIds[0]}`);
            setEmployees(empRes.data);
          } catch (err) {
            console.warn('Could not fetch employees by department:', err.message);
          }
        }

        await fetchAttendance({
          departmentId: deptIds[0] || 'all',
          fromDate: new Date().toISOString().split('T')[0],
          toDate: new Date().toISOString().split('T')[0],
          status: 'all',
        });
      }
      
      // Admin/CEO
      else if (user) {
        await fetchAttendance({
          fromDate: new Date().toISOString().split('T')[0],
          toDate: new Date().toISOString().split('T')[0],
          status: 'all',
        });
      }
    } catch (err) {
      console.error('Error initializing Attendance page:', err);
      setError('Failed to load attendance data');
    } finally {
      setLoading(false);
    }
  };

  initializeData();
}, [user?.employeeId, user?.loginType]); // 🔥 FIXED: Only depend on employeeId and loginType

  useEffect(() => {
    const fetchEmployeeRoles = async () => {
      const roles = {};
      for (const record of attendance) {
        if (
          !employeeRoles[record.employeeId] &&
          user?.loginType === 'CEO' &&
          record.laApproval === 'Pending'
        ) {
          try {
            const res = await api.get(`/employees/${record.employeeId}`);
            roles[record.employeeId] = res.data.loginType;
          } catch (err) {
            console.error(`Error fetching role for ${record.employeeId}:`, err);
            roles[record.employeeId] = null;
          }
        }
      }
      if (Object.keys(roles).length > 0) {
        setEmployeeRoles((prev) => ({ ...prev, ...roles }));
      }
    };
    fetchEmployeeRoles();
  }, [attendance, user, employeeRoles]);

  const handleChange = (name, value) => {
    setFilters({ ...filters, [name]: value });
  };

  const handleFilter = () => {
    if (filters.employeeId && !/^[A-Za-z0-9]+$/.test(filters.employeeId)) {
      setError('Invalid Employee ID format.');
      return;
    }
    setCurrentPage(1);
    fetchAttendance(filters);
  };

  const handleDownload = async () => {
    try {
      const normalizedFilters = { ...filters };
      if (normalizedFilters.departmentId === 'all') {
        delete normalizedFilters.departmentId;
      }
      delete normalizedFilters.status;
      const res = await api.get('/attendance/download', {
        params: normalizedFilters,
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `attendance_${filters.fromDate}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      console.error('Error downloading Excel:', err);
      setError('Failed to download attendance report');
    }
  };

  const handleSendNotification = async (employeeId, alertType) => {
    try {
      await api.post('/attendance/send-absence-notification', {
        employeeId,
        alertType,
      });
      setError(null);
      const alertsRes = await api.get('/attendance/absence-alerts');
      const alerts = alertsRes.data.reduce((acc, alert) => {
        acc[alert.employeeId] = alert;
        return acc;
      }, {});
      setAbsenceAlerts(alerts);
    } catch (err) {
      console.error('Error sending notification:', err);
      setError(err.response?.data?.message || 'Failed to send notification');
    }
  };

  const paginatedAttendance = attendance.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const formatTime = (minutes) => {
    if (!minutes) return '00:00';
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
  };

  const calculateTotalTime = (timeIn, timeOut) => {
    if (!timeIn || !timeOut) return '00:00';
    const [inHours, inMins] = timeIn.split(':').map(Number);
    let [outHours, outMins] = timeOut.split(':').map(Number);
    if (outHours < inHours) outHours += 24; // Handle overnight shifts
    const totalMins = (outHours * 60 + outMins) - (inHours * 60 + inMins);
    return formatTime(Math.max(0, totalMins));
  };

 // Updated function to check if LA eligible (10-minute window only)
const isLateArrivalEligibleForShift = (timeIn, logDate, shift) => {
  if (!timeIn || !logDate) return false;

  const config = SHIFT_CONFIG[shift] || SHIFT_CONFIG['General (09:00-17:30)'];
  const [hours, mins] = timeIn.split(':').map(Number);
  let totalMins = hours * 60 + mins;

  // Handle Shift C overnight logic
  if (shift === 'Shift C (22:00-06:30)' && hours < 12) {
    totalMins += 24 * 60;
  }

  const toMinutes = (time) => {
    const [h, m] = time.split(':').map(Number);
    let mins = h * 60 + m;
    if (shift === 'Shift C (22:00-06:30)' && h < 12) {
      mins += 24 * 60;
    }
    return mins;
  };

  const firstHalfStartMins = toMinutes(config.firstHalfStart);
  const firstHalfLateMins = toMinutes(config.firstHalfLateWindow);
  const secondHalfStartMins = toMinutes(config.secondHalfStart);
  const secondHalfLateMins = toMinutes(config.secondHalfLateWindow);

  // Check if within 24 hours
  const now = new Date();
  const currentIST = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const logDateUTC = new Date(logDate);
  const logDateIST = new Date(logDateUTC.getTime() + 5.5 * 60 * 60 * 1000);
  const timeDiff = currentIST.getTime() - logDateIST.getTime();
  const within24Hours = timeDiff >= 0 && timeDiff <= 24 * 60 * 60 * 1000;

  // Check if in First Half late window (exactly 10 minutes: 09:00 to 09:10)
  const isFirstHalfLate = totalMins >= firstHalfStartMins && totalMins <= firstHalfLateMins;
  
  // Check if in Second Half late window (exactly 10 minutes: 13:30 to 13:40)
  const isSecondHalfLate = totalMins >= secondHalfStartMins && totalMins <= secondHalfLateMins;

  return within24Hours && (isFirstHalfLate || isSecondHalfLate);
};

  const handleApologizeClick = (record) => {
    const employeeApologyCount = apologyCounts[record.employeeId]?.count || 0;
    if (employeeApologyCount >= 3) {
      setError('You have reached the maximum number of apologies (3) for this month.');
      return;
    }
    setSelectedRecord(record);
    setApologizeOpen(true);
  };

  // Updated handleApologizeSubmit function
const handleApologizeSubmit = async () => {
  if (!reason.trim()) {
    setError('Reason for Late Arrival is required.');
    return;
  }
  
  setLoading(true);
  try {
    const shift = selectedRecord.currentShift || 'General (09:00-17:30)';
    const config = SHIFT_CONFIG[shift];
    const [inHours, inMins] = selectedRecord.timeIn.split(':').map(Number);
    let totalMins = inHours * 60 + inMins;

    // Handle Shift C overnight
    if (shift === 'Shift C (22:00-06:30)' && inHours < 12) {
      totalMins += 24 * 60;
    }

    const toMinutes = (time) => {
      const [h, m] = time.split(':').map(Number);
      let mins = h * 60 + m;
      if (shift === 'Shift C (22:00-06:30)' && h < 12) {
        mins += 24 * 60;
      }
      return mins;
    };

    const secondHalfStartMins = toMinutes(config.secondHalfStart);

    let updatedStatus = selectedRecord.status;
    
    // Determine if First Half or Second Half
    if (totalMins < secondHalfStartMins) {
      // First Half
      updatedStatus = updatedStatus.replace(
        /First Half: Present \(LA\)/, 
        'First Half: Present (LA: Approval Pending)'
      );
    } else {
      // Second Half
      updatedStatus = updatedStatus.replace(
        /Second Half: Present \(LA\)/, 
        'Second Half: Present (LA: Approval Pending)'
      );
    }

    await api.put(`/attendance/${selectedRecord._id}`, {
      status: updatedStatus,
      laApproval: 'Pending',
      laReason: reason,
    });

    setAttendance(
      attendance.map((a) =>
        a._id === selectedRecord._id
          ? { ...a, status: updatedStatus, laApproval: 'Pending', laReason: reason }
          : a
      )
    );

    // Record apology on backend
    try {
      const apologyRes = await api.post('/attendance/apology', {
        employeeId: selectedRecord.employeeId
      });
      setApologyCounts(prev => ({
        ...prev,
        [selectedRecord.employeeId]: { count: apologyRes.data.count }
      }));
    } catch (err) {
      console.error('Failed to record apology:', err.response?.data?.message);
      setError(err.response?.data?.message || 'Failed to submit apology - limit may be reached');
      setLoading(false);
      return;
    }

    setApologizeOpen(false);
    setReason('');
    setError(null);
    alert('Apology submitted successfully');
  } catch (err) {
    console.error('Error submitting apology:', err);
    setError(err.response?.data?.message || 'Failed to submit apology');
  } finally {
    setLoading(false);
  }
};



  const handleApproveClick = (record) => {
    setSelectedRecord(record);
    setApprovalOpen(true);
  };

 // Updated handleApproveSubmit function
const handleApproveSubmit = async () => {
  if (!approvalReason.trim()) {
    setError('Reason for approval is required.');
    return;
  }
  setLoading(true);
  try {
    const shift = selectedRecord.currentShift || 'General (09:00-17:30)';
    const config = SHIFT_CONFIG[shift];
    const [inHours, inMins] = selectedRecord.timeIn.split(':').map(Number);
    let totalMins = inHours * 60 + inMins;

    if (shift === 'Shift C (22:00-06:30)' && inHours < 12) {
      totalMins += 24 * 60;
    }

    const toMinutes = (time) => {
      const [h, m] = time.split(':').map(Number);
      let mins = h * 60 + m;
      if (shift === 'Shift C (22:00-06:30)' && h < 12) {
        mins += 24 * 60;
      }
      return mins;
    };

    const secondHalfStartMins = toMinutes(config.secondHalfStart);

    let updatedStatus = selectedRecord.status;
    if (totalMins < secondHalfStartMins) {
      updatedStatus = updatedStatus.replace(
        /First Half: Present \(LA: Approval Pending\)/,
        'First Half: Present (LA: Allowed)'
      );
    } else {
      updatedStatus = updatedStatus.replace(
        /Second Half: Present \(LA: Approval Pending\)/,
        'Second Half: Present (LA: Allowed)'
      );
    }

    await api.put(`/attendance/${selectedRecord._id}`, {
      status: updatedStatus,
      laApproval: 'Allowed',
      laReason: selectedRecord.laReason,
      approvalReason: approvalReason,
    });

    setAttendance(
      attendance.map((a) =>
        a._id === selectedRecord._id
          ? { ...a, status: updatedStatus, laApproval: 'Allowed', approvalReason }
          : a
      )
    );

    setApprovalOpen(false);
    setApprovalReason('');
    setError(null);
    alert('Request approved successfully');
  } catch (err) {
    console.error('Error approving:', err);
    setError(err.response?.data?.message || 'Failed to approve');
  } finally {
    setLoading(false);
  }
};

  const handleRejectClick = (record) => {
    setSelectedRecord(record);
    setRejectionOpen(true);
  };

 // Updated handleRejectSubmit function
const handleRejectSubmit = async () => {
  if (!rejectionReason.trim()) {
    setError('Reason for rejection is required.');
    return;
  }
  setLoading(true);
  try {
    const shift = selectedRecord.currentShift || 'General (09:00-17:30)';
    const config = SHIFT_CONFIG[shift];
    const [inHours, inMins] = selectedRecord.timeIn.split(':').map(Number);
    let totalMins = inHours * 60 + inMins;

    if (shift === 'Shift C (22:00-06:30)' && inHours < 12) {
      totalMins += 24 * 60;
    }

    const toMinutes = (time) => {
      const [h, m] = time.split(':').map(Number);
      let mins = h * 60 + m;
      if (shift === 'Shift C (22:00-06:30)' && h < 12) {
        mins += 24 * 60;
      }
      return mins;
    };

    const secondHalfStartMins = toMinutes(config.secondHalfStart);

    let updatedStatus = selectedRecord.status;
    if (totalMins < secondHalfStartMins) {
      updatedStatus = updatedStatus.replace(
        /First Half: Present \(LA: Approval Pending\)/,
        'First Half: Present (LA: Denied)'
      );
    } else {
      updatedStatus = updatedStatus.replace(
        /Second Half: Present \(LA: Approval Pending\)/,
        'Second Half: Present (LA: Denied)'
      );
    }

    await api.put(`/attendance/${selectedRecord._id}`, {
      status: updatedStatus,
      laApproval: 'Denied',
      laReason: selectedRecord.laReason,
      rejectionReason: rejectionReason,
    });

    setAttendance(
      attendance.map((a) =>
        a._id === selectedRecord._id
          ? { ...a, status: updatedStatus, laApproval: 'Denied', rejectionReason }
          : a
      )
    );

    setRejectionOpen(false);
    setRejectionReason('');
    setError(null);
    alert('Request rejected successfully');
  } catch (err) {
    console.error('Error rejecting:', err);
    setError(err.response?.data?.message || 'Failed to reject');
  } finally {
    setLoading(false);
  }
};


  const handleDetailsClick = (record) => {
    setSelectedRecord(record);
    setDetailsOpen(true);
  };

  return (
    <ContentLayout title="Attendance List">
      <Card className="w-full mx-auto shadow-lg border">
        <CardContent className="p-6">
          {error && (
            <div className="mb-4 p-4 bg-red-100 text-red-700 rounded">{error}</div>
          )}

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mb-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4"
          >
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="employeeId">Employee ID</Label>
              {user?.loginType === 'HOD' || user?.loginType === 'Employee' ? (
                <Input
                  id="employeeId"
                  name="employeeId"
                  value={filters.employeeId}
                  readOnly
                  className="mt-1 border-gray-300 bg-gray-100 cursor-not-allowed"
                  placeholder="Your Employee ID"
                />
              ) : (
                <Input
                  id="employeeId"
                  name="employeeId"
                  value={filters.employeeId}
                  onChange={(e) => handleChange('employeeId', e.target.value)}
                  className="mt-1 border-gray-300"
                  placeholder="Enter Employee ID"
                  disabled={loading}
                />
              )}
            </div>

            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="name">Name</Label>
              {user?.loginType === 'HOD' || user?.loginType === 'Employee' ? (
                <Input
                  id="name"
                  name="name"
                  value={filters.name}
                  readOnly
                  className="mt-1 border-gray-300 bg-gray-100 cursor-not-allowed"
                  placeholder="Your Name"
                />
              ) : (
                <Input
                  id="name"
                  name="name"
                  value={filters.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  className="mt-1 border-gray-300"
                  placeholder="Enter Name"
                  disabled={loading}
                />
              )}
            </div>

{user?.loginType === 'Employee' && employees.length > 1 && (
  <div className="flex-1 min-w-[200px]">
    <Label htmlFor="employeeName">View Subordinate</Label>
    <Select
      onValueChange={(value) => {
        console.log('📝 Employee selected:', value);
        
        if (value === 'all') {
          // Clear filters and show all managed employees
          setFilters(prev => ({
            ...prev,
            employeeId: '',
            name: ''
          }));
          
          fetchAttendance({
            fromDate: filters.fromDate,
            toDate: filters.toDate,
            status: filters.status,
          });
        } else {
          // Show specific employee
          const selectedEmployee = employees.find((emp) => emp.employeeId === value);
          
          setFilters(prev => ({
            ...prev,
            employeeId: value,
            name: selectedEmployee?.name || ''
          }));
          
          fetchAttendance({
            employeeId: value,
            name: selectedEmployee?.name || '',
            fromDate: filters.fromDate,
            toDate: filters.toDate,
            status: filters.status,
          });
        }
      }}
      value={filters.employeeId || 'all'}
    >
      <SelectTrigger className="border px-3 py-2 rounded-md w-full">
        <SelectValue placeholder="All Employees" />
      </SelectTrigger>
      <SelectContent className="z-50 max-h-60 overflow-y-auto">
        <SelectItem value="all">All (Self + Team)</SelectItem>
        {employees.map((emp) => (
          <SelectItem key={emp.employeeId} value={emp.employeeId}>
            {emp.name} ({emp.employeeId})
            {emp.employeeId === user.employeeId && ' (You)'}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
)}

            {/* <div className="flex-1 min-w-[200px]">
              <Label htmlFor="departmentId">Department</Label>
              {user?.loginType === 'HOD' || user?.loginType === 'Employee' ? (
<Input
  id="departmentId"
  value={
    (() => {
      if (user?.loginType === 'HOD' || user?.loginType === 'Employee') {
        // Use normalized department names from state
        const deptNames = departments
          .filter(d => d && d.name && d.name !== 'Unknown')
          .map(d => d.name)
          .join(', ');
        return deptNames || 'Loading...';
      } else {
        return user?.department?.name || 'Unknown';
      }
    })()
  }
  readOnly
  className="mt-1 border-gray-300 bg-gray-100 cursor-not-allowed"
  placeholder="Your Department"
/>
              ) : (
                <Select
                  onValueChange={(value) => handleChange('departmentId', value)}
                  value={filters.departmentId}
                  disabled={loading}
                >
                  <SelectTrigger
                    id="departmentId"
                    className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <SelectValue placeholder="All Departments" />
                  </SelectTrigger>
                  <SelectContent className="z-50">
                    <SelectItem value="all">All Departments</SelectItem>
                    {departments.map((dep) => (
                      <SelectItem key={dep._id} value={dep._id}>
                        {dep.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div> */}

            <div className="flex-1 min-w-[200px]">
              {user?.loginType === 'HOD' && (
                <div className="flex-1 min-w-[200px] relative">
                  <Label htmlFor="employeeName" className="text-sm font-medium">
                    Employee Name or ID
                  </Label>
                  <Select
                    onValueChange={(value) => {
                      const selectedEmployee = employees.find((emp) => emp.employeeId === value);
                      handleChange('name', selectedEmployee?.name || '');
                      handleChange('employeeId', value);
                      fetchAttendance({
                        ...filters,
                        name: selectedEmployee?.name || '',
                        employeeId: value,
                      });
                    }}
                    value={filters.employeeId || ''}
                  >
                    <SelectTrigger className="border px-3 py-2 rounded-md w-full">
                      <SelectValue placeholder="Select Employee Name" />
                    </SelectTrigger>
                    <SelectContent className="z-50 max-h-60 overflow-y-auto">
                      <SelectItem value="all">All Employees</SelectItem>
                      {employees.map((emp) => (
                        <SelectItem key={emp._id} value={emp.employeeId}>
                          {emp.name} ({emp.employeeId})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="status">Status</Label>
              <Select
                onValueChange={(value) => handleChange('status', value)}
                value={filters.status}
                disabled={loading}
              >
                <SelectTrigger
                  id="status"
                  className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                >
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
            <SelectContent className="z-50">
  <SelectItem value="all">All Status</SelectItem>
  <SelectItem value="Present">Present</SelectItem>
  <SelectItem value="Absent">Absent</SelectItem>
  
  {/* First Half Statuses */}
  <SelectItem value="First Half: Present (LA)">First Half: Present (LA)</SelectItem>
  <SelectItem value="First Half: Present (LA: Approval Pending)">
    First Half: LA (Approval Pending)
  </SelectItem>
  <SelectItem value="First Half: Present (LA: Allowed)">First Half: LA (Allowed)</SelectItem>
  <SelectItem value="First Half: Present (LA: Denied)">First Half: LA (Denied)</SelectItem>
  
  {/* Second Half Statuses */}
  <SelectItem value="Second Half: Present (LA)">Second Half: Present (LA)</SelectItem>
  <SelectItem value="Second Half: Present (LA: Approval Pending)">
    Second Half: LA (Approval Pending)
  </SelectItem>
  <SelectItem value="Second Half: Present (LA: Allowed)">Second Half: LA (Allowed)</SelectItem>
  <SelectItem value="Second Half: Present (LA: Denied)">Second Half: LA (Denied)</SelectItem>
  
  {/* Legacy FN/AN Statuses (for backward compatibility) */}
  <SelectItem value="FN: Late Arrival">FN: Late Arrival</SelectItem>
  <SelectItem value="AN: Late Arrival">AN: Late Arrival</SelectItem>
  <SelectItem value="FN: Late Arrival (Approval Pending)">
    FN: Late Arrival (Approval Pending)
  </SelectItem>
  <SelectItem value="AN: Late Arrival (Approval Pending)">
    AN: Late Arrival (Approval Pending)
  </SelectItem>
  <SelectItem value="FN: Late Arrival (Allowed)">FN: Late Arrival (Allowed)</SelectItem>
  <SelectItem value="AN: Late Arrival (Allowed)">AN: Late Arrival (Allowed)</SelectItem>
  <SelectItem value="FN: Late Arrival (Denied)">FN: Late Arrival (Denied)</SelectItem>
  <SelectItem value="AN: Late Arrival (Denied)">AN: Late Arrival (Denied)</SelectItem>
</SelectContent>
              </Select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="fromDate">From Date</Label>
              <Input
                id="fromDate"
                name="fromDate"
                type="date"
                value={filters.fromDate}
                onChange={(e) => handleChange('fromDate', e.target.value)}
                className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                disabled={loading}
              />
            </div>

            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="toDate">To Date</Label>
              <Input
                id="toDate"
                name="toDate"
                type="date"
                value={filters.toDate}
                onChange={(e) => handleChange('toDate', e.target.value)}
                className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
                disabled={loading}
              />
            </div>

            <div className="flex gap-2 items-end">
              <Button
                onClick={handleFilter}
                className="px-4 py-2 bg-blue-600 text-white"
                disabled={loading}
              >
                Filter
              </Button>
            </div>
          </motion.div>

          {loading ? (
            <p className="text-center py-4">Loading...</p>
          ) : attendance.length === 0 ? (
            <div className="text-center py-8 rounded-lg bg-gray-100">
              <p className="text-lg font-semibold">No attendance records found.</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table className="min-w-full">
                  <TableHeader>
                    <TableRow className="border-b">
                      <TableHead className="font-semibold">Employee ID</TableHead>
                      <TableHead className="font-semibold">Name</TableHead>
                      <TableHead className="font-semibold">Date</TableHead>
                      <TableHead className="font-semibold">Shift</TableHead>
                      <TableHead className="font-semibold">Time IN</TableHead>
                      <TableHead className="font-semibold">Time OUT</TableHead>
                      <TableHead className="font-semibold">Status</TableHead>
                      <TableHead className="font-semibold">Total Time</TableHead>
                      <TableHead className="font-semibold">OT</TableHead>
                      {user?.loginType === 'Admin' && (
                        <TableHead className="font-semibold">Action</TableHead>
                      )}
                      {(user?.loginType === 'HOD' || user?.loginType === 'Admin' || user?.loginType === 'CEO') && (
                        <TableHead className="font-semibold">Late Arrival</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                <TableBody>
  {paginatedAttendance.map((a) => (
    <TableRow key={a._id} className="hover:bg-gray-50">
      <TableCell>{a.employeeId}</TableCell>
      <TableCell>{a.name}</TableCell>
      <TableCell>{formatDateDisplay(a.logDate)}</TableCell>
      <TableCell>
        <span
          className={`px-2 py-1 rounded text-xs font-medium ${
            a.currentShift === 'General (09:00-17:30)'
              ? 'bg-blue-100 text-blue-800'
              : a.currentShift === 'Shift A (06:00-14:30)'
              ? 'bg-green-100 text-green-800'
              : a.currentShift === 'Shift B (14:00-22:30)'
              ? 'bg-yellow-100 text-yellow-800'
              : a.currentShift === 'Shift C (22:00-06:30)'
              ? 'bg-purple-100 text-purple-800'
              : 'bg-gray-100 text-gray-800'
          }`}
        >
          {a.currentShift || 'General (09:00-17:30)'}
        </span>
      </TableCell>
      <TableCell>{a.timeIn || '-'}</TableCell>
      <TableCell>{a.timeOut || '-'}</TableCell>
      <TableCell>
        <div className="text-sm">
          {a.status.split(' & ').map((part, index) => (
            <div
              key={index}
              className={`mb-1 last:mb-0 ${
                part.includes('Late Arrival') || part.includes('(LA)')
                  ? part.includes('(Allowed)') || part.includes('(LA: Allowed)')
                    ? 'text-green-600 font-semibold'
                    : part.includes('(Denied)') || part.includes('(LA: Denied)')
                    ? 'text-red-600 font-semibold'
                    : part.includes('(Approval Pending)') || part.includes('(LA: Approval Pending)')
                    ? 'text-yellow-600 font-semibold'
                    : part.includes('[LA: Auto-Deducted]')
                    ? 'text-red-700 font-bold'
                    : part.includes('[HD Deducted]')
                    ? 'text-red-800 font-bold'
                    : part.includes('(LA)')
                    ? 'text-orange-600 font-semibold'
                    : 'text-orange-600'
                  : 'text-gray-800'
              }`}
            >
              {part.split(/(\s+)/).map((subPart, i) =>
                subPart === 'FN:' || subPart === 'AN:' ? (
                  <strong key={`${index}-${i}`} className="text-blue-600">
                    {subPart}
                  </strong>
                ) : subPart === 'First' || subPart === 'Second' ? (
                  <strong key={`${index}-${i}`} className="text-blue-700">
                    {subPart}
                  </strong>
                ) : subPart === 'Half:' ? (
                  <strong key={`${index}-${i}`} className="text-blue-600">
                    {subPart}
                  </strong>
                ) : (
                  subPart
                )
              )}
            </div>
          ))}
          {a.halfDay ? ` (${a.halfDay})` : ''}
        </div>
      </TableCell>
      <TableCell>{calculateTotalTime(a.timeIn, a.timeOut)}</TableCell>
      <TableCell>
        {a.otEligible ? formatTime(a.ot) : 'Not Eligible'}
      </TableCell>

      {/* Admin Action Buttons */}
      {user?.loginType === 'Admin' && (
        <TableCell>
          {absenceAlerts[a.employeeId]?.days === 3 && (
            <Button
              onClick={() => handleSendNotification(a.employeeId, 'warning')}
              className="bg-yellow-600 hover:bg-yellow-700 text-white"
            >
              Send Warning
            </Button>
          )}
          {absenceAlerts[a.employeeId]?.days === 5 && (
            <Button
              onClick={() => handleSendNotification(a.employeeId, 'termination')}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Send Termination Notice
            </Button>
          )}
        </TableCell>
      )}

      {/* 🔥 UPDATED: Approve/Reject Buttons - Exclude Read-Only Managers */}
      {!READ_ONLY_MANAGERS.includes(user?.employeeId) && (
        <>
          {/* Show Approve/Reject buttons for: */}
          {/* 1. HODs for their department employees */}
          {/* 2. Managers for their direct subordinates (excluding read-only) */}
          {/* 3. CEO for anyone */}
          {(
            (user?.loginType === 'HOD' &&
              a.employeeId !== user.employeeId &&
              a.laApproval === 'Pending') ||
            (user?.loginType === 'Employee' &&
              employees.some(emp => emp.employeeId === a.employeeId) &&
              a.employeeId !== user.employeeId &&
              a.laApproval === 'Pending') ||
            (user?.loginType === 'CEO' &&
              a.laApproval === 'Pending')
          ) && (
            <TableCell>
              <div className="flex gap-2">
                <Button
                  onClick={() => handleApproveClick(a)}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  Approve
                </Button>
                <Button
                  onClick={() => handleRejectClick(a)}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  Reject
                </Button>
              </div>
            </TableCell>
          )}

          {/* 🔥 UPDATED: View Details Button - Exclude Read-Only Managers */}
          {(user?.loginType === 'HOD' ||
            user?.loginType === 'Admin' ||
            user?.loginType === 'Employee' ||
            user?.loginType === 'CEO') &&
            (a.laApproval === 'Allowed' ||
              a.laApproval === 'Denied' ||
              a.laApproval === 'Pending') && (
              <TableCell>
                <Button
                  onClick={() => handleDetailsClick(a)}
                  className="bg-blue-500 hover:bg-blue-600 text-white"
                >
                  View Details
                </Button>
              </TableCell>
            )}
        </>
      )}

      {/* Apologize Button (for own late arrival) */}
      {['Employee', 'HOD'].includes(user?.loginType) &&
        a.employeeId === user.employeeId &&
        isLateArrivalEligibleForShift(a.timeIn, a.logDate, a.currentShift) &&
        (a.status.includes('First Half: Present (LA)') || 
         a.status.includes('Second Half: Present (LA)') ||
         a.status.includes('FN: Late Arrival') || 
         a.status.includes('AN: Late Arrival')) &&
        !a.status.includes('(LA: Approval Pending)') &&
        !a.status.includes('(Approval Pending)') &&
        !a.status.includes('(LA: Allowed)') &&
        !a.status.includes('(Allowed)') &&
        !a.status.includes('(LA: Denied)') &&
        !a.status.includes('(Denied)') &&
        !a.status.includes('[LA: Auto-Deducted]') &&
        !a.status.includes('[HD Deducted]') &&
        (apologyCounts[a.employeeId]?.count || 0) < 3 && (
          <TableCell>
            <Button
              onClick={() => handleApologizeClick(a)}
              className="bg-yellow-500 hover:bg-yellow-600 text-white"
            >
              Apologize
            </Button>
          </TableCell>
        )}
    </TableRow>
  ))}
</TableBody>
                </Table>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <Button
                  onClick={handleDownload}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  Download Attendance
                </Button>
              </div>

              <Pagination
                currentPage={currentPage}
                itemsPerPage={itemsPerPage}
                totalItems={total}
                onPageChange={setCurrentPage}
                onPageSizeChange={(size) => {
                  setItemsPerPage(size);
                  setCurrentPage(1);
                }}
              />
            </>
          )}

          {/* Dialog Components */}
          <Dialog open={apologizeOpen} onOpenChange={setApologizeOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reason for Late Arrival</DialogTitle>
              </DialogHeader>
              <div className="py-4">
                <Label htmlFor="reason">Reason (Required)</Label>
                <Input
                  id="reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Enter reason for late arrival"
                  className="mt-1"
                />
                {error && <p className="text-red-500 text-sm mt-1">{error}</p>}
              </div>
              <DialogFooter>
                <Button onClick={() => setApologizeOpen(false)} className="mr-2">
                  Cancel
                </Button>
                <Button
                  onClick={handleApologizeSubmit}
                  className="bg-blue-600 text-white"
                  disabled={loading}
                >
                  Submit
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={approvalOpen} onOpenChange={setApprovalOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Approve Late Arrival</DialogTitle>
              </DialogHeader>
              <div className="py-4">
                <Label htmlFor="approvalReason">Reason for Approval (Required)</Label>
                <Input
                  id="approvalReason"
                  value={approvalReason}
                  onChange={(e) => setApprovalReason(e.target.value)}
                  placeholder="Enter reason for approval"
                  className="mt-1"
                />
                {error && <p className="text-red-500 text-sm mt-1">{error}</p>}
              </div>
              <DialogFooter  >
                <Button
                  onClick={() => setApprovalOpen(false)}
                  className="mr-2"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleApproveSubmit}
                  className="bg-green-600 text-white"
                >
                  Approve
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={rejectionOpen} onOpenChange={setRejectionOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reason for Rejection</DialogTitle>
              </DialogHeader>
              <div className="py-4">
                <Label htmlFor="rejectionReason">Reason (Required)</Label>
                <Input
                  id="rejectionReason"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Enter reason for rejection"
                  className="mt-1"
                />
                {error && <p className="text-red-500 text-sm mt-1">{error}</p>}
              </div>
              <DialogFooter>
                <Button
                  onClick={() => setRejectionOpen(false)}
                  className="mr-2"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleRejectSubmit}
                  className="bg-red-600 text-white"
                >
                  Reject
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Late Arrival Details</DialogTitle>
              </DialogHeader>
              <div className="py-4">
                <div className="mb-4">
                  <Label className="font-semibold">Employee Reason</Label>
                  <p>{selectedRecord?.laReason || "No reason provided"}</p>
                </div>
                <div>
                  <Label className="font-semibold">HOD Reason</Label>
                  <p>{(selectedRecord?.approvalReason || selectedRecord?.rejectionReason) || "No reason provided"}</p>
                </div>
              </div>
              <DialogFooter>
                <Button
                  onClick={() => setDetailsOpen(false)}
                  className="bg-blue-600 text-white"
                >
                  Close
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </ContentLayout>
  );
}

export default Attendance;