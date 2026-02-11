import React, { useEffect, useState, useContext, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
import { 
  Calendar as CalendarIcon, 
  List, 
  ChevronDown, 
  Filter as FilterIcon,
  X,
  Clock,
  User,
  Building,
   PlusCircle , // ADD THIS
   AlertCircle,
   Edit
} from 'lucide-react';
import { debounce } from 'lodash';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

import OTSummaryDialog from './OTSummaryDialog';
import EnhancedStatusBadge from './EnhancedStatusBadge';
import SmartManualEntryDialog from './SmartManualEntryDialog';
import { ToggleLeft, ToggleRight } from 'lucide-react';

// Helper function to check if status is eligible for apology
const isApologyEligibleStatus = (status) => {
  return (
    (/Late Arrival|LA(?!\s*:)/.test(status) ||
      status.includes('First Half: Present (LA)') || 
      status.includes('Second Half: Present (LA)')) &&
    !/Approval Pending|Allowed|Denied|Auto-Deducted|HD Deducted/i.test(status)
  );
};

const ELIGIBLE_DEPARTMENTS = ['Production', 'Mechanical', 'AMETL', 'Testing', 'Inspection'];
const ELIGIBLE_DESIGNATIONS = ['Technician', 'Sr. Technician', 'Junior Engineer'];

const isOTEligible = (record, employeeData) => {
  // Employee data should come from the backend or employee map
  const department = employeeData?.department;
  const designation = employeeData?.designation;
  
  return (
    ELIGIBLE_DEPARTMENTS.includes(department) &&
    ELIGIBLE_DESIGNATIONS.includes(designation)
  );
};

const EmployeeStatusToggle = ({ value, onChange }) => {
  return (
    <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg p-2">
      <Label className="text-sm font-medium text-gray-700">Show:</Label>
      <div className="flex gap-1">
        <button
          onClick={() => onChange('active')}
          className={`px-3 py-1.5 rounded text-sm font-medium transition-colors flex items-center gap-1 ${
            value === 'active'
              ? 'bg-green-600 text-white'
              : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-300'
          }`}
        >
          {value === 'active' ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
          Active Employees
        </button>
        <button
          onClick={() => onChange('resigned')}
          className={`px-3 py-1.5 rounded text-sm font-medium transition-colors flex items-center gap-1 ${
            value === 'resigned'
              ? 'bg-orange-600 text-white'
              : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-300'
          }`}
        >
          {value === 'resigned' ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
          Resigned Employees
        </button>
      </div>
    </div>
  );
};


// Replace the normalizeDepartment function
const normalizeDepartment = (deptField, departmentsList = []) => {
  // If already an object with _id and name, return as is
  if (deptField && typeof deptField === 'object' && deptField._id && deptField.name) {
    return deptField;
  }
  
  // If it's a string ID
  if (typeof deptField === 'string' && deptField.length > 0) {
    const match = departmentsList.find(d => d._id === deptField);
    return match || { _id: deptField, name: `Dept-${deptField.substring(0, 6)}...` };
  }
  
  // If it's an array of IDs
  if (Array.isArray(deptField) && deptField.length > 0) {
    // Check if array contains objects or strings
    if (typeof deptField[0] === 'object') {
      return deptField; // Already normalized
    }
    // Array of string IDs
    return deptField.map(id => {
      if (typeof id === 'string') {
        const match = departmentsList.find(d => d._id === id);
        return match || { _id: id, name: `Dept-${id.substring(0, 6)}...` };
      }
      return id;
    });
  }
  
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


// ----------  FIXED: Pure JavaScript StatusBadge (exact string) ----------
const StatusBadge = ({ status }) => {
  const getColor = (s) => {
    if (s.includes('AWI') || s.includes('Absent')) return 'bg-red-100 text-red-800 border-red-200';
    if (s.includes('Allowed')) return 'bg-green-100 text-green-800 border-green-200';
    if (s.includes('Denied')) return 'bg-red-100 text-red-800 border-red-200';
    if (s.includes('Pending')) return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    if (s.includes('LA') || s.includes('Late')) return 'bg-orange-100 text-orange-800 border-orange-200';
    if (s.includes('Present')) return 'bg-green-100 text-green-800 border-green-200';
    return 'bg-gray-100 text-gray-800 border-gray-200';
  };

  return (
    <span
      className={`inline-block px-2 py-1 text-xs font-medium rounded-full border ${getColor(status)}`}
    >
      {status}   {/* Shows EXACT string from backend */}
    </span>
  );
};

const CalendarDayCell = ({
  day,
  isToday,
  isPrivilegedUser,
  user,
  onClick,
  getStatusColor,
}) => {
  const records = day?.records || [];

  return (
    <motion.div
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      className={`
        relative min-h-[72px] p-1.5 border rounded-lg cursor-pointer
        ${!day ? 'bg-gray-50' : records.length ? 'bg-white hover:shadow-sm' : 'bg-gray-50'}
        ${isToday ? 'ring-2 ring-blue-500 ring-offset-1' : ''}
      `}
    >
      {day && (
        <>
          {/* Day number */}
          <div className="font-bold text-xs text-gray-900 mb-0.5">
            {new Date(day.date).getDate()}
          </div>

          {/* Records (max 2 visible, +X more if needed) */}
          <div className="space-y-0.5 text-[10px] leading-tight overflow-hidden">
            {records.slice(0, 2).map((r, i) => (
              <div key={i} className="flex items-center gap-1">
                {/* Pop-up colour dot */}
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 10 }}
                  className={`w-2 h-2 rounded-full ${getStatusColor(r.status)}`}
                />

                {/* Name / “You” */}
                <span className="font-medium truncate flex-1">
                  {isPrivilegedUser
                    ? r.name
                    : r.employeeId === user?.employeeId
                    ? 'You'
                    : 'Team'}
                </span>

                {/* Time */}
                <span className="text-gray-600">
                  {r.timeIn || '-'} – {r.timeOut || '-'}
                </span>
              </div>
            ))}

            {records.length > 2 && (
              <div className="text-blue-600 font-medium">
                +{records.length - 2} more
              </div>
            )}
          </div>
        </>
      )}
    </motion.div>
  );
};

function Attendance() {
  const { user } = useContext(AuthContext);
  const [viewMode, setViewMode] = useState('list'); // 'list' or 'calendar'
  const [showFilters, setShowFilters] = useState(false);
    const [employees, setEmployees] = useState([]);
    const [employeeSearchQuery, setEmployeeSearchQuery] = useState('');
const [employeeSearchOpen, setEmployeeSearchOpen] = useState(false);
// ✅ ADD THIS - Create employeeMap from employees array
const employeeMap = useMemo(() => {
  return employees.reduce((acc, emp) => {
    acc[emp.employeeId] = emp;
    return acc;
  }, {});
}, [employees]);

// Define initialFilters at the top
  const initialFilters = {
  fromDate: new Date().toISOString().split('T')[0],
 toDate: new Date().toISOString().split('T')[0],
  departmentId: 'all',
  status: 'all',
  employeeId: '',
  name: '',
  // ✅ NEW: Month/Year filters
  filterMode: 'date', // 'date', 'month', 'year'
  selectedMonth: new Date().toISOString().slice(0, 7), // YYYY-MM
  selectedYear: new Date().getFullYear().toString(),
  // ✅ NEW: Sorting
  sortBy: 'logDate', // 'logDate', 'employeeId', 'name', 'timeIn'
  sortOrder: 'desc' // 'asc', 'desc'
};

  // NOW declare filters
  const [filters, setFilters] = useState(initialFilters);

// NOW you can safely use filters in useMemo
  const filterMemo = useMemo(() => {
    const base = {
      ...filters,
      fromDate:
        viewMode === 'calendar'
          ? new Date(new Date().getFullYear(), new Date().getMonth(), 1)
              .toISOString()
              .split('T')[0]
          : new Date().toISOString().split('T')[0],
      toDate:
        viewMode === 'calendar'
          ? new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
              .toISOString()
              .split('T')[0]
          : new Date().toISOString().split('T')[0],
    };
    if (filters.employeeId) base.employeeId = filters.employeeId;
    if (filters.name) base.name = filters.name;
    return base;
  }, [filters.employeeId, filters.name, viewMode, filters]);

   // Replace the filteredEmployees useMemo
const filteredEmployees = useMemo(() => {
  if (!employeeSearchQuery.trim() || employeeSearchQuery.trim().length < 2) return [];
  const q = employeeSearchQuery.toLowerCase();
  return employees.filter((emp) => {
    return (
      emp.employeeId.toLowerCase().includes(q) ||
      emp.name.toLowerCase().includes(q)
    );
  }).slice(0, 10); // Limit to 10 results for performance
}, [employeeSearchQuery, employees]);





  const [attendance, setAttendance] = useState([]);

  const [departments, setDepartments] = useState([]);
 // const [filters, setFilters] = useState(initialFilters);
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
  const [isManager, setIsManager] = useState(false);
  const [managerSearchQuery, setManagerSearchQuery] = useState('');
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
const [otSummaryOpen, setOtSummaryOpen] = useState(false);
const [selectedEmployeeForOT, setSelectedEmployeeForOT] = useState(null);
const [selectedRecordForPunch, setSelectedRecordForPunch] = useState(null);
const [selectedRecordForEdit, setSelectedRecordForEdit] = useState(null);
const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
const [employeeStatusFilter, setEmployeeStatusFilter] = useState('active');





  const formatDateDisplay = (dateStr) => {
    const dateUTC = new Date(dateStr);
    const dateIST = new Date(dateUTC.getTime() + 5.5 * 60 * 60 * 1000);
    return dateIST.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const hasMissingPunch = (record) => {
  // ✅ Get today's date (midnight)
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  // ✅ Get record date (midnight)
  const recordDate = new Date(record.logDate);
  recordDate.setHours(0, 0, 0, 0);
  
  // ✅ Only show if record is for TODAY AND has missing punch
  const isToday = recordDate.getTime() === today.getTime();
  const hasMissing = !record.timeIn || !record.timeOut;
  
  return isToday && hasMissing;
};

const handleEditPunch = async (formData, isEditMode) => {
  try {
    setLoading(true);
    setError(null);
    
    console.log('📝 Submitting punch edit:', formData);
    
    if (isEditMode) {
      // ✅ Use EDIT endpoint
      const response = await api.put(
        `/attendance/${formData.attendanceId}/edit-punch`,
        {
          timeIn: formData.timeIn,
          timeOut: formData.timeOut,
          remarks: formData.remarks
        }
      );
      
      console.log('✅ Punch edited:', response.data);
      alert('✅ Punch time edited successfully!');
    } else {
      // ✅ Use ADD endpoint (existing logic)
      const response = await api.put(
        `/attendance/${formData.attendanceId}/add-punch`,
        {
          timeIn: formData.timeIn,
          timeOut: formData.timeOut,
          remarks: formData.remarks
        }
      );
      
      console.log('✅ Punch added:', response.data);
      alert('✅ Missing punch added successfully!');
    }
    
    setSelectedRecordForEdit(null);
    setIsEditDialogOpen(false);
    
    // Refresh the attendance data
    await fetchAttendance(filters);
    
  } catch (err) {
    console.error('❌ Punch edit error:', err);
    const errorMsg = err.response?.data?.message || 'Failed to update punch';
    setError(errorMsg);
    alert(`❌ Error: ${errorMsg}`);
  } finally {
    setLoading(false);
  }
};


const shouldShowOTButton = (record) => {
  return !!(record.otEligible && record.timeIn && record.timeOut && record.ot > 0);
};

  const fetchAttendance = useCallback(async (filterParams) => {
  setLoading(true);
  setError(null);
  
  try {
    const normalizedFilters = { ...filterParams };

    // ✅ ADD THIS LINE - Pass showResigned parameter to backend
    normalizedFilters.showResigned = (employeeStatusFilter === 'resigned').toString();
    
    console.log('📤 Sending filters to backend:', {
      showResigned: normalizedFilters.showResigned,
      employeeId: normalizedFilters.employeeId,
      name: normalizedFilters.name
    });
    // ✅ Handle different filter modes
    if (normalizedFilters.filterMode === 'month') {
      const [year, month] = normalizedFilters.selectedMonth.split('-');
      normalizedFilters.fromDate = `${year}-${month}-01`;
      const lastDay = new Date(parseInt(year), parseInt(month), 0).getDate();
      normalizedFilters.toDate = `${year}-${month}-${lastDay}`;
    } else if (normalizedFilters.filterMode === 'year') {
      normalizedFilters.fromDate = `${normalizedFilters.selectedYear}-01-01`;
      normalizedFilters.toDate = `${normalizedFilters.selectedYear}-12-31`;
    }
    
    // Remove filter mode params before sending to API
    delete normalizedFilters.filterMode;
    delete normalizedFilters.selectedMonth;
    delete normalizedFilters.selectedYear;
    delete normalizedFilters.sortBy;
    delete normalizedFilters.sortOrder;
    
    if (normalizedFilters.fromDate && !normalizedFilters.toDate) {
      normalizedFilters.toDate = normalizedFilters.fromDate;
    }
    
    if (
      normalizedFilters.fromDate &&
      normalizedFilters.toDate &&
      new Date(normalizedFilters.toDate) < new Date(normalizedFilters.fromDate)
    ) {
      setError('To Date cannot be earlier than From Date.');
      setLoading(false);
      return;
    }
    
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

    const res = await api.get('/attendance', { params: normalizedFilters });
    let attendanceData = res.data.attendance || [];
    
    // ✅ Apply client-side sorting
    const sortBy = filterParams.sortBy || 'logDate';
    const sortOrder = filterParams.sortOrder || 'desc';
    
    attendanceData.sort((a, b) => {
      let aVal, bVal;
      
      switch(sortBy) {
        case 'logDate':
          aVal = new Date(a.logDate);
          bVal = new Date(b.logDate);
          break;
        case 'employeeId':
          aVal = a.employeeId;
          bVal = b.employeeId;
          break;
        case 'name':
          aVal = a.name.toLowerCase();
          bVal = b.name.toLowerCase();
          break;
        case 'timeIn':
          aVal = a.timeIn || '';
          bVal = b.timeIn || '';
          break;
        default:
          aVal = a.logDate;
          bVal = b.logDate;
      }
      
      if (sortOrder === 'asc') {
        return aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
      } else {
        return aVal < bVal ? 1 : aVal > bVal ? -1 : 0;
      }
    });
    
    setAttendance(attendanceData);
    setTotal(res.data.total || 0);

    if (user?.loginType === 'Employee') {
      const uniqueStatuses = [
        'all',
        ...new Set(attendanceData.map((record) => record.status.split(' & ')[0])),
      ];
      setAvailableStatuses(uniqueStatuses);
    }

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

    try {
      const currentMonth = new Date().toISOString().slice(0, 7);
      const countsRes = await api.get('/attendance/apology-counts', {
        params: { month: currentMonth },
      });
      setApologyCounts(countsRes.data || {});
    } catch (err) {
      console.warn('Could not fetch apology counts:', err.message);
      setApologyCounts({});
    }

    if (attendanceData.length === 0) {
      setError('No attendance records found for the selected filters.');
    } else {
      setError(null);
    }
    
  } catch (err) {
    console.error('Error fetching attendance:', err);
    setError(err.response?.data?.message || 'Failed to fetch attendance data');
  } finally {
    setLoading(false);
  }
}, [user?.loginType]);

const fetchEmployees = useCallback(async () => {
  try {
    const res = await api.get(`/employees/by-department/${user?.department?._id}`);
    // ✅ Filter based on toggle
    const filtered = res.data.filter(emp => 
      employeeStatusFilter === 'active' 
        ? emp.status !== 'Resigned' 
        : emp.status === 'Resigned'
    );
    setEmployees(filtered);
  } catch (err) {
    console.error('Error fetching employees:', err);
    setError('Failed to load employees');
  }
}, [user?.department?._id, employeeStatusFilter]);

const fetchAllEmployees = useCallback(async () => {
  if (!['HOD', 'CEO', 'Admin'].includes(user?.loginType)) return;
  try {
    const res = await api.get('/employees');
    // ✅ Filter based on toggle
    const filtered = res.data.filter(emp => 
      employeeStatusFilter === 'active' 
        ? emp.status !== 'Resigned' 
        : emp.status === 'Resigned'
    );
    setEmployees(filtered);
  } catch (err) {
    console.error('Failed to fetch all employees:', err);
  }
}, [user?.loginType, employeeStatusFilter]);

  useEffect(() => {
  if (user?.loginType === 'HOD' && user?.department?._id) {
    fetchEmployees();
  }
}, [user, fetchEmployees, employeeStatusFilter]); 

  useEffect(() => {
    const initializeData = async () => {
      if (!user) return;

      setLoading(true);
      setError(null);

      try {
        let fullDeptList = [];
        try {
          const deptRes = await api.get('/departments');
          fullDeptList = deptRes.data.filter(dept => dept._id && dept.name?.trim() !== '');
          setDepartments(fullDeptList);
        } catch (err) {
          console.error('Failed to fetch departments:', err.message);
        }

        if (user?.loginType === 'Employee') {
          try {
            const managedRes = await api.get(`/employees/managed-by/${user.employeeId}`);
            const managedEmployees = managedRes.data;

            if (managedEmployees.length > 0) {
              setIsManager(true);
              setEmployees([
                { employeeId: user.employeeId, name: user.name },
                ...managedEmployees
              ]);
              
              await fetchAttendance({
                fromDate: new Date().toISOString().split('T')[0],
                toDate: new Date().toISOString().split('T')[0],
                status: 'all',
              });
            } else {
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
    } else if (user?.loginType === 'HOD' && user?.department) {
  // Get department ID correctly
  const deptId = typeof user.department === 'object' ? user.department._id : user.department;
  
  if (deptId) {
    try {
      // Fetch employees for HOD's department
      const empRes = await api.get(`/employees/by-department/${deptId}`);
      console.log('HOD Employees:', empRes.data); // Debug log
      setEmployees(empRes.data);
      
      // Set departments for display
      if (typeof user.department === 'object') {
        setDepartments([user.department]);
      } else {
        const deptMatch = fullDeptList.find(d => d._id === deptId);
        setDepartments(deptMatch ? [deptMatch] : []);
      }
    } catch (err) {
      console.error('Could not fetch employees by department:', err.message);
      setEmployees([]);
    }
  }

  // Fetch attendance for the department
  await fetchAttendance({
    departmentId: deptId || 'all',
    fromDate: new Date().toISOString().split('T')[0],
    toDate: new Date().toISOString().split('T')[0],
    status: 'all',
  });
} else if (user) {
  if (['HOD', 'CEO', 'Admin'].includes(user?.loginType)) {
  await fetchAllEmployees();
}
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
  }, [user?.employeeId, user?.loginType]);

useEffect(() => {
  if (!user) return;

  // **First load – only today’s data (fast)**
  const today = new Date().toISOString().split('T')[0];
  fetchAttendance({ fromDate: today, toDate: today });
}, [user]);

// ✅ Auto-refresh attendance when employee status toggle changes
useEffect(() => {
  if (!user) return;
  
  console.log('🔄 Employee status filter changed to:', employeeStatusFilter);
  
  // Clear any selected employee when switching tabs
  setFilters(prev => ({
    ...prev,
    employeeId: '',
    name: ''
  }));
  
  // Fetch attendance with the new status filter
  fetchAttendance({
    ...initialFilters,
    showResigned: employeeStatusFilter === 'resigned'
  });
  
}, [employeeStatusFilter]); // Only triggers when toggle changes

// Debounced version for every filter / view change
const debouncedFetch = useCallback(
  debounce((params) => fetchAttendance(params), 400),
  [fetchAttendance]
);

 const handleChange = (name, value) => {
  setFilters(prev => ({ ...prev, [name]: value }));
  // Don't fetch here - only update state
};
// UPDATE: Around line 450 in Attendance.jsx

const handleFilter = () => {
  if (filters.employeeId && !/^[A-Za-z0-9]+$/.test(filters.employeeId)) {
    setError('Invalid Employee ID format.');
    return;
  }
  setCurrentPage(1);
  setError(null);
  
  // ✅ ADD showResigned parameter when applying filters
  const searchFilters = {
    ...filters,
    showResigned: employeeStatusFilter === 'resigned'
  };
  
  console.log('🔍 Applying filters:', searchFilters);
  
  fetchAttendance(searchFilters);
  setShowFilters(false);
};

const clearFilters = () => {
  const clearedFilters = { ...initialFilters };
  
  // ✅ If in calendar view, set month range
  if (viewMode === 'calendar') {
    const firstDay = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const lastDay = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
    clearedFilters.fromDate = firstDay.toISOString().split('T')[0];
    clearedFilters.toDate = lastDay.toISOString().split('T')[0];
  }
  
  setFilters(clearedFilters);
  setEmployeeSearchQuery('');
  setEmployeeSearchOpen(false);
  fetchAttendance(clearedFilters);
};

const handleDownload = async () => {
  try {
    const params = new URLSearchParams();

    if (filters.fromDate) {
      params.set('fromDate', new Date(filters.fromDate).toISOString().split('T')[0]);
    }
    if (filters.toDate) {
      params.set('toDate', new Date(filters.toDate).toISOString().split('T')[0]);
    }
    if (filters.departmentId && filters.departmentId !== 'all')
      params.set('departmentId', filters.departmentId);
    if (filters.status && filters.status !== 'all')
      params.set('status', filters.status);
    if (filters.employeeId?.trim()) params.set('employeeId', filters.employeeId.trim());
    if (filters.name?.trim()) params.set('name', filters.name.trim());

    const token = localStorage.getItem('token') || '';

    const response = await fetch(`/attendance/download?${params.toString()}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(err || 'Download failed');
    }

    const blob = await response.blob();
    const fileName = `Attendance_${new Date().toISOString().slice(0, 10)}.xlsx`;

    // ✅ CAPACITOR (Android/iOS)
    if (Capacitor.isNativePlatform()) {
      console.log('Converting blob to base64...'); // Debug log
      const base64 = await blobToBase64(blob);
      
      console.log('Base64 length:', base64.length); // Debug log
      console.log('First 100 chars:', base64.substring(0, 100)); // Debug log

      // Write to cache directory
      const result = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
      });

      console.log('File written to:', result.uri); // Debug log

      // ✅ Share the file
      if (Capacitor.getPlatform() === 'android') {
        const { Share } = await import('@capacitor/share');
        await Share.share({
          title: 'Download Attendance Report',
          text: `Attendance report for ${new Date().toISOString().slice(0, 10)}`,
          url: result.uri,
          dialogTitle: 'Save Attendance File'
        });
        
        alert(`File ready to share: ${fileName}`);
      } else {
        // iOS
        alert(`File saved successfully!\n\nFile: ${fileName}\n\nLocation: ${result.uri}`);
      }

      return;
    }

    // ✅ WEB BROWSER (fallback)
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
    
  } catch (e) {
    console.error('Download error:', e);
    setError(`Download failed: ${e.message}`);
  }
};

// ✅ BETTER: Convert Blob → Base64 using ArrayBuffer
const blobToBase64 = async (blob) => {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};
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
    if (outHours < inHours) outHours += 24;
    const totalMins = (outHours * 60 + outMins) - (inHours * 60 + inMins);
    return formatTime(Math.max(0, totalMins));
  };

  const isLateArrivalEligibleForShift = (timeIn, logDate, shift) => {
    if (!timeIn || !logDate) return false;

    const config = SHIFT_CONFIG[shift] || SHIFT_CONFIG['General (09:00-17:30)'];
    const [hours, mins] = timeIn.split(':').map(Number);
    let totalMins = hours * 60 + mins;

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

   const now = new Date();
const currentIST = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
const logDateUTC = new Date(logDate);
const logDateIST = new Date(logDateUTC.getTime() + 5.5 * 60 * 60 * 1000);

// Compare by DATE only (not exact 24h window) to avoid timezone edge cases
// Allow apology for today and yesterday (IST)
const currentDateIST = currentIST.toISOString().split('T')[0];
const logDateISTStr = logDateIST.toISOString().split('T')[0];
const diffDays = (new Date(currentDateIST) - new Date(logDateISTStr)) / (1000 * 60 * 60 * 24);
const within24Hours = diffDays >= 0 && diffDays <= 1; // today or yesterday
   // First half: > 09:00 and <= 09:01 → i.e., 09:00:01 to 09:01:00
const isFirstHalfLate = totalMins > firstHalfStartMins && totalMins <= firstHalfLateMins;

// Second half: > 13:30 and <= 13:40
const isSecondHalfLate = totalMins > secondHalfStartMins && totalMins <= secondHalfLateMins;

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
          /First Half: Present \(LA\)/, 
          'First Half: Present (LA: Approval Pending)'
        );
      } else {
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


  const displayedAttendance = useMemo(() => {
  let data = attendance;

  // Apply manager search filter
  if (user?.loginType === 'Employee' && isManager && managerSearchQuery?.trim()) {
    const q = managerSearchQuery.toLowerCase().trim();
    data = data.filter(r =>
      r.name?.toLowerCase().includes(q) ||
      r.employeeId?.toLowerCase().includes(q)
    );
  }

  // Apply pagination
  const start = (currentPage - 1) * itemsPerPage;
  const end = start + itemsPerPage;
  return data.slice(start, end);
}, [
  attendance,
  user?.loginType,
  isManager,
  managerSearchQuery,
  currentPage,
  itemsPerPage
]);

const handleManualEntrySubmit = async (formData) => {
  try {
    setLoading(true);
    setError(null);
    
    console.log('📝 Submitting punch update:', formData);
    
    // ✅ Use PUT endpoint to update existing record
    if (formData.attendanceId) {
      const response = await api.put(
        `/attendance/${formData.attendanceId}/add-punch`, 
        {
          timeIn: formData.timeIn,
          timeOut: formData.timeOut,
          remarks: formData.remarks
        }
      );
      
      console.log('✅ Punch added:', response.data);
      alert('✅ Missing punch added successfully!');
    } else {
      // Create new manual entry
      const response = await api.post('/attendance/manual-entry', formData);
      console.log('✅ Manual entry created:', response.data);
      alert('✅ Manual entry created successfully!');
    }
    
    setSelectedRecordForPunch(null);
    
    // Refresh the attendance data
    await fetchAttendance(filters);
    
  } catch (err) {
    console.error('❌ Punch update error:', err);
    const errorMsg = err.response?.data?.message || 'Failed to update punch';
    setError(errorMsg);
    alert(`❌ Error: ${errorMsg}`);
  } finally {
    setLoading(false);
  }
};


const handleViewOTSummary = (record) => {
  setSelectedEmployeeForOT({
    employeeId: record.employeeId,
    name: record.name,
    month: new Date(record.logDate).toISOString().slice(0, 7)
  });
  setOtSummaryOpen(true);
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

const renderMobileCard = (record) => {
  const isOwnRecord = record.employeeId === user?.employeeId;
  const showMissingPunch = ['Admin', 'HR'].includes(user?.loginType) && hasMissingPunch(record);
  const showOT = shouldShowOTButton(record);

  return (
    <motion.div
      key={record._id}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-lg shadow-sm border border-gray-200 p-3 sm:p-4 mb-3"
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1">
          {!isOwnRecord && (
            <>
              {(['Admin', 'HOD', 'CEO'].includes(user?.loginType) || 
                (user?.loginType === 'Employee' && employees.length > 1)) ? (
                <>
                  <div className="flex items-center gap-2 mb-1">
                    <User className="w-4 h-4 text-gray-500" />
                    <span className="font-semibold text-gray-900 text-sm sm:text-base">
                      {record.name}
                    </span>
                  </div>
                  <div className="text-xs text-gray-600">{record.employeeId}</div>
                </>
              ) : (
                <div className="flex items-center gap-2 mb-1">
                  <User className="w-4 h-4 text-gray-500" />
                  <span className="font-semibold text-gray-900 text-sm sm:text-base">
                    {record.employeeId === user?.employeeId ? 'You' : 'Team Member'}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
        <div className="text-xs sm:text-sm text-gray-500">
          {formatDateDisplay(record.logDate)}
        </div>
      </div>

      {/* Time Grid */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-blue-500" />
          <div>
            <div className="text-xs text-gray-500">In</div>
            <div className="text-sm font-medium">
              {record.timeIn || (
                <span className="text-orange-600 italic flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  Missing
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-red-500" />
          <div>
            <div className="text-xs text-gray-500">Out</div>
            <div className="text-sm font-medium">
              {record.timeOut || (
                <span className="text-orange-600 italic flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  Missing
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Status Badges */}
      <div className="flex flex-wrap gap-2 mb-3">
        <EnhancedStatusBadge 
          status={record.status}
          shortLeaveMinutes={record.shortLeaveMinutes}
          halfDayType={record.halfDayType}
          isManualEntry={record.isManualEntry}
        />
        <span className="inline-block px-2 py-1 text-xs font-medium rounded-full bg-blue-100 text-blue-800 border border-blue-200">
          {record.currentShift || 'General'}
        </span>
      </div>

      {/* Total Time */}
      <div className="flex items-center justify-between text-xs text-gray-600 mb-3">
        <span>Total: {calculateTotalTime(record.timeIn, record.timeOut)}</span>
      </div>

      {/* ✅ SINGLE UNIFIED ACTION BUTTONS SECTION */}
      <div className="flex gap-2 flex-wrap">
        {/* Missing Punch Button */}
        {showMissingPunch && (
          <Button
            onClick={() => setSelectedRecordForPunch(record)}
            className="flex-1 bg-orange-600 hover:bg-orange-700 text-white text-xs py-1 h-8"
          >
            <AlertCircle className="w-4 h-4 mr-1" />
            {!record.timeIn && !record.timeOut 
              ? 'Add Both Punches'
              : !record.timeIn 
              ? 'Add Time In'
              : 'Add Time Out'
            }
          </Button>
        )}

        {/* OT Summary Button */}
        {showOT && (
          <Button
            onClick={() => handleViewOTSummary(record)}
            className="flex-1 bg-blue-500 hover:bg-blue-600 text-white text-xs py-1 h-8"
          >
            <Clock className="w-4 h-4 mr-1" />
            OT: {Math.floor(record.ot / 60)}h {record.ot % 60}m
          </Button>
        )}

        {/* Manual Entry Button */}
        {['Admin', 'HR'].includes(user?.loginType) && (
          <Button
            onClick={() => setManualEntryOpen(true)}
            className="flex-1 bg-purple-600 hover:bg-purple-700 text-white text-xs py-1 h-8"
          >
            <PlusCircle className="w-4 h-4 mr-1" />
            Manual Entry
          </Button>
        )}

     {['Admin', 'HR'].includes(user?.loginType) && record.timeIn && record.timeOut && (
  <Button
    onClick={() => {
      setSelectedRecordForEdit(record);  // ✅ Correct variable
      setIsEditDialogOpen(true);
    }}
    className="bg-purple-600 hover:bg-purple-700 text-white text-xs py-1 h-7"
    title="Edit existing punch times"
  >
    <Edit className="w-3 h-3 mr-1" />
    Edit
  </Button>

         )}
                {/* Admin Alert Buttons */}
        {user?.loginType === 'Admin' && absenceAlerts[record.employeeId] && (
          <>
            {absenceAlerts[record.employeeId]?.days === 3 && (
              <Button
                onClick={() => handleSendNotification(record.employeeId, 'warning')}
                className="flex-1 bg-yellow-600 hover:bg-yellow-700 text-white text-xs py-1 h-8"
              >
                Send Warning
              </Button>
            )}
            {absenceAlerts[record.employeeId]?.days === 5 && (
              <Button
                onClick={() => handleSendNotification(record.employeeId, 'termination')}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white text-xs py-1 h-8"
              >
                Terminate
              </Button>
            )}
          </>
        )}

        {/* Approval Buttons */}
        {!READ_ONLY_MANAGERS.includes(user?.employeeId) && (
          <>
            {((user?.loginType === 'HOD' &&
              record.employeeId !== user.employeeId &&
              record.laApproval === 'Pending') ||
              (user?.loginType === 'Employee' &&
                employees.some(emp => emp.employeeId === record.employeeId) &&
                record.employeeId !== user.employeeId &&
                record.laApproval === 'Pending') ||
              (user?.loginType === 'CEO' &&
                record.laApproval === 'Pending')) && (
              <>
                <Button
                  onClick={() => handleApproveClick(record)}
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white text-xs py-1 h-8"
                >
                  Approve
                </Button>
                <Button
                  onClick={() => handleRejectClick(record)}
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white text-xs py-1 h-8"
                >
                  Reject
                </Button>
              </>
            )}

            {(user?.loginType === 'HOD' ||
              user?.loginType === 'Admin' ||
              user?.loginType === 'Employee' ||
              user?.loginType === 'CEO') &&
              (record.laApproval === 'Allowed' ||
                record.laApproval === 'Denied' ||
                record.laApproval === 'Pending') && (
                <Button
                  onClick={() => handleDetailsClick(record)}
                  className="flex-1 bg-blue-500 hover:bg-blue-600 text-white text-xs py-1 h-8"
                >
                  Details
                </Button>
              )}
          </>
        )}

        {/* Apologize Button */}
 {/* Apologize Button - Desktop Table */}
{/* Apologize Button */}
{['Employee', 'HOD'].includes(user?.loginType) &&
  record.employeeId === user.employeeId &&
  record.timeIn &&  // ✅ Must have time in
  isLateArrivalEligibleForShift(record.timeIn, record.logDate, record.currentShift) &&
  isApologyEligibleStatus(record.status) &&  // ✅ Use helper function
  (apologyCounts[record.employeeId]?.count || 0) < 3 && (
    <Button
      onClick={() => handleApologizeClick(record)}
      className="bg-yellow-500 hover:bg-yellow-600 text-white text-xs py-1 h-8"
      title={`Apologize for late arrival (${apologyCounts[record.employeeId]?.count || 0}/3 used)`}
    >
      Apologize
    </Button>
  )}
      </div>
    </motion.div>
  );
};

const CalendarView = ({ attendance }) => {
  const { user } = useContext(AuthContext);
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  const isPrivilegedUser =
    ['Admin', 'HOD', 'CEO'].includes(user?.loginType) ||
    (user?.loginType === 'Employee' && employees.length > 1);

  const attendanceByDate = useMemo(() => {
    return attendance.reduce((acc, r) => {
      const d = r.logDate.split('T')[0];
      (acc[d] ||= []).push(r);
      return acc;
    }, {});
  }, [attendance]);

  const getDaysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
  const getFirstDayOfMonth = (y, m) => new Date(y, m, 1).getDay();

  const goToPrevMonth = () => {
    setCurrentMonth((p) => (p === 0 ? 11 : p - 1));
    setCurrentYear((p) => p - (currentMonth === 0 ? 1 : 0));
  };
  const goToNextMonth = () => {
    setCurrentMonth((p) => (p === 11 ? 0 : p + 1));
    setCurrentYear((p) => p + (currentMonth === 11 ? 1 : 0));
  };

  const daysInMonth = getDaysInMonth(currentYear, currentMonth);
  const firstDay = getFirstDayOfMonth(currentYear, currentMonth);
  const days = [];

  for (let i = 0; i < firstDay; i++) days.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(
      2,
      '0'
    )}-${String(d).padStart(2, '0')}`;
    days.push({ date: dateStr, records: attendanceByDate[dateStr] || [] });
  }

  const handleDateClick = (day) => {
    if (day?.records?.length) {
      setSelectedDate(day);
      setShowDetailsModal(true);
    }
  };

  const getStatusColor = (status) => {
    if (status.includes('LA') || status.includes('Late')) return 'bg-yellow-500';
    if (status.includes('Holiday') || status.includes('Gurpurab'))
      return 'bg-gradient-to-r from-yellow-400 to-green-500';
    if (status.includes('AWI') || status.includes('Absent')) return 'bg-orange-500';
    if (status.includes('Present')) return 'bg-green-500';
    return 'bg-gray-400';
  };

  return (
    <>
      {/* Month navigation */}
      <div className="flex items-center justify-between mb-3 px-2">
        <button
          onClick={goToPrevMonth}
          className="p-1.5 rounded-full hover:bg-gray-100"
        >
          <ChevronDown className="w-4 h-4 rotate-90" />
        </button>
        <h2 className="text-base font-bold text-gray-900">
          {new Date(currentYear, currentMonth).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric',
          })}
        </h2>
        <button
          onClick={goToNextMonth}
          className="p-1.5 rounded-full hover:bg-gray-100"
        >
          <ChevronDown className="w-4 h-4 -rotate-90" />
        </button>
      </div>

      {/* Calendar grid – 7 columns, no scroll */}
      <div className="grid grid-cols-7 gap-1">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => (
          <div
            key={d}
            className="text-center text-xs font-semibold text-gray-600 py-1"
          >
            {d}
          </div>
        ))}

        {days.map((day, idx) => {
          const isToday =
            day && day.date === new Date().toISOString().split('T')[0];
          return (
            <CalendarDayCell
              key={idx}
              day={day}
              isToday={isToday}
              isPrivilegedUser={isPrivilegedUser}
              user={user}
              onClick={() => handleDateClick(day)}
              getStatusColor={getStatusColor}
            />
          );
        })}
      </div>

      {/* Details modal – unchanged, just kept for completeness */}
      <Dialog open={showDetailsModal} onOpenChange={setShowDetailsModal}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Details – {selectedDate && formatDateDisplay(selectedDate.date)}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {selectedDate?.records.map((r, i) => (
              <div key={i} className="p-3 bg-gray-50 rounded">
                <div className="flex items-center gap-2 mb-2">
                  <User className="w-4 h-4 text-blue-600" />
                  <div>
                    {isPrivilegedUser ? (
                      <>
                        <p className="font-medium">{r.name}</p>
                        <p className="text-xs text-gray-600">{r.employeeId}</p>
                      </>
                    ) : (
                      <p className="font-medium">
                        {r.employeeId === user?.employeeId ? 'You' : 'Team Member'}
                      </p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <span className="text-xs text-gray-500">In</span>
                    <p className="font-medium">{r.timeIn || '-'}</p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Out</span>
                    <p className="font-medium">{r.timeOut || '-'}</p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Total</span>
                    <p className="font-medium">
                      {calculateTotalTime(r.timeIn, r.timeOut)}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500">Shift</span>
                    <p className="font-medium">
                      {r.currentShift?.split(' (')[0] || 'General'}
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                <StatusBadge status={r.status} />
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setShowDetailsModal(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

// Add this new component after CalendarView and before the return statement
const EmployeeHeader = () => {
  if (!user) return null;


  
  return (
    <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg border border-blue-200 p-4 mb-4">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-lg">
          {user.name?.charAt(0).toUpperCase()}
        </div>
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{user.name}</h3>
          <p className="text-sm text-gray-600">Employee ID: {user.employeeId}</p>
        </div>
      </div>
    </div>
  );
};

const EmployeeSearch = ({ 
  onSelect, 
  onClear, 
  employeeStatusFilter = 'all',  // ✅ NEW PROP
  placeholder = 'Search employee (ID / name)...' 
}) => {
  const { user } = useContext(AuthContext);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [loading, setLoading] = useState(false);

  // ✅ Load employee list filtered by status
  useEffect(() => {
    if (!['HOD', 'CEO', 'Admin'].includes(user?.loginType ?? '')) return;
    
    setLoading(true);
    api.get('/employees')
      .then(r => {
        let filtered = r.data;
        
        // ✅ Filter based on status prop
        if (employeeStatusFilter === 'active') {
          filtered = r.data.filter(emp => emp.status !== 'Resigned');
        } else if (employeeStatusFilter === 'resigned') {
          filtered = r.data.filter(emp => emp.status === 'Resigned');
        }
        
        console.log(`📋 EmployeeSearch loaded ${filtered.length} ${employeeStatusFilter} employees`);
        setEmployees(filtered);
      })
      .catch(err => {
        console.error('Failed to load employees:', err);
      })
      .finally(() => setLoading(false));
  }, [user?.loginType, employeeStatusFilter]); // ✅ Re-load when status changes

  // ✅ Clear selection when status filter changes
  useEffect(() => {
    setSelectedEmployee(null);
    setQuery('');
  }, [employeeStatusFilter]);

  // Live filter (max 10 results)
  const results = useMemo(() => {
    if (!query.trim() || query.length < 2) return [];
    const q = query.toLowerCase();
    return employees
      .filter(e => 
        e.employeeId.toLowerCase().includes(q) || 
        e.name.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [query, employees]);

  // Handle selection
  const handleSelect = (emp) => {
    setSelectedEmployee(emp);
    setQuery('');
    setOpen(false);
    onSelect(emp);
  };

  // Handle clear
  const handleClear = () => {
    setSelectedEmployee(null);
    setQuery('');
    setOpen(false);
    if (onClear) onClear();
    onSelect({ employeeId: '', name: '' });
  };

  return (
    <div className="relative">
      {selectedEmployee ? (
        // Selected employee display
        <div className="flex items-center gap-2 border rounded-md p-2 bg-blue-50 border-blue-200">
          <User className="w-4 h-4 text-blue-600 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-medium text-sm text-gray-900 truncate">
              {selectedEmployee.name}
              {selectedEmployee.status === 'Resigned' && (
                <span className="ml-2 text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full">
                  Resigned
                </span>
              )}
            </div>
            <div className="text-xs text-gray-600 truncate">
              {selectedEmployee.employeeId}
            </div>
          </div>
          <button
            onClick={handleClear}
            className="text-gray-400 hover:text-red-600 hover:bg-red-50 rounded p-1 transition-colors flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          <div className="relative">
            <Input
              placeholder={loading ? 'Loading...' : placeholder}
              value={query}
              onChange={e => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 200)}
              className="w-full pr-8"
              disabled={loading}
            />
            {query && (
              <button
                onClick={() => {
                  setQuery('');
                  setOpen(false);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          
          {/* Dropdown results */}
          {open && results.length > 0 && (
            <div className="absolute z-20 mt-1 w-full bg-white border rounded-md shadow-lg max-h-60 overflow-auto">
              {results.map(emp => (
                <div
                  key={emp.employeeId}
                  className="px-4 py-2 hover:bg-blue-50 cursor-pointer transition-colors border-b last:border-b-0"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => handleSelect(emp)}
                >
                  <div className="flex items-center gap-2">
                    <div className="font-medium text-gray-900">{emp.name}</div>
                    {emp.status === 'Resigned' && (
                      <span className="text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-medium">
                        Resigned
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500">{emp.employeeId}</div>
                </div>
              ))}
            </div>
          )}
          
          {/* No results */}
          {open && query.length >= 2 && results.length === 0 && !loading && (
            <div className="absolute z-20 mt-1 w-full bg-white border rounded-md shadow-lg p-4 text-center text-gray-500 text-sm">
              No {employeeStatusFilter === 'resigned' ? 'resigned' : 'active'} employees found
            </div>
          )}
        </>
      )}
    </div>
  );
};

// Shift Legend Component
const ShiftLegend = () => {
  const shifts = [
    { name: 'General', color: 'bg-blue-100 text-blue-800', time: '09:00-17:30' },
    { name: 'Shift A', color: 'bg-green-100 text-green-800', time: '06:00-14:30' },
    { name: 'Shift B', color: 'bg-yellow-100 text-yellow-800', time: '14:00-22:30' },
    { name: 'Shift C', color: 'bg-purple-100 text-purple-800', time: '22:00-06:30' },
  ];

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-3 mb-4">
      <h3 className="text-sm font-semibold text-gray-700 mb-2">Shift Color Coding</h3>
      <div className="flex flex-wrap gap-3">
        {shifts.map((shift) => (
          <div key={shift.name} className="flex items-center gap-2">
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${shift.color}`}>
              {shift.name}
            </span>
            <span className="text-xs text-gray-600">{shift.time}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const ColorLegend = () => (
  <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-4">
    <h3 className="text-sm font-semibold text-gray-700 mb-3">Status Color Guide</h3>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-pink-500"></div>
        <span className="text-xs text-gray-700">Short Leave</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
        <span className="text-xs text-gray-700">Half Day</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-orange-500"></div>
        <span className="text-xs text-gray-700">Late Arrival</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-green-500"></div>
        <span className="text-xs text-gray-700">Present</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-red-500"></div>
        <span className="text-xs text-gray-700">Absent/AWI</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-purple-500"></div>
        <span className="text-xs text-gray-700">Manual Entry</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-blue-500"></div>
        <span className="text-xs text-gray-700">On Duty</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-gray-400"></div>
        <span className="text-xs text-gray-700">Weekend/Holiday</span>
      </div>
    </div>
  </div>
);


  return (
    <ContentLayout title="Attendance">
      <div className="w-full mx-auto px-2 sm:px-4">
      {/* Employee Header - Only show for Employee/HOD viewing their own data */}
      {(user?.loginType === 'Employee' || user?.loginType === 'HOD') && (
        <EmployeeHeader />
      )}

        {/* Header Section */}
       <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-3 sm:p-4 mb-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Attendance</h1>
              <p className="text-sm text-gray-600 mt-1">
                {total} record{total !== 1 ? 's' : ''} found
              </p>
            </div>
            
            <div className="flex gap-2 w-full sm:w-auto">
              <Button
                onClick={() => setShowFilters(!showFilters)}
                className="flex-1 sm:flex-none bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-300"
              >
                <FilterIcon className="w-4 h-4 mr-2" />
                Filters
              </Button>
              
       
<div className="flex gap-1 border border-gray-300 rounded-lg p-1">
  <button
    onClick={() => setViewMode('list')}
    className={`px-2 sm:px-3 py-1.5 sm:py-2 rounded text-xs sm:text-sm font-medium transition-colors flex items-center gap-1 ${
      viewMode === 'list'
        ? 'bg-blue-600 text-white'
        : 'text-gray-600 hover:bg-gray-100'
    }`}
  >
    <List className="w-3 h-3 sm:w-4 sm:h-4" />
    <span className="hidden sm:inline">List</span>
  </button>
  <button
    onClick={() => setViewMode('calendar')}
    className={`px-2 sm:px-3 py-1.5 sm:py-2 rounded text-xs sm:text-sm font-medium transition-colors flex items-center gap-1 ${
      viewMode === 'calendar'
        ? 'bg-blue-600 text-white'
        : 'text-gray-600 hover:bg-gray-100'
    }`}
  >
    <CalendarIcon className="w-3 h-3 sm:w-4 sm:h-4" />
    <span className="hidden sm:inline">Calendar</span>
  </button>
</div>
            </div>
          </div>

          {/* Error Display */}
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-2"
            >
              <X className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span className="text-sm">{error}</span>
            </motion.div>
          )}
        </div>

         {/* ✅ ADD SHIFT LEGEND HERE */}
      <ShiftLegend />

      {/* ✅ ADD COLOR LEGEND HERE */}
<ColorLegend />


 
  <motion.div
    initial={{ opacity: 0, height: 0 }}
    animate={{ opacity: 1, height: 'auto' }}
    exit={{ opacity: 0, height: 0 }}
    className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-4 overflow-hidden"
  >
    {/* Filter Mode Selector */}
    <div className="mb-4 flex gap-2 items-center">
      <Label className="text-sm font-medium">Filter By:</Label>
      <div className="flex gap-1 border border-gray-300 rounded-lg p-1">
        <button
          onClick={() => handleChange('filterMode', 'date')}
          className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
            filters.filterMode === 'date'
              ? 'bg-blue-600 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Date Range
        </button>
        <button
          onClick={() => handleChange('filterMode', 'month')}
          className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
            filters.filterMode === 'month'
              ? 'bg-blue-600 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Month
        </button>
        <button
          onClick={() => handleChange('filterMode', 'year')}
          className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
            filters.filterMode === 'year'
              ? 'bg-blue-600 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Year
        </button>
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-4">
      {/* Conditional Date/Month/Year Inputs */}
      {filters.filterMode === 'date' && (
        <>
          <div>
            <Label htmlFor="fromDate" className="text-sm font-medium mb-1 block">
              From Date
            </Label>
            <Input
              id="fromDate"
              type="date"
              value={filters.fromDate}
              onChange={(e) => handleChange('fromDate', e.target.value)}
              className="w-full"
              disabled={loading}
            />
          </div>
          <div>
            <Label htmlFor="toDate" className="text-sm font-medium mb-1 block">
              To Date
            </Label>
            <Input
              id="toDate"
              type="date"
              value={filters.toDate}
              onChange={(e) => handleChange('toDate', e.target.value)}
              className="w-full"
              disabled={loading}
            />
          </div>
        </>
      )}

      {filters.filterMode === 'month' && (
        <div>
          <Label htmlFor="selectedMonth" className="text-sm font-medium mb-1 block">
            Select Month
          </Label>
          <Input
            id="selectedMonth"
            type="month"
            value={filters.selectedMonth}
            onChange={(e) => handleChange('selectedMonth', e.target.value)}
            className="w-full"
            disabled={loading}
          />
        </div>
      )}

      {filters.filterMode === 'year' && (
        <div>
          <Label htmlFor="selectedYear" className="text-sm font-medium mb-1 block">
            Select Year
          </Label>
          <Select
            onValueChange={(v) => handleChange('selectedYear', v)}
            value={filters.selectedYear}
            disabled={loading}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select year" />
            </SelectTrigger>
            <SelectContent className="z-50">
              {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(year => (
                <SelectItem key={year} value={year.toString()}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Status Filter */}
      <div>
        <Label htmlFor="status" className="text-sm font-medium mb-1 block">
          Status
        </Label>
        <Select
          onValueChange={(v) => handleChange('status', v)}
          value={filters.status}
          disabled={loading}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent className="z-50">
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="Present">Present</SelectItem>
            <SelectItem value="Absent">Absent</SelectItem>
            <SelectItem value="First Half: Present (LA)">First Half: LA</SelectItem>
            <SelectItem value="Second Half: Present (LA)">Second Half: LA</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ✅ NEW: Sort By */}
      <div>
        <Label htmlFor="sortBy" className="text-sm font-medium mb-1 block">
          Sort By
        </Label>
        <Select
          onValueChange={(v) => handleChange('sortBy', v)}
          value={filters.sortBy}
          disabled={loading}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Sort by..." />
          </SelectTrigger>
          <SelectContent className="z-50">
            <SelectItem value="logDate">Date</SelectItem>
            <SelectItem value="employeeId">Employee ID</SelectItem>
            <SelectItem value="name">Name</SelectItem>
            <SelectItem value="timeIn">Time In</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ✅ NEW: Sort Order */}
      <div>
        <Label htmlFor="sortOrder" className="text-sm font-medium mb-1 block">
          Order
        </Label>
        <Select
          onValueChange={(v) => handleChange('sortOrder', v)}
          value={filters.sortOrder}
          disabled={loading}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Order..." />
          </SelectTrigger>
          <SelectContent className="z-50">
            <SelectItem value="asc">Ascending ↑</SelectItem>
            <SelectItem value="desc">Descending ↓</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>

    {/* ===== ACTION BUTTONS ===== */}
    <div className="flex gap-2 justify-end">
      <Button
        onClick={clearFilters}
        className="bg-gray-100 text-gray-700 hover:bg-gray-200"
        disabled={loading}
      >
        Clear
      </Button>
      <Button
        onClick={handleFilter}
        className="bg-blue-600 text-white hover:bg-blue-700"
        disabled={loading}
      >
        {loading ? (
          <>
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
            Loading...
          </>
        ) : (
          'Apply Filters'
        )}
      </Button>
    </div>
  </motion.div>

        {/* Filters Panel */}
      {/* --------------------------------------------------------------
   FILTERS PANEL – replace the whole <AnimatePresence> block
   that contains the old filter form with the code below.
   -------------------------------------------------------------- */}
{/* ==============================================================
   SMART FILTERS PANEL – HOD/CEO/ADMIN ONLY (Auto-complete search)
   ============================================================== */}
<AnimatePresence>

</AnimatePresence>

        {/* Content Section */}
     {loading ? (
  <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
    <div className="animate-spin w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full mx-auto mb-4"></div>
    <p className="text-gray-600">Loading attendance records...</p>
  </div>
) : attendance.length === 0 ? (
  <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
    <div className="text-6xl mb-4">📊</div>
    <p className="text-xl font-semibold text-gray-900 mb-2">No Records Found</p>
    <p className="text-gray-600">Try adjusting your filters to see attendance data</p>
  </div>
        ) : (
          <>
              {/* Calendar View */}
    {viewMode === 'calendar' ? (
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
       {/* ===== SMART EMPLOYEE SEARCH – HOD/CEO/ADMIN ONLY ===== */}
{['HOD', 'CEO', 'Admin'].includes(user?.loginType) && (
  <div>
    <Label className="text-sm font-medium mb-1 block">Search Employee</Label>
    <EmployeeSearch
      placeholder="Search employee (ID / name)..."
      onSelect={emp => {
        setFilters(f => ({ ...f, employeeId: emp.employeeId, name: emp.name }));
      }}
      onClear={() => {
        setFilters(f => ({ ...f, employeeId: '', name: '' }));
      }}
    />
    {/* ✅ ADD THIS INFO MESSAGE */}
    
      💡 Searching by name/ID shows historical records (including resigned employees until resignation date)
    
  
  </div>
)}
        <CalendarView attendance={attendance} />
      </div>
    ) : (
      <>

        {/* Mobile Card View */}
<div className="block lg:hidden">
  {/* ADD THIS SEARCH BAR */}
  {(user?.loginType === 'Employee' && isManager) && (
    <div className="mb-4">
      <Input
        placeholder="Search by name or employee ID..."
        value={managerSearchQuery}
        onChange={(e) => setManagerSearchQuery(e.target.value)}
        className="w-full"
      />
    </div>
  )}
  
  {displayedAttendance.map((record) => renderMobileCard(record))}
</div>
            {/* Desktop Table View */}
            <div className="hidden lg:block">
            {/* ADD THIS SEARCH BAR */}
  {(user?.loginType === 'Employee' && isManager) && (
    <div className="mb-4">
      <Input
        placeholder="Search by name or employee ID..."
        value={managerSearchQuery}
        onChange={(e) => setManagerSearchQuery(e.target.value)}
        className="max-w-md"
      />
    </div>
  )}


{['HOD', 'CEO', 'Admin'].includes(user?.loginType) && (
  <div className="mb-4 bg-gray-50 p-3 rounded-lg border border-gray-200">
    {/* ✅ Add toggle */}
    <EmployeeStatusToggle
      value={employeeStatusFilter}
      onChange={setEmployeeStatusFilter}
    />
    
    {/* Existing search component */}
    <div className="mt-2">
      <Label className="text-sm font-medium text-gray-700 mb-2 block">
        Search Employee
      </Label>
    <EmployeeSearch
  employeeStatusFilter={employeeStatusFilter}  // ✅ ADD THIS PROP
  placeholder="Search employee (ID / name)..."
  onSelect={(emp) => {
    setFilters((f) => ({ ...f, employeeId: emp.employeeId, name: emp.name }));
    fetchAttendance({ ...filters, employeeId: emp.employeeId, name: emp.name });
  }}
  onClear={() => {
    setFilters((f) => ({ ...f, employeeId: '', name: '' }));
    fetchAttendance({ ...filters, employeeId: '', name: '' });
  }}
/>
      
      {/* ✅ UPDATED: Info message */}
      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-2">
        💡 Searching a resigned employee shows records up to their resignation date only
      </p>
    </div>
  </div>
)}
              <Card className="overflow-hidden">
        <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table className="min-w-full">
                  <TableHeader>
                    <TableRow className="bg-gray-50">
                      <TableHead className="font-semibold">Employee</TableHead>
                      <TableHead className="font-semibold">Date</TableHead>
                      <TableHead className="font-semibold">Shift</TableHead>
                      <TableHead className="font-semibold">Time IN</TableHead>
                      <TableHead className="font-semibold">Time OUT</TableHead>
                      <TableHead className="font-semibold">Status</TableHead>
                      <TableHead className="font-semibold">OT</TableHead>
                      <TableHead className="font-semibold">Total</TableHead>
                      {['Admin', 'HR'].includes(user?.loginType) && (
  <TableHead className="font-semibold">Remarks</TableHead>
)}
                      {/* <TableHead className="font-semibold">OT</TableHead> */}
                     {/* ✅ FIXED: Always show Actions column for Employee/HOD/Admin/CEO */}
{(['Admin', 'HOD', 'CEO', 'Employee'].includes(user?.loginType)) && (
  <TableHead className="font-semibold">Actions</TableHead>
)}
                    </TableRow>
                  </TableHeader>
                <TableBody>
  {displayedAttendance.map((a) => (
    <TableRow key={a._id} className="hover:bg-gray-50">
                     <TableCell>
  <div>
    {(['Admin', 'HOD', 'CEO'].includes(user?.loginType) || (user?.loginType === 'Employee' && employees.length > 1)) ? (
      <>
        <div className="font-medium text-gray-900">{a.name}</div>
        <div className="text-xs text-gray-500">{a.employeeId}</div>
      </>
    ) : (
      <div className="font-medium text-gray-900">
        {a.employeeId === user?.employeeId ? 'You' : 'Team Member'}
      </div>
    )}
  </div>
</TableCell>
                        <TableCell className="text-sm">{formatDateDisplay(a.logDate)}</TableCell>
                        <TableCell>
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                            a.currentShift === 'General (09:00-17:30)'
                              ? 'bg-blue-100 text-blue-800'
                              : a.currentShift === 'Shift A (06:00-14:30)'
                              ? 'bg-green-100 text-green-800'
                              : a.currentShift === 'Shift B (14:00-22:30)'
                              ? 'bg-yellow-100 text-yellow-800'
                              : a.currentShift === 'Shift C (22:00-06:30)'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-gray-100 text-gray-800'
                          }`}>
                            {a.currentShift?.split(' ')[0] || 'General'}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm font-medium">{a.timeIn || '-'}</TableCell>
                        <TableCell className="text-sm font-medium">{a.timeOut || '-'}</TableCell>
                        <TableCell>
                          <div className="space-y-1">
                           <StatusBadge status={a.status} />
                          </div>
                        </TableCell>
<TableCell>
  {a.otEligible ? (
    a.ot > 0 ? (
      <button
        onClick={() => handleViewOTSummary(a)}
        className="text-blue-600 hover:text-blue-800 font-medium text-sm underline"
        title={`OT: ${Math.floor(a.ot / 60)}h ${a.ot % 60}m — click for monthly summary`}
      >
        {Math.floor(a.ot / 60)}h {a.ot % 60}m
      </button>
    ) : (
      <span className="text-gray-500 text-sm">0h 0m</span>
    )
  ) : (
    <span className="text-gray-400 text-sm">—</span>
  )}
</TableCell>
                        <TableCell className="text-sm font-medium">
                          {calculateTotalTime(a.timeIn, a.timeOut)}
                        </TableCell>
                        {/* <TableCell className="text-sm">
                          {a.otEligible ? formatTime(a.ot) : 'N/A'}
                        </TableCell> */}
                       
{['Admin', 'HR'].includes(user?.loginType) && (
  <TableCell>
    <div className="max-w-xs">
      {a.hrRemarks && (
        <p className="text-xs text-gray-600 italic">
          💬 {a.hrRemarks}
        </p>
      )}
      {a.isManualEntry && (
        <p className="text-xs text-purple-600 font-medium mt-1">
          ✍️ Manual Entry by {a.manualEntryBy}
        </p>
      )}
    </div>
  </TableCell>
)}
                        {/* Actions Column */}
             {(['Admin', 'HOD', 'CEO', 'Employee'].includes(user?.loginType)) && (
  <TableCell>
    <div className="flex gap-2 flex-wrap">
      {/* Missing Punch Button */}
    {/* Actions Column */}
{(['Admin', 'HOD', 'CEO', 'Employee'].includes(user?.loginType)) && (
  <TableCell>
    <div className="flex gap-2 flex-wrap">
      {/* Missing Punch Button - FIXED: Changed record to a */}
      {['Admin', 'HR'].includes(user?.loginType) && hasMissingPunch(a) && (
        <Button
          onClick={() => setSelectedRecordForPunch(a)}
          className="bg-orange-600 hover:bg-orange-700 text-white text-xs py-1 h-7"
        >
          <AlertCircle className="w-3 h-3 mr-1" />
          {!a.timeIn && !a.timeOut 
            ? 'Add Both'
            : !a.timeIn 
            ? 'In'
            : 'Out'
          }
        </Button>
      )}

      {/* OT Summary Button */}
      {shouldShowOTButton(a) && (
        <Button
          onClick={() => handleViewOTSummary(a)}
          className="bg-blue-500 hover:bg-blue-600 text-white text-xs py-1 h-7"
        >
          <Clock className="w-3 h-3 mr-1" />
          {Math.floor(a.ot / 60)}h
        </Button>
      )}

      {/* Approval/Rejection Buttons */}
      {!READ_ONLY_MANAGERS.includes(user?.employeeId) && (
        <>
          {((user?.loginType === 'HOD' && a.employeeId !== user.employeeId && a.laApproval === 'Pending') ||
            (user?.loginType === 'Employee' && employees.some(emp => emp.employeeId === a.employeeId) && a.employeeId !== user.employeeId && a.laApproval === 'Pending') ||
            (user?.loginType === 'CEO' && a.laApproval === 'Pending')) && (
            <>
              <Button onClick={() => handleApproveClick(a)} className="bg-green-600 hover:bg-green-700 text-white text-xs py-1 h-7">
                Approve
              </Button>
              <Button onClick={() => handleRejectClick(a)} className="bg-red-600 hover:bg-red-700 text-white text-xs py-1 h-7">
                Reject
              </Button>
            </>
          )}

          {(user?.loginType === 'HOD' || user?.loginType === 'Admin' || user?.loginType === 'Employee' || user?.loginType === 'CEO') &&
            (a.laApproval === 'Allowed' || a.laApproval === 'Denied' || a.laApproval === 'Pending') && (
              <Button onClick={() => handleDetailsClick(a)} className="bg-blue-500 hover:bg-blue-600 text-white text-xs py-1 h-7">
                Details
              </Button>
            )}
        </>
      )}

      {/* Apologize Button */}
      {['Employee', 'HOD'].includes(user?.loginType) &&
        a.employeeId === user?.employeeId &&
        a.timeIn &&
        isLateArrivalEligibleForShift(a.timeIn, a.logDate, a.currentShift) &&
        isApologyEligibleStatus(a.status) &&
        (apologyCounts[a.employeeId]?.count || 0) < 3 && (
          <Button
            onClick={() => handleApologizeClick(a)}
            className="bg-yellow-500 hover:bg-yellow-600 text-white text-xs py-1 h-7"
            title={`Apologize for late arrival (${apologyCounts[a.employeeId]?.count || 0}/3 used)`}
          >
            Apologize
          </Button>
        )}
    </div>
  </TableCell>
)}

      {/* OT Summary Button */}
      {shouldShowOTButton(a) && (
        <Button
          onClick={() => handleViewOTSummary(a)}
          className="bg-blue-500 hover:bg-blue-600 text-white text-xs py-1 h-7"
        >
          <Clock className="w-3 h-3 mr-1" />
          {Math.floor(a.ot / 60)}h
        </Button>
      )}

      {/* Approval/Rejection Buttons */}
      {!READ_ONLY_MANAGERS.includes(user?.employeeId) && (
        <>
          {((user?.loginType === 'HOD' && a.employeeId !== user.employeeId && a.laApproval === 'Pending') ||
            (user?.loginType === 'Employee' && employees.some(emp => emp.employeeId === a.employeeId) && a.employeeId !== user.employeeId && a.laApproval === 'Pending') ||
            (user?.loginType === 'CEO' && a.laApproval === 'Pending')) && (
            <>
              <Button onClick={() => handleApproveClick(a)} className="bg-green-600 hover:bg-green-700 text-white text-xs py-1 h-7">
                Approve
              </Button>
              <Button onClick={() => handleRejectClick(a)} className="bg-red-600 hover:bg-red-700 text-white text-xs py-1 h-7">
                Reject
              </Button>
            </>
          )}

          {(user?.loginType === 'HOD' || user?.loginType === 'Admin' || user?.loginType === 'Employee' || user?.loginType === 'CEO') &&
            (a.laApproval === 'Allowed' || a.laApproval === 'Denied' || a.laApproval === 'Pending') && (
              <Button onClick={() => handleDetailsClick(a)} className="bg-blue-500 hover:bg-blue-600 text-white text-xs py-1 h-7">
                Details
              </Button>
            )}
        </>
      )}

      {/* ✅ APOLOGIZE BUTTON - MOVED OUTSIDE READ_ONLY_MANAGERS CHECK */}
      {['Employee', 'HOD'].includes(user?.loginType) &&
        a.employeeId === user?.employeeId &&
        a.timeIn &&
        isLateArrivalEligibleForShift(a.timeIn, a.logDate, a.currentShift) &&
        isApologyEligibleStatus(a.status) &&
        (apologyCounts[a.employeeId]?.count || 0) < 3 && (
          <Button
            onClick={() => handleApologizeClick(a)}
            className="bg-yellow-500 hover:bg-yellow-600 text-white text-xs py-1 h-7"
            title={`Apologize for late arrival (${apologyCounts[a.employeeId]?.count || 0}/3 used)`}
          >
            Apologize
          </Button>
        )}
    </div>
  </TableCell>
)}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              </CardContent>
              </Card>
            </div>
          
            {/* Footer Actions */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mt-4">
              <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
                <Button
                  onClick={handleDownload}
                  className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white"
                >
                  Download Excel
                </Button>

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
              </div>
            </div>
     </>
        )}

        {/* Dialog Components */}
        <Dialog open={apologizeOpen} onOpenChange={setApologizeOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Submit Late Arrival Reason</DialogTitle>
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
            </div>
            <DialogFooter>
              <Button onClick={() => setApprovalOpen(false)} className="mr-2">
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
              <DialogTitle>Reject Late Arrival</DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <Label htmlFor="rejectionReason">Reason for Rejection (Required)</Label>
              <Input
                id="rejectionReason"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Enter reason for rejection"
                className="mt-1"
              />
            </div>
            <DialogFooter>
              <Button onClick={() => setRejectionOpen(false)} className="mr-2">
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

     
<SmartManualEntryDialog
  open={!!selectedRecordForPunch}
  onClose={() => setSelectedRecordForPunch(null)}
  onSubmit={handleManualEntrySubmit}
  loading={loading}
  prefilledData={selectedRecordForPunch}
/>

<OTSummaryDialog
  open={otSummaryOpen}
  onClose={() => setOtSummaryOpen(false)}
  employeeId={selectedEmployeeForOT?.employeeId}
  employeeName={selectedEmployeeForOT?.name}
  currentMonth={selectedEmployeeForOT?.month}
/>

<SmartManualEntryDialog
  open={isEditDialogOpen}
  onClose={() => {
    setIsEditDialogOpen(false);
    setSelectedRecordForEdit(null);
  }}
  onSubmit={handleEditPunch}
  loading={loading}
  prefilledData={selectedRecordForEdit}
  isEditMode={true} // ✅ Enable edit mode
/>


   <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Late Arrival Details</DialogTitle>
    </DialogHeader>
    <div className="py-4 space-y-4">
      <div>
        <Label className="font-semibold text-gray-900">Employee Reason</Label>
        <p className="mt-1 text-gray-700 bg-gray-50 p-3 rounded-md border border-gray-200">
          {selectedRecord?.laReason || "No reason provided"}
        </p>
      </div>
      <div>
        <Label className="font-semibold text-gray-900">Manager Response</Label>
        <p className="mt-1 text-gray-700 bg-gray-50 p-3 rounded-md border border-gray-200">
          {selectedRecord?.approvalReason || selectedRecord?.rejectionReason || "No response yet"}
        </p>
      </div>
      
      {/* ✅ ADD STATUS INFO */}
      <div>
        <Label className="font-semibold text-gray-900">Status</Label>
        <div className="mt-1">
          <StatusBadge status={selectedRecord?.laApproval || 'Pending'} />
        </div>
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
        </>
        )}
      </div>
    </ContentLayout>
  );
}

export default Attendance;

