import React, { useState, useEffect, useContext } from 'react';
import { Card, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Input } from '../components/ui/input';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import ContentLayout from './ContentLayout';
import * as XLSX from 'xlsx';
import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import '../App.css';

function ShiftManagement() {
  const { user } = useContext(AuthContext);
  const [employees, setEmployees] = useState([]);
  const [shifts, setShifts] = useState([
    { id: 'General (09:00-17:30)', name: 'General', startTime: '09:00', endTime: '17:30' },
    { id: 'Shift A (06:00-14:30)', name: 'Shift A', startTime: '06:00', endTime: '14:30' },
    { id: 'Shift B (14:00-22:30)', name: 'Shift B', startTime: '14:00', endTime: '22:30' },
    { id: 'Shift C (22:00-06:30)', name: 'Shift C', startTime: '22:00', endTime: '06:30' },
  ]);
  const [form, setForm] = useState({ shiftId: '', name: '', startTime: '', endTime: '' });
  const [submitting, setSubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showAllocationModal, setShowAllocationModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showViewAllocationModal, setShowViewAllocationModal] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [allocations, setAllocations] = useState([]);
  const [viewAllocations, setViewAllocations] = useState([]);
  const [todayShifts, setTodayShifts] = useState([]);
  const [editMode, setEditMode] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [todaySearchTerm, setTodaySearchTerm] = useState(''); // For Today's Shifts search
  const filteredEmployees = employees.filter((emp) =>
    emp.name.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const filteredViewAllocations = viewAllocations.filter((alloc) =>
    alloc.name.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const filteredTodayShifts = todayShifts.filter((shift) =>
    shift.name.toLowerCase().includes(todaySearchTerm.toLowerCase())
  );
  const currentDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).replace(/(\d+)\/(\d+)\/(\d+)/, '$1-$2-$3'); // Format to DD-MM-YYYY


const [showUpcomingShiftsModal, setShowUpcomingShiftsModal] = useState(false);
const [upcomingShiftsData, setUpcomingShiftsData] = useState([]);
const [selectedEmployeeForUpcoming, setSelectedEmployeeForUpcoming] = useState(null);
// Add these new states near your other useState declarations
const [showConflictModal, setShowConflictModal] = useState(false);
const [conflictData, setConflictData] = useState(null);
const [pendingAllocation, setPendingAllocation] = useState(null);
  
  const getCalendarDates = () => {
    const dates = [];
    if (form.dateOut) {
      const from = new Date(form.dateOut);
      dates.push(from);
      if (form.dateIn) {
        const to = new Date(form.dateIn);
        let current = new Date(from);
        while (current <= to) {
          dates.push(new Date(current));
          current.setDate(current.getDate() + 1);
        }
      }
    }
    return dates;
  };

  // Calendar-related logic from ODForm.jsx
  const isHoliday = (date) => {
    const holidayList = [
      { month: 0, day: 26 },  // Republic Day
      { month: 2, day: 4 },  // Holi
      { month: 7, day: 15 },  // Independence Day
      { month: 9, day: 2 },   // Gandhi Jayanti
      { month: 10, day: 7 },  // Diwali
      { month: 10, day: 9 },  // Vishwakarma Day
      { month: 10, day: 24 },  // Guru Nanak Jayanti
    ];

    return (
      holidayList.some(h => date.getDate() === h.day && date.getMonth() === h.month) ||
      date.getDay() === 0
    );
  };

  const restrictedHolidayList = [
    { label: "Raksha Bandhan", date: new Date(2025, 7, 9) },
    { label: "Janmashtami", date: new Date(2025, 7, 16) },
    { label: "Karva Chauth", date: new Date(2025, 9, 9) },
    { label: "Christmas", date: new Date(2025, 11, 25) },
  ];

  const isRestrictedHoliday = (date) => {
    return restrictedHolidayList.some(
      (rh) => rh.date.toDateString() === date.toDateString()
    );
  };

  const tileClassName = ({ date, view }) => {
    if (view === "month") {
      const classes = [];
      if (isHoliday(date)) classes.push("bg-red-200");
      if (isRestrictedHoliday(date)) classes.push("restricted-holiday");
      if (date.getDay() === 0) classes.push("sun");
      if (getCalendarDates().some(d => d.toDateString() === date.toDateString())) {
        classes.push("bg-blue-200");
      }
      return classes.join(" ");
    }
    return "";
  };

  const fetchUpcomingShifts = async (employeeId) => {
  try {
    const res = await api.get(`/employees/${employeeId}/upcoming-shifts`);
    return res.data || [];
  } catch (err) {
    console.error('Error fetching upcoming shifts:', err);
    return [];
  }
};

const handleViewUpcomingShifts = async (employee) => {
  setSelectedEmployeeForUpcoming(employee);
  const upcoming = await fetchUpcomingShifts(employee._id);
  setUpcomingShiftsData(upcoming);
  setShowUpcomingShiftsModal(true);
};

const handleDeleteUpcomingShift = async (employeeId, shiftId) => {
  if (!window.confirm('Are you sure you want to delete this upcoming shift?')) return;
  
  try {
    await api.delete(`/employees/${employeeId}/upcoming-shifts/${shiftId}`);
    alert('Upcoming shift deleted successfully');
    
    // Refresh upcoming shifts
    const upcoming = await fetchUpcomingShifts(employeeId);
    setUpcomingShiftsData(upcoming);
    
    // Refresh allocations
    const allAllocations = await fetchAllShiftAllocations();
    setViewAllocations(allAllocations);
  } catch (err) {
    console.error('Error deleting upcoming shift:', err);
    alert('Error deleting upcoming shift: ' + (err.response?.data?.message || err.message));
  }
};


  // Function to format dates to DD/MM/YYYY
  const formatDate = (dateStr) => {
    if (!dateStr || dateStr === '-') return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  };

 // Replace getMinDate function
const getMinDate = () => {
  // Minimum date is today (no past dates allowed)
  return new Date().toISOString().split('T')[0];
};

useEffect(() => {
  const fetchEmployees = async () => {
    setLoading(true);
    try {
      let allEmployees = [];
      
      // Fetch current user's details to get their employeeId
      const currentUserRes = await api.get(`/employees/${user.id}`);
      const currentUser = currentUserRes.data;
      
      if (user?.loginType === 'HOD' && Array.isArray(user?.department) && user.department.length > 0) {
        // HOD logic (existing)
        for (const dep of user.department) {
          const depId = typeof dep === 'object' ? dep._id : dep;
          if (depId) {
            const res = await api.get(`/employees/by-department/${depId}`);
            if (Array.isArray(res.data)) {
              allEmployees = [...allEmployees, ...res.data];
            }
          }
        }
        // Remove duplicates
        allEmployees = Array.from(new Map(allEmployees.map(emp => [emp._id, emp])).values());
      } 
      else if (user?.loginType === 'Employee') {
        // Check if this employee is a manager (has managerId field populated)
        const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001', '23001', '23008', '24001'];
        
        if (managerialIds.includes(currentUser.employeeId)) {
          // Fetch employees managed by this manager
          const res = await api.get(`/employees/managed-by/${currentUser.employeeId}`);
          allEmployees = Array.isArray(res.data) ? res.data : [];
          console.log(`✅ Manager ${currentUser.employeeId} fetched ${allEmployees.length} subordinates`);
        } else {
          // Regular employee - no access to shift management
          alert('You do not have permission to manage shifts');
          setLoading(false);
          return;
        }
      }
      else {
        // Admin/CEO logic (existing)
        const res = await api.get('/employees');
        allEmployees = Array.isArray(res.data) ? res.data : [];
      }
      
      const filtered = allEmployees.filter((emp) => emp.employeeId !== user?.employeeId);
      setEmployees(filtered);
      const enriched = await fetchShiftDetails(filtered);
      fetchTodayShifts(enriched);
      const allAllocations = await fetchAllShiftAllocations();
      setViewAllocations(allAllocations);
    } catch (err) {
      console.error('❌ Error fetching employees:', err?.response?.data || err.message);
      alert('Failed to load employees: ' + (err?.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  };

  if (user) {
    fetchEmployees();
  }
}, [user]);


// Initialize allocations when employees change
  useEffect(() => {
    if (employees.length > 0) {
      const initialAllocations = employees.map(emp => {
        const existing = allocations.find(a => a._id === emp._id);
        if (existing) return existing;
        
        return {
          _id: emp._id,
          name: emp.name,
          assignedShift: emp.shift || '',
          effectiveFrom: new Date().toISOString().split('T')[0],
          noOfDays: 0,
          validUpto: null,
          upcomingShiftsCount: emp.upcomingShiftsCount || 0
        };
      });
      setAllocations(initialAllocations);
    }
  }, [employees]);

  const fetchTodayShifts = (empList) => {
    const today = new Date().toISOString().split('T')[0];
    const shiftsToday = empList
      .filter(
        (emp) =>
          emp.shift &&
          new Date(emp.shiftEffectiveFrom) <= new Date(today) &&
          (!emp.shiftValidUpto || new Date(emp.shiftValidUpto) >= new Date(today))
      )
      .map((emp) => ({
        name: emp.name,
        employeeId: emp.employeeId,
        shift: emp.shift,
      }));
    setTodayShifts(shiftsToday);
  };

const fetchShiftDetails = async (employeeList) => {
  const updatedAllocations = await Promise.all(
    employeeList.map(async (emp) => {
      try {
        const shiftData = await api.get(`/employees/${emp._id}/shift`);
        const upcomingShifts = await fetchUpcomingShifts(emp._id); // ✅ Add this
        
        return {
          ...emp,
          shift: shiftData.data.shift || '',
          shiftEffectiveFrom: shiftData.data.effectiveFrom || new Date().toISOString().split('T')[0],
          shiftValidUpto: shiftData.data.validUpto || null,
          upcomingShiftsCount: upcomingShifts.length // ✅ Add this
        };
      } catch (err) {
        console.error(`Error fetching shift for employee ${emp._id}:`, err);
        return {
          ...emp,
          shift: '',
          shiftEffectiveFrom: new Date().toISOString().split('T')[0],
          shiftValidUpto: null,
          upcomingShiftsCount: 0 // ✅ Add this
        };
      }
    })
  );
  setAllocations(updatedAllocations);
  return updatedAllocations;
};
const fetchAllShiftAllocations = async () => {
  try {
    let allEmployees = [];
    
    // Fetch current user details
    const currentUserRes = await api.get(`/employees/${user.id}`);
    const currentUser = currentUserRes.data;
    
    if (user?.loginType === 'HOD' && Array.isArray(user?.department) && user.department.length > 0) {
      for (const dep of user.department) {
        const depId = typeof dep === 'object' ? dep._id : dep;
        if (depId) {
          const res = await api.get(`/employees/by-department/${depId}`);
          if (Array.isArray(res.data)) {
            allEmployees = [...allEmployees, ...res.data];
          }
        }
      }
      allEmployees = Array.from(new Map(allEmployees.map(emp => [emp._id, emp])).values());
    } 
    else if (user?.loginType === 'Employee') {
      // ✅ FIX: Fetch managed employees for this manager
      const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001', '23001', '23008', '24001'];
      
      if (managerialIds.includes(currentUser.employeeId)) {
        const res = await api.get(`/employees/managed-by/${currentUser.employeeId}`);
        allEmployees = Array.isArray(res.data) ? res.data : [];
        console.log(`✅ Manager ${currentUser.employeeId} fetched ${allEmployees.length} subordinates for allocations`);
      } else {
        return [];
      }
    }
    else {
      // Admin/CEO can access all employees
      const res = await api.get('/employees');
      allEmployees = Array.isArray(res.data) ? res.data : [];
    }
    
    const filteredEmployees = allEmployees.filter((emp) => emp.employeeId !== user?.employeeId);
    const allocations = await Promise.all(
      filteredEmployees.map(async (emp) => {
        try {
          const res = await api.get(`/employees/${emp._id}/shift`);
          const upcomingShifts = await fetchUpcomingShifts(emp._id);
          
          return {
            employeeId: emp.employeeId,
            name: emp.name,
            assignedShift: res.data.shift || 'Not Assigned',
            effectiveFrom: res.data.effectiveFrom
              ? new Date(res.data.effectiveFrom).toISOString().split('T')[0]
              : new Date().toISOString().split('T')[0],
            validUpto: res.data.validUpto
              ? new Date(res.data.validUpto).toISOString().split('T')[0]
              : '-',
            _id: emp._id,
            upcomingShiftsCount: upcomingShifts.length
          };
        } catch (err) {
          console.error(`Error fetching shift for ${emp.employeeId}:`, err);
          return {
            employeeId: emp.employeeId,
            name: emp.name,
            assignedShift: 'Not Assigned',
            effectiveFrom: new Date().toISOString().split('T')[0],
            validUpto: '-',
            _id: emp._id,
            upcomingShiftsCount: 0
          };
        }
      })
    );
    return allocations;
  } catch (err) {
    console.error('❌ Error fetching allocations:', err.message);
    alert('Failed to load shift allocations. See console for details.');
    return [];
  }
};

  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  };

  const validateShiftForm = () => {
    if (!form.name) return 'Shift name is required';
    if (!form.startTime) return 'Start time is required';
    if (!form.endTime) return 'End time is required';
    if (!/^\d{2}:\d{2}$/.test(form.startTime) || !/^\d{2}:\d{2}$/.test(form.endTime)) {
      return 'Times must be in HH:MM format';
    }
    return null;
  };

  const handleShiftSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateShiftForm();
    if (validationError) {
      alert(validationError);
      return;
    }
    setSubmitting(true);
    try {
      if (isEditing) {
        setShifts(shifts.map((shift) => (shift.id === form.shiftId ? { ...form, id: form.shiftId } : shift)));
        alert('Shift updated successfully');
      } else {
        const newShift = { ...form, id: `custom-${Date.now()}` };
        setShifts([...shifts, newShift]);
        alert('Shift created successfully');
      }
      setForm({ shiftId: '', name: '', startTime: '', endTime: '' });
      setIsEditing(false);
      setShowCreateModal(false);
    } catch (err) {
      console.error('Error processing shift:', err);
      alert('Error processing shift');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditShift = (shift) => {
    setForm({
      shiftId: shift.id,
      name: shift.name,
      startTime: shift.startTime,
      endTime: shift.endTime,
    });
    setIsEditing(true);
    setShowCreateModal(true);
  };

const handleAllocationSubmit = async (index) => {
  const allocation = allocations.find((a) => a._id === employees[index]._id);
  if (!allocation?.assignedShift || allocation.assignedShift === '') {
    alert('Please select a shift to assign');
    return;
  }

  const effectiveFrom = allocation.effectiveFrom && allocation.effectiveFrom !== '-'
    ? allocation.effectiveFrom.split('T')[0]
    : new Date().toISOString().split('T')[0];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const effectiveDate = new Date(effectiveFrom + 'T00:00:00.000Z');
  effectiveDate.setHours(0, 0, 0, 0);

  if (effectiveDate < today) {
    alert('Cannot allocate shifts for past dates');
    return;
  }

  if (effectiveDate.getTime() === today.getTime()) {
    const shiftTiming = allocation.assignedShift.match(/\((\d{2}:\d{2})-/);
    if (shiftTiming) {
      const [hours, minutes] = shiftTiming[1].split(':').map(Number);
      const shiftStartTime = new Date();
      shiftStartTime.setHours(hours, minutes, 0, 0);
      const now = new Date();
      
      if (now >= shiftStartTime) {
        alert('Cannot modify shift that has already started today. Please schedule for tomorrow or later.');
        return;
      }
    }
  }

  let validUpto = allocation.validUpto;
  if (!validUpto || validUpto === '-') {
    const days = parseInt(allocation.noOfDays) || 0;
    const validUptoDate = new Date(effectiveFrom + 'T00:00:00.000Z');
    validUptoDate.setUTCDate(validUptoDate.getUTCDate() + days);
    validUpto = validUptoDate.toISOString().split('T')[0];
  } else {
    validUpto = validUpto.split('T')[0];
  }

  if (new Date(validUpto + 'T00:00:00.000Z') < new Date(effectiveFrom + 'T00:00:00.000Z')) {
    alert('Valid Upto must be on or after Effective From date');
    return;
  }

  // ✅ NEW: Check for conflicts with upcoming shifts
  const employee = employees[index];
  if (employee.upcomingShiftsCount > 0 && effectiveDate > today) {
    // Fetch upcoming shifts to check for conflicts
    try {
      const upcomingShifts = await fetchUpcomingShifts(employee._id);
      
      const newEffective = new Date(effectiveFrom + 'T00:00:00.000Z');
      const newValidUpto = new Date(validUpto + 'T00:00:00.000Z');
      
      const conflicts = upcomingShifts.filter(us => {
        const usEffective = new Date(us.effectiveFrom);
        const usValidUpto = us.validUpto ? new Date(us.validUpto) : new Date('9999-12-31');
        
        // Check for overlap
        return !(newValidUpto < usEffective || newEffective > usValidUpto);
      });

      if (conflicts.length > 0) {
        // Show conflict modal
        setConflictData({
          employeeName: employee.name,
          conflicts: conflicts,
          newShift: allocation.assignedShift,
          newEffectiveFrom: effectiveFrom,
          newValidUpto: validUpto
        });
        setPendingAllocation({ allocation, effectiveFrom, validUpto });
        setShowConflictModal(true);
        return; // Stop here and wait for user decision
      }
    } catch (err) {
      console.error('Error checking conflicts:', err);
    }
  }

  // No conflicts, proceed normally
  await handleConfirmAllocation({ allocation, effectiveFrom, validUpto }, false);
};

// ✅ NEW: Separate function to handle the actual allocation
const handleConfirmAllocation = async (data, forceOverride) => {
  const { allocation, effectiveFrom, validUpto } = data;
  
  setSubmitting(true);
  try {
    await api.patch(`/employees/${allocation._id}/shift`, {
      shift: allocation.assignedShift,
      effectiveFrom,
      validUpto,
      force: forceOverride, // Use user's choice
      managerId: user?.employeeId
    });
    
    alert('Shift schedule allocated successfully');
    
    const enriched = await fetchShiftDetails(employees);
    fetchTodayShifts(enriched);
    const allAllocations = await fetchAllShiftAllocations();
    setViewAllocations(allAllocations);
    
    setAllocations(
      allocations.map((a) =>
        a._id === allocation._id ? { ...a, isSaved: true } : a
      )
    );
  } catch (err) {
    console.error('Error updating shift:', err.response?.data || err.message);
    alert('Error updating shift: ' + (err.response?.data?.message || err.message));
  } finally {
    setSubmitting(false);
  }
};


  const handleDownload = () => {
    const data = filteredTodayShifts.map((shift, index) => ({
      'S.No': index + 1,
      'General Shift': shift.shift === 'General (09:00-17:30)' ? shift.name : '',
      'Shift A': shift.shift === 'Shift A (06:00-14:30)' ? shift.name : '',
      'Shift B': shift.shift === 'Shift B (14:00-22:30)' ? shift.name : '',
      'Shift C': shift.shift === 'Shift C (22:00-06:30)' ? shift.name : '',
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TodayShifts');
    XLSX.writeFile(wb, 'today_shift_data.xlsx');
  };

  const handleEditAllocation = (allocation) => {
    setEditMode(allocation._id);
  };

const handleSaveEdit = async (allocation) => {
  const effectiveFrom = allocation.effectiveFrom && allocation.effectiveFrom !== '-'
    ? allocation.effectiveFrom.split('T')[0]
    : new Date().toISOString().split('T')[0];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const effectiveDate = new Date(effectiveFrom + 'T00:00:00.000Z');
  effectiveDate.setHours(0, 0, 0, 0);

  if (effectiveDate < today) {
    alert('Cannot allocate shifts for past dates');
    return;
  }

  if (effectiveDate.getTime() === today.getTime()) {
    const shiftTiming = allocation.assignedShift.match(/KATEX_INLINE_OPEN(\d{2}:\d{2})-/);
    if (shiftTiming) {
      const [hours, minutes] = shiftTiming[1].split(':').map(Number);
      const shiftStartTime = new Date();
      shiftStartTime.setHours(hours, minutes, 0, 0);
      const now = new Date();
      
      if (now >= shiftStartTime) {
        alert('Cannot modify shift that has already started today. Please schedule for tomorrow or later.');
        return;
      }
    }
  }

  let validUpto = allocation.validUpto;
  if (!validUpto || validUpto === '-') {
    const days = parseInt(allocation.noOfDays) || 0;
    const validUptoDate = new Date(effectiveFrom + 'T00:00:00.000Z');
    validUptoDate.setUTCDate(validUptoDate.getUTCDate() + days);
    validUpto = validUptoDate.toISOString().split('T')[0];
  } else {
    validUpto = validUpto.split('T')[0];
  }

  console.log(`📅 Saving edited allocation:`);
  console.log(`   Effective From: ${effectiveFrom}`);
  console.log(`   Valid Upto: ${validUpto}`);

  // ✅ FIXED: Allow same date for single-day shifts (>= instead of >)
  if (new Date(validUpto + 'T00:00:00.000Z') < new Date(effectiveFrom + 'T00:00:00.000Z')) {
    alert('Valid Upto must be on or after Effective From date');
    return;
  }

  try {
    await api.patch(`/employees/${allocation._id}/shift`, {
      shift: allocation.assignedShift,
      effectiveFrom,
      validUpto,
      force: true,
      managerId: user?.employeeId
    });
    
    setViewAllocations(
      viewAllocations.map((a) =>
        a._id === allocation._id ? { ...a, validUpto } : a
      )
    );
    
    alert('Shift schedule updated successfully');
    setEditMode(null);
    
    const allAllocations = await fetchAllShiftAllocations();
    setViewAllocations(allAllocations);
  } catch (err) {
    console.error('Error updating shift:', err.response?.data || err.message);
    alert('Error updating shift: ' + (err.response?.data?.message || err.message));
  }
};

 const handleChangeViewAllocation = (e, allocation) => {
    const { name, value } = e.target;
    setViewAllocations(
      viewAllocations.map((a) =>
        a._id === allocation._id ? { ...a, [name]: value } : a
      )
    );
  };

  const allShiftTypes = [
    'General (09:00-17:30)',
    'Shift A (06:00-14:30)',
    'Shift B (14:00-22:30)',
    'Shift C (22:00-06:30)'
  ];

  const activeShifts = allShiftTypes
    .map(shift => ({
      name: shift,
      count: filteredTodayShifts.filter(s => s.shift === shift).length
    }))
    .filter(shift => shift.count > 0)
    .sort((a, b) => b.count - a.count);

  const getShiftDetails = (shiftId) => {
    const shift = shifts.find(s => s.id === shiftId);
    return shift ? `${shift.name} (${shift.startTime} - ${shift.endTime})` : shiftId;
  };

  return (
    <ContentLayout title="Shift Manager">
      <div className="flex flex-col lg:flex-row gap-6 w-full max-w-[1600px] min-h-screen px-4 mx-auto">
        <div className="w-full">
          <Card className="shadow-lg border h-full flex flex-col">
            <CardContent className="p-6 h-full flex flex-col">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-xl font-bold text-red-800">Today's Shifts - {currentDate}</h3>
                <div className="space-x-2">
                  <Button
                    className="bg-purple-600 hover:bg-purple-700 text-white"
                    onClick={() => setShowViewAllocationModal(true)}
                  >
                    Manage Schedule
                  </Button>
                  <Button
                    className="bg-green-600 hover:bg-green-700 text-white"
                    onClick={handleDownload}
                  >
                    Download as XLSX
                  </Button>
                  <Button
                    className="bg-yellow-600 hover:bg-yellow-700 text-white"
                    onClick={() => setShowCreateModal(true)}
                  >
                    Shift Overview
                  </Button>
                </div>
              </div>
              <div className="mb-4">
                <Input
                  type="text"
                  placeholder="Search by employee name..."
                  value={todaySearchTerm}
                  onChange={(e) => setTodaySearchTerm(e.target.value)}
                  className="w-full max-w-xs"
                />
              </div>
              <div className="flex-1 overflow-y-auto">
                {loading ? (
                  <p>Loading...</p>
                ) : filteredTodayShifts.length === 0 ? (
                  <p>No shifts assigned for today.</p>
                ) : (
                  <table className="w-full text-sm text-left border border-blue-800 border-collapse table-auto">
                    <thead className="bg-gray-100">
                      <tr className="text-blue-800 bg-blue-50 text-base">
                        <th className="px-4 py-2 border border-gray-300">S.No</th>
                        {activeShifts.map((shift, index) => (
                          <th key={index} className="px-4 py-2 border border-gray-300">
                            {shift.name} ({shift.count})
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: Math.max(...activeShifts.map(s => s.count)) }).map((_, rowIndex) => (
                        <tr key={rowIndex}>
                          <td className="px-4 py-2 border border-gray-300">{rowIndex + 1}</td>
                          {activeShifts.map((shift, colIndex) => (
                            <td key={colIndex} className="px-4 py-2 border border-gray-300">
                              {filteredTodayShifts.filter(s => s.shift === shift.name)[rowIndex]?.name || ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={showAllocationModal} onOpenChange={setShowAllocationModal}>
        <DialogContent className="w-[95vw] h-[95vh] max-w-none">
          <DialogHeader>
            <DialogTitle>Shift Allocation</DialogTitle>
          </DialogHeader>
          <div className="mb-4">
            <Input
              type="text"
              placeholder="Search by name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full max-w-xs"
            />
          </div>
          <div className="overflow-x-auto h-[calc(95vh-120px)]">
            <table className="w-full text-sm text-left text-gray-500">
              <thead className="sticky top-0 bg-gray-100">
                <tr>
                   <th className="px-4 py-2">Action</th>
                  <th className="px-4 py-2">Employee ID</th>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Assigned Shift</th>
                  <th className="px-4 py-2">Effective From</th>
                  <th className="px-4 py-2">No. of Days</th>
                  <th className="px-4 py-2">Valid Upto</th>
                  <th className="px-4 py-2 min-w-[120px]">Upcoming Shifts</th>
                 
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp, index) => {
                  const allocation = allocations.find((a) => a._id === emp._id) || {
                    _id: emp._id,
                    name: emp.name,
                    assignedShift: emp.shift || '',
                    effectiveFrom: new Date().toISOString().split('T')[0],
                    noOfDays: 0,
                  };
                  if (!allocations.find((a) => a._id === emp._id)) {
                    setAllocations([...allocations, allocation]);
                  }
                  return (
                    <tr key={emp._id} className="border-b">
                         <td className="px-4 py-2">
                        <Button
                          onClick={() => handleAllocationSubmit(index)}
                          className="bg-green-600 hover:bg-green-700 text-white mr-2"
                          size="sm"
                          disabled={allocation.isSaved}
                        >
                          Save
                        </Button>
                      </td>
                      <td className="px-4 py-2">{emp.employeeId}</td>
                      <td className="px-4 py-2">{emp.name}</td>
                      <td className="px-4 py-2">
                        <Select
                          value={allocation.assignedShift}
                          onValueChange={(value) =>
                            setAllocations(
                              allocations.map((a) =>
                                a._id === emp._id ? { ...a, assignedShift: value } : a
                              )
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select Shift">
                              {allocation.assignedShift
                                ? getShiftDetails(allocation.assignedShift)
                                : 'Select Shift'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {shifts.map((shift) => (
                              <SelectItem key={shift.id} value={shift.id}>
                                {shift.name} ({shift.startTime} - {shift.endTime})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-4 py-2">
                        <Input
                          type="date"
                          value={
                            allocation.effectiveFrom && allocation.effectiveFrom !== '-'
                              ? allocation.effectiveFrom
                              : new Date().toISOString().split('T')[0]
                          }
                          onChange={(e) =>
                            setAllocations(
                              allocations.map((a) =>
                                a._id === emp._id ? { ...a, effectiveFrom: e.target.value } : a
                              )
                            )
                          }
                          min={getMinDate()}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <Input
                          type="number"
                          value={allocation.noOfDays}
                          onChange={(e) => {
                            const days = parseInt(e.target.value) || 0;
                            const effectiveFrom = new Date(
                              allocation.effectiveFrom && allocation.effectiveFrom !== '-'
                                ? allocation.effectiveFrom
                                : new Date().toISOString().split('T')[0]
                            );
                            const validUpto = new Date(effectiveFrom);
                            validUpto.setDate(effectiveFrom.getDate() + days);
                            setAllocations(
                              allocations.map((a) =>
                                a._id === emp._id
                                  ? { ...a, noOfDays: days, validUpto: validUpto.toISOString().split('T')[0] }
                                  : a
                              )
                            );
                          }}
                          min="0"
                        />
                      </td>
                      <td className="px-4 py-2">
                        {allocation.validUpto ? formatDate(allocation.validUpto) : '-'}
                      </td>
                      <td className="px-4 py-2 min-w-[120px]">
  <Button
    onClick={() => handleViewUpcomingShifts(allocation)}
    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
    size="sm"
  >
    View ({allocation.upcomingShiftsCount || 0})
  </Button>
</td>
                   
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            {/* <Button
              type="button"
              onClick={() => setShowAllocationModal(false)}
              className="bg-gray-600 hover:bg-gray-700 text-white"
            >
              Close
            </Button> */}
          </DialogFooter>
        </DialogContent>
      </Dialog>


 <Dialog open={showViewAllocationModal} onOpenChange={setShowViewAllocationModal}>
  <DialogContent className="w-[100vw] max-w-[1700px] h-[102vh] p-0 overflow-hidden flex flex-col">
    <DialogHeader className="p-6 pb-4">
      <div className="flex justify-between items-center">
        <DialogTitle className="text-red-800"><span className="text-xl"> Manage Shift Schedule</span></DialogTitle>
        <Button
          onClick={() => setShowCalendar(!showCalendar)}
          className="bg-red-50 hover:bg-red-100 text-red-800 font-lg !mr-16 border border-red-800"
        >
          {showCalendar ? 'Hide Calendar' : "Refer Calendar"}
        </Button>
      </div>
    </DialogHeader>
    <div className="flex-1 flex overflow-hidden">
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-6 mb-4">
          <Input
            type="text"
            placeholder="Search by name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full max-w-xs"
          />
        </div>
        <div className="flex-1 overflow-y-auto px-6">
          <div className="min-w-[900px] overflow-x-auto">
            <table className="w-full text-sm text-left text-black table-auto">
              <thead className="sticky top-0 bg-blue-50 text-blue-900 z-10">
                <tr>
                   <th className="px-4 py-2 min-w-[100px]">Action</th>
                  <th className="px-4 py-2 min-w-[100px]">Employee ID</th>
                  <th className="px-4 py-2 min-w-[150px]">Name</th>
                  <th className="px-4 py-2 min-w-[200px]">Assigned Shift</th>
                  <th className="px-4 py-2 min-w-[120px]">Effective From</th>
                  {editMode !== null && <th className="px-4 py-2 min-w-[100px]">No. of Days</th>}
                  <th className="px-4 py-2 min-w-[120px]">Valid Upto</th>
                  <th className="px-4 py-2 min-w-[140px]">Upcoming Shifts</th> {/* ✅ Add this */}
                 
                </tr>
              </thead>
              <tbody>
                {filteredViewAllocations.map((allocation, index) => (
                  <tr key={index} className="border-b">
                      <td className="px-4 py-2 min-w-[100px]">
                      {editMode === allocation._id ? (
                        <div className="flex space-x-2">
                          <Button
                            onClick={() => handleSaveEdit(allocation)}
                            className="bg-green-600 hover:bg-green-700 text-white mr-2"
                            size="sm"
                          >
                            Save
                          </Button>
                          <Button
                            onClick={() => {
                              setEditMode(null);
                              setViewAllocations(prev =>
                                prev.map(a =>
                                  a._id === allocation._id ? { ...a, noOfDays: a.noOfDays || '' } : a
                                )
                              );
                            }}
                            className="bg-red-600 hover:bg-red-700 text-white"
                            size="sm"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          onClick={() => handleEditAllocation(allocation)}
                          className="bg-blue-700 hover:bg-blue-600 text-white"
                          size="sm"
                        >
                          Edit
                        </Button>
                      )}
                    </td>
                    <td className="px-4 py-2">{allocation.employeeId}</td>
                    <td className="px-4 py-2">{allocation.name}</td>
                    <td className="px-4 py-2 min-w-[200px] max-w-[200px] overflow-hidden">
                      {editMode === allocation._id ? (
                        <Select
                          value={allocation.assignedShift}
                          onValueChange={(value) =>
                            setViewAllocations(
                              viewAllocations.map((a) =>
                                a._id === allocation._id ? { ...a, assignedShift: value } : a
                              )
                            )
                          }
                        >
                          <SelectTrigger className="w-full truncate">
                            <SelectValue placeholder="Select Shift">
                              {allocation.assignedShift
                                ? getShiftDetails(allocation.assignedShift)
                                : 'Select Shift'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {shifts.map((shift) => (
                              <SelectItem key={shift.id} value={shift.id}>
                                {shift.name} ({shift.startTime} - {shift.endTime})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="truncate">{getShiftDetails(allocation.assignedShift)}</span>
                      )}
                    </td>
                    <td className="px-4 py-2 min-w-[120px]">
                      {editMode === allocation._id ? (
                        <Input
                          type="date"
                          value={
                            allocation.effectiveFrom && allocation.effectiveFrom !== '-'
                              ? allocation.effectiveFrom
                              : new Date().toISOString().split('T')[0]
                          }
                          onChange={(e) => handleChangeViewAllocation(e, allocation)}
                          name="effectiveFrom"
                          min={getMinDate()}
                          className="w-full"
                        />
                      ) : (
                        formatDate(allocation.effectiveFrom)
                      )}
                    </td>
                    {editMode !== null && (
                      <td className="px-4 py-2 min-w-[100px]">
                        {editMode === allocation._id ? (
                          <Input
                            type="number"
                            min="0"
                            value={allocation.noOfDays || ''}
                            placeholder="Specify days for schedule"
                            onChange={(e) => {
                              const days = parseInt(e.target.value) || 0;
                              const effectiveFrom = new Date(
                                allocation.effectiveFrom && allocation.effectiveFrom !== '-'
                                  ? allocation.effectiveFrom
                                  : new Date().toISOString().split('T')[0]
                              );
                              const validUpto = new Date(effectiveFrom);
                              validUpto.setDate(effectiveFrom.getDate() + days);
                              setViewAllocations(
                                viewAllocations.map((a) =>
                                  a._id === allocation._id
                                    ? {
                                        ...a,
                                        noOfDays: days,
                                        validUpto: validUpto.toISOString().split('T')[0],
                                      }
                                    : a
                                )
                              );
                            }}
                            className="w-full pl-2"
                          />
                        ) : (
                          '-'
                        )}
                      </td>
                    )}
                    <td className="px-4 py-2 min-w-[120px]">
                      {editMode === allocation._id ? (
                        <Input
                          type="date"
                          value={
                            allocation.validUpto && allocation.validUpto !== '-'
                              ? allocation.validUpto
                              : new Date().toISOString().split('T')[0]
                          }
                          onChange={(e) => handleChangeViewAllocation(e, allocation)}
                          name="validUpto"
                          className="w-full"
                        />
                      ) : (
                        formatDate(allocation.validUpto)
                      )}
                    </td>
                    {/* ✅ Add this cell */}
                    <td className="px-4 py-2 min-w-[140px]">
                      <Button
                        onClick={() => handleViewUpcomingShifts(allocation)}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs w-full"
                        size="sm"
                      >
                        View ({allocation.upcomingShiftsCount || 0})
                      </Button>
                    </td>
                  
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {/* Calendar Side Panel */}
      {showCalendar && (
        <div className="w-[360px] bg-gray-50 p-6 shadow-xl border-l border-gray-200 flex-shrink-0 overflow-y-auto">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-semibold text-green-700">Calendar</h3>
          </div>
          <Calendar
            tileClassName={tileClassName}
            minDate={new Date()}
          />
          <div className="mt-4 space-y-1 text-sm text-gray-700">
            <p>
              <span className="inline-block w-4 h-4 bg-red-200 border border-red-400 mr-2"></span> Yearly Holiday (YH)
            </p>
            <p>
              <span className="inline-block w-4 h-4 bg-purple-200 border border-purple-400 mr-2"></span> Restricted Holiday (RH)
            </p>
          </div>
        </div>
      )}
    </div>
    <DialogFooter className="p-6 pt-4">
      {/* Optional Close button */}
    </DialogFooter>
  </DialogContent>
</Dialog>

      <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{isEditing ? 'Edit Shift' : 'Create New Shift'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleShiftSubmit} className="space-y-4">
            <div>
              <Input
                id="name"
                name="name"
                type="text"
                value={form.name}
                onChange={handleFormChange}
                placeholder="e.g., Night Shift"
                required
              />
            </div>
            <div>
              <Input
                id="startTime"
                name="startTime"
                type="time"
                value={form.startTime}
                onChange={handleFormChange}
                required
              />
            </div>
            <div>
              <Input
                id="endTime"
                name="endTime"
                type="time"
                value={form.endTime}
                onChange={handleFormChange}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="bg-gray-600 hover:bg-gray-700 text-white mr-2"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                {submitting ? 'Saving...' : isEditing ? 'Update Shift' : 'Create Shift'}
              </Button>
            </DialogFooter>
          </form>
          {!isEditing && (
            <div className="mt-4 overflow-y-auto max-h-60">
              {shifts.map((shift) => (
                <div key={shift.id} className="flex justify-between items-center p-2 bg-gray-50 rounded-lg mb-2">
                  <span className="text-sm">
                    {shift.name} ({shift.startTime} - {shift.endTime})
                  </span>
                  <Button
                    onClick={() => handleEditShift(shift)}
                    className="bg-yellow-600 hover:bg-yellow-700 text-white text-sm px-2 py-1"
                    size="sm"
                  >
                    Edit
                  </Button>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

{/* Upcoming Shifts Modal */}
<Dialog open={showUpcomingShiftsModal} onOpenChange={setShowUpcomingShiftsModal}>
  <DialogContent className="w-[90vw] max-w-[1200px] h-[80vh] flex flex-col">
    <DialogHeader>
      <DialogTitle className="text-xl text-blue-800">
        Upcoming Shift Schedule - {selectedEmployeeForUpcoming?.name} ({selectedEmployeeForUpcoming?.employeeId})
      </DialogTitle>
    </DialogHeader>
    <div className="flex-1 overflow-y-auto">
      {upcomingShiftsData.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          No upcoming shifts scheduled
        </div>
      ) : (
        <table className="w-full text-sm text-left border border-collapse">
          <thead className="sticky top-0 bg-blue-50 text-blue-900">
            <tr>
              <th className="px-4 py-2 border">S.No</th>
              <th className="px-4 py-2 border">Shift</th>
              <th className="px-4 py-2 border">Effective From</th>
              <th className="px-4 py-2 border">Valid Upto</th>
              <th className="px-4 py-2 border">Created At</th>
           
              <th className="px-4 py-2 border">Action</th>
            </tr>
          </thead>
          <tbody>
            {upcomingShiftsData.map((us, index) => (
              <tr key={us._id} className="border-b hover:bg-gray-50">
                <td className="px-4 py-2 border">{index + 1}</td>
                <td className="px-4 py-2 border font-semibold">{getShiftDetails(us.shift)}</td>
                <td className="px-4 py-2 border">{formatDate(us.effectiveFrom)}</td>
                <td className="px-4 py-2 border">{us.validUpto ? formatDate(us.validUpto) : 'Ongoing'}</td>
                <td className="px-4 py-2 border">{formatDate(us.createdAt)}</td>
           
                <td className="px-4 py-2 border">
                  <Button
                    onClick={() => handleDeleteUpcomingShift(selectedEmployeeForUpcoming._id, us._id)}
                    className="bg-red-600 hover:bg-red-700 text-white"
                    size="sm"
                  >
                    Delete
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
    <DialogFooter>
      <Button
        onClick={() => setShowUpcomingShiftsModal(false)}
        className="bg-gray-600 hover:bg-gray-700 text-white"
      >
        Close
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
{/* Conflict Resolution Modal */}
<Dialog open={showConflictModal} onOpenChange={setShowConflictModal}>
  <DialogContent className="max-w-2xl">
    <DialogHeader>
      <DialogTitle className="text-red-800">⚠️ Schedule Conflict Detected</DialogTitle>
    </DialogHeader>
    <div className="space-y-4">
      <p className="text-sm text-gray-700">
        There are existing shift schedules that overlap with your new allocation for{' '}
        <strong>{conflictData?.employeeName}</strong>:
      </p>
      
      {conflictData?.conflicts && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 max-h-60 overflow-y-auto">
          <h4 className="font-semibold text-sm mb-2">Conflicting Schedules:</h4>
          <ul className="space-y-2">
            {conflictData.conflicts.map((conflict, idx) => (
              <li key={idx} className="text-sm">
                • <strong>{getShiftDetails(conflict.shift)}</strong>
                <br />
                <span className="text-xs text-gray-600 ml-4">
                  {formatDate(conflict.effectiveFrom)} to {conflict.validUpto ? formatDate(conflict.validUpto) : 'Ongoing'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h4 className="font-semibold text-sm mb-2">New Schedule:</h4>
        <p className="text-sm">
          <strong>{getShiftDetails(conflictData?.newShift)}</strong>
          <br />
          <span className="text-xs text-gray-600">
            {formatDate(conflictData?.newEffectiveFrom)} to {conflictData?.newValidUpto ? formatDate(conflictData.newValidUpto) : 'Ongoing'}
          </span>
        </p>
      </div>

      <div className="border-t pt-4">
        <p className="text-sm font-medium mb-2">How would you like to proceed?</p>
        <div className="space-y-2">
          <label className="flex items-start space-x-3 p-3 border rounded-lg cursor-pointer hover:bg-gray-50">
            <input
              type="radio"
              name="conflictResolution"
              value="override"
              defaultChecked
              className="mt-1"
            />
            <div>
              <div className="font-medium text-sm">Override All Conflicts</div>
              <div className="text-xs text-gray-600">
                Remove all conflicting schedules and apply the new one
              </div>
            </div>
          </label>
          
          <label className="flex items-start space-x-3 p-3 border rounded-lg cursor-pointer hover:bg-gray-50">
            <input
              type="radio"
              name="conflictResolution"
              value="cancel"
              className="mt-1"
            />
            <div>
              <div className="font-medium text-sm">Cancel New Schedule</div>
              <div className="text-xs text-gray-600">
                Keep existing schedules unchanged
              </div>
            </div>
          </label>
        </div>
      </div>
    </div>

    <DialogFooter>
      <Button
        onClick={() => {
          setShowConflictModal(false);
          setConflictData(null);
          setPendingAllocation(null);
        }}
        className="bg-gray-600 hover:bg-gray-700 text-white"
      >
        Cancel
      </Button>
      <Button
        onClick={() => {
          const resolution = document.querySelector('input[name="conflictResolution"]:checked')?.value;
          if (resolution === 'override' && pendingAllocation) {
            handleConfirmAllocation(pendingAllocation, true);
          }
          setShowConflictModal(false);
          setConflictData(null);
          setPendingAllocation(null);
        }}
        className="bg-blue-600 hover:bg-blue-700 text-white"
      >
        Proceed
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>

    </ContentLayout>
  );
}

export default ShiftManagement;