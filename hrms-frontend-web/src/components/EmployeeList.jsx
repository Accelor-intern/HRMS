import React, { useState, useEffect, useMemo, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { Skeleton } from '../components/ui/skeleton';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import ContentLayout from './ContentLayout';
import EmployeeDetails from './EmployeeDetails';
import EmployeeUpdateForm from './EmployeeUpdateForm';
import Pagination from './Pagination';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { Switch } from '../components/ui/switch'; // Assuming a Switch component is available or imported
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// Helper to normalize department field from any format to { _id, name }
const normalizeDepartment = (deptField, departmentsList = []) => {
  console.log('🔍 Normalizing department:', deptField, 'Type:', typeof deptField, 'IsArray:', Array.isArray(deptField));

  // Case 1: Already normalized object with _id and name
  if (deptField && typeof deptField === 'object' && !Array.isArray(deptField) && deptField._id && deptField.name) {
    console.log('✅ Case 1: Already normalized object');
    return deptField;
  }

  // Case 2: Array of objects (populated) - take first element
  if (Array.isArray(deptField) && deptField.length > 0) {
    const firstDept = deptField[0];
    
    // If first element is already an object with _id and name
    if (typeof firstDept === 'object' && firstDept._id && firstDept.name) {
      console.log('✅ Case 2a: Array of populated objects - taking first');
      return {
        _id: firstDept._id.toString(),
        name: firstDept.name
      };
    }
    
    // If first element is a string (ObjectId)
    if (typeof firstDept === 'string') {
      console.log('✅ Case 2b: Array of strings - matching first with list');
      const match = departmentsList.find(d => d._id === firstDept);
      return match || { _id: firstDept, name: 'Unknown' };
    }
  }

  // Case 3: Single string (ObjectId)
  if (typeof deptField === 'string') {
    console.log('✅ Case 3: String ObjectId - matching with list');
    const match = departmentsList.find(d => d._id === deptField);
    return match || { _id: deptField, name: 'Unknown' };
  }

  // Case 4: null or undefined
  console.log('⚠️ Case 4: Department is null/undefined');
  return null;
};

function EmployeeList() {
  console.log('EmployeeList component rendered');
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const initialFilters = useMemo(
    () => ({
      departmentId: user?.loginType === 'HOD' && user?.department ? user.department._id : 'all',
    }),
    [user]
  );
  const [employees, setEmployees] = useState([]);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState(initialFilters.departmentId);
  const [departments, setDepartments] = useState([]);
  const [selectedEmployeeForDetails, setSelectedEmployeeForDetails] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [loginType, setLoginType] = useState('');
  const [originalLoginType, setOriginalLoginType] = useState('');
  const [originalEmployees, setOriginalEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [shiftLoading, setShiftLoading] = useState({});
  const [tempShift, setTempShift] = useState({});
  const [emergencyLoading, setEmergencyLoading] = useState({}); // Track loading state for emergency toggle
  const departmentOrder = ['Admin', 'R&D', 'Production', 'AMETL'];
  const [showAllEmployees, setShowAllEmployees] = useState(false);

  // Inside EmployeeList component, BEFORE useEffect
const fetchData = async () => {
  setLoading(true);
  setError(null);

  try {
    // FETCH USER FIRST
    const userRes = await api.get('/auth/me').catch(err => {
      if (err.response?.status === 401 || err.response?.status === 403) {
        localStorage.removeItem('token');
        navigate('/login');
        throw new Error('not_authenticated');
      }
      throw new Error('Failed to fetch user details.');
    });
    const userLoginType = userRes.data.loginType || '';
    const userEmployeeId = userRes.data.employeeId || '';
    setLoginType(userLoginType);
    setOriginalLoginType(userLoginType); // 👈 Store for reset later
    console.log('User fetched:', userRes.data, 'Login Type:', userLoginType);

    // FETCH DEPARTMENTS
    let deptList = [];
    try {
      const deptRes = await api.get('/departments');
      deptList = deptRes.data.filter(dept => dept._id && dept.name?.trim() !== '');
      setDepartments(deptList);
    } catch (err) {
      console.error('Error fetching departments:', err);
    }

    // FETCH EMPLOYEES BASED ON ROLE
    let endpoint = '/employees';
    let params = {};

    const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001','23001','23008','24001'];
    const dualRoleCEOs = ['10001', '23005'];
    const isManager = managerialIds.includes(userEmployeeId);
    const isDualRoleCEO = dualRoleCEOs.includes(userEmployeeId);

    if (userLoginType === 'Employee' && isManager) {
      endpoint = '/employees/my-team';
    } else if (userLoginType === 'CEO' && isDualRoleCEO) {
      endpoint = '/employees/my-team';
    } else if (userLoginType === 'HOD') {
      endpoint = '/employees/department';
    } else if (userLoginType === 'Admin' || userLoginType === 'CEO') {
      params = { departmentId: departmentFilter === 'all' ? undefined : departmentFilter };
    } else {
      setError('Access denied: You do not have permission to view employee list');
      setEmployees([]);
      setLoading(false);
      return;
    }

    const empRes = await api.get(endpoint, { params }).catch(err => {
      if (err.response?.status === 401 || err.response?.status === 403) {
        localStorage.removeItem('token');
        navigate('/login');
        throw new Error('not_authenticated');
      }
      throw new Error('Failed to fetch employees.');
    });

    const storedStates = JSON.parse(localStorage.getItem('emergencyToggleStates') || '{}');
    const updatedEmployees = empRes.data.map(emp => {
      const normalizedDept = normalizeDepartment(emp.department, deptList);
      return {
        ...emp,
        department: normalizedDept,
        canApplyEmergencyLeave:
          storedStates[emp._id] !== undefined
            ? storedStates[emp._id]
            : emp.canApplyEmergencyLeave !== undefined
            ? emp.canApplyEmergencyLeave
            : false,
      };
    });

    setEmployees(updatedEmployees);
    setOriginalEmployees(updatedEmployees); // 👈 Store original team for reset

    if (userLoginType === 'HOD' && userRes.data?.department) {
      const hodDept = normalizeDepartment(userRes.data.department, deptList);
      if (hodDept?._id) {
        setDepartments([{ _id: hodDept._id, name: hodDept.name }]);
      }
    }

  } catch (err) {
    if (err.message !== 'not_authenticated') {
      setError(err.message);
    }
  } finally {
    setLoading(false);
  }
};

useEffect(() => {
  fetchData(); // ✅ Now using extracted function
}, [navigate, departmentFilter, user]);

const isCEO = user?.loginType === 'CEO';

const sortEmployeesForCEO = (list) => {
  return [...list].sort((a, b) => {
    const deptA = a.department?.name || '';
    const deptB = b.department?.name || '';
    const indexA = departmentOrder.indexOf(deptA);
    const indexB = departmentOrder.indexOf(deptB);
    return (indexA !== -1 ? indexA : Infinity) - (indexB !== -1 ? indexB : Infinity);
  });
};


const handleDownloadPDF = (data, byDepartment = false) => {
  if (!data || data.length === 0) {
    toast.error('No employees to export.');
    return;
  }

  const finalList = isCEO ? sortEmployeesForCEO(data) : data;

  if (byDepartment) {
    // Group by department
    const departmentsMap = {};
    finalList.forEach(emp => {
      const deptName = emp.department?.name || 'Unknown Department';
      if (!departmentsMap[deptName]) {
        departmentsMap[deptName] = [];
      }
      departmentsMap[deptName].push(emp);
    });

    const doc = new jsPDF();
    
    let startY = 20;
    Object.keys(departmentsMap).sort().forEach((deptName, index) => {
      if (index > 0) {
        doc.addPage();
        startY = 20;
      }
      
      doc.setFontSize(16);
      doc.text(`Employee List - ${deptName}`, 14, startY);
      
      const tableData = departmentsMap[deptName].map(emp => [
        emp.employeeId,
        emp.name,
        emp.designation || 'N/A',
      ]);

      autoTable(doc, {
        startY: startY + 10,
        head: [['Employee ID', 'Name', 'Designation']],
        body: tableData,
        theme: 'striped',
        styles: { fontSize: 11 },
      });
    });

    doc.save('employee_list_by_department.pdf');
  } else {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Employee List (Department-wise)', 14, 20);

    const tableData = finalList.map(emp => [
      emp.employeeId,
      emp.name,
      emp.department?.name || 'N/A',
      emp.designation || 'N/A',
    ]);

    autoTable(doc, {
      startY: 30,
      head: [['Employee ID', 'Name', 'Department', 'Designation']],
      body: tableData,
      theme: 'striped',
      styles: { fontSize: 11 },
    });

    doc.save('employee_list.pdf');
  }
};


  const filteredEmployees = useMemo(() => {
    let filtered = employees;
    if (search) {
      filtered = filtered.filter(emp =>
        emp.name.toLowerCase().includes(search.toLowerCase()) ||
        emp.employeeId.toLowerCase().includes(search.toLowerCase())
      );
    }
 if (loginType !== 'HOD' && departmentFilter && departmentFilter !== 'all') {
  filtered = filtered.filter(emp => {
    if (!emp.department || !emp.department._id) {
      console.log(`Employee ${emp.employeeId} has no department:`, emp.department);
      return false;
    }
    const matchesDepartment = emp.department._id.toString() === departmentFilter;
    if (!matchesDepartment) {
      console.log(`Employee ${emp.employeeId} does not match department ${departmentFilter}:`, emp.department);
    }
    return matchesDepartment;
  });
}
    console.log('Filtered employees:', filtered.map(emp => ({
      employeeId: emp.employeeId,
      name: emp.name,
      department: emp.department,
      shift: emp.shift,
      canApplyEmergencyLeave: emp.canApplyEmergencyLeave,
    })));
    return filtered;
  }, [employees, search, departmentFilter, loginType]);

  const paginatedEmployees = filteredEmployees.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

const handleDownloadXLSX = (data, byDepartment = false) => {
  if (!data || data.length === 0) {
    toast.error('No employees to export.');
    return;
  }

  const finalList = isCEO ? sortEmployeesForCEO(data) : data;

  if (byDepartment) {
    // Create workbook with separate sheets for each department
    const workbook = XLSX.utils.book_new();
    
    // Group by department
    const departmentsMap = {};
    finalList.forEach(emp => {
      const deptName = emp.department?.name || 'Unknown Department';
      if (!departmentsMap[deptName]) {
        departmentsMap[deptName] = [];
      }
      departmentsMap[deptName].push(emp);
    });

    // Create a sheet for each department
    Object.keys(departmentsMap).sort().forEach(deptName => {
      const worksheetData = departmentsMap[deptName].map(emp => ({
        'Employee ID': emp.employeeId,
        'Name': emp.name,
        'Designation': emp.designation || 'N/A',
        'Department': emp.department?.name || 'N/A',
      }));

      const worksheet = XLSX.utils.json_to_sheet(worksheetData);
      XLSX.utils.book_append_sheet(workbook, worksheet, deptName.substring(0, 31)); // Excel sheet name limit
    });

    XLSX.writeFile(workbook, 'employee_list_by_department.xlsx');
  } else {
    const worksheetData = finalList.map(emp => ({
      'Employee ID': emp.employeeId,
      'Name': emp.name,
      'Department': emp.department?.name || 'N/A',
      'Designation': emp.designation || 'N/A',
    }));

    const worksheet = XLSX.utils.json_to_sheet(worksheetData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Employees');

    XLSX.writeFile(workbook, 'employee_list.xlsx');
  }
};


  const TableCellComponent = ({ emp }) => {
    if (!canShowEmergencyToggle(emp)) return null;

    return (
      <div className="flex items-center space-x-2">
        <button
          onClick={() => handleEmergencyToggle(emp._id)}
          disabled={emergencyLoading[emp._id]}
          className={`px-3 py-1 rounded-full text-sm font-medium transition-colors duration-200 ${
            emp.canApplyEmergencyLeave
              ? 'bg-green-700 text-white hover:bg-green-800'
              : 'bg-red-700 text-white hover:bg-red-800'
          } disabled:opacity-50`}
        >
          {emergencyLoading[emp._id] ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : emp.canApplyEmergencyLeave ? 'Enabled' : 'Disabled'}
        </button>
      </div>
    );
  };
  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this employee?')) return;
    try {
      await api.delete(`/employees/${id}`);
      setEmployees(employees.filter(emp => emp._id !== id));
      toast.success('Employee deleted successfully');
    } catch (err) {
      console.error('Error deleting employee:', err.response?.data || err.message);
      setError('Failed to delete employee. Please try again.');
      toast.error(err.response?.data?.message || 'Failed to delete employee');
    }
  };
const handleViewDetails = async (employee) => {
  try {
    let fullEmployee = employee;
    if (loginType === 'HOD') {
      const response = await api.get(`/employees/${employee._id}`);
      fullEmployee = response.data;

      // 👇 Use global departments state (already loaded by fetchData)
      fullEmployee.department = normalizeDepartment(fullEmployee.department, departments);

      console.log('Full employee details fetched for HOD:', {
        employeeId: fullEmployee.employeeId,
        name: fullEmployee.name,
        department: fullEmployee.department,
        loginType: fullEmployee.loginType,
        shift: fullEmployee.shift,
      });
    }
    setSelectedEmployeeForDetails(fullEmployee);
    setShowDetails(true);
  } catch (err) {
    console.error('Error fetching full employee details:', err.response?.data || err.message);
    setError('Failed to load employee details. Please try again.');
    toast.error(err.response?.data?.message || 'Failed to load employee details');
  }
};

  const handleCloseDetailsModal = () => {
    setShowDetails(false);
    setSelectedEmployeeForDetails(null);
  };

  const handleUpdateSuccess = (updatedEmployee) => {
    console.log('handleUpdateSuccess called, updatedEmployee:', updatedEmployee);
    if (typeof updatedEmployee.department === 'string') {
      updatedEmployee.department = departments.find(d => d._id === updatedEmployee.department);
    }
    setEmployees((prevEmployees) =>
      prevEmployees.map(emp =>
        emp._id === updatedEmployee._id ? { ...emp, ...updatedEmployee } : emp
      )
    );
    toast.success('Employee updated successfully');
  };

  const handleEmployeeUpdate = (updatedEmployee) => {
    console.log('handleEmployeeUpdate called, updatedEmployee:', updatedEmployee);
    setEmployees((prevEmployees) =>
      prevEmployees.map(emp =>
        emp._id === updatedEmployee._id ? { ...emp, ...updatedEmployee } : emp
      )
    );
    setSelectedEmployeeForDetails(updatedEmployee);
  };

  const handleShiftChange = async (employeeId) => {
    const newShift = tempShift[employeeId] || 'Regular';
    if (!newShift || newShift === employees.find(emp => emp._id === employeeId)?.shift) return;

    setShiftLoading(prev => ({ ...prev, [employeeId]: true }));
    try {
      const response = await api.patch(`/employees/${employeeId}/shift`, { shift: newShift });

      setEmployees(prevEmployees =>
        prevEmployees.map(emp =>
          emp._id === employeeId ? { ...emp, shift: newShift } : emp
        )
      );
      if (selectedEmployeeForDetails?._id === employeeId) {
        setSelectedEmployeeForDetails(prev => ({ ...prev, shift: newShift }));
      }
      setTempShift(prev => ({ ...prev, [employeeId]: undefined }));
      toast.success(`Shift updated to ${newShift} for employee ${employeeId}`);
    } catch (err) {
      console.error('Error updating shift:', err.response?.data || err.message);
      toast.error(err.response?.data?.message || 'Failed to update shift');
      setTempShift(prev => ({ ...prev, [employeeId]: employees.find(emp => emp._id === employeeId)?.shift }));
    } finally {
      setShiftLoading(prev => ({ ...prev, [employeeId]: false }));
    }
  };

  const handleShiftSelect = (employeeId, value) => {
    setTempShift(prev => ({ ...prev, [employeeId]: value }));
  };

const handleEmergencyToggle = async (employeeId) => {
  const employee = employees.find(emp => emp._id === employeeId);
  if (!employee) return;

  setEmergencyLoading(prev => ({ ...prev, [employeeId]: true }));
  try {
    const response = await api.patch(`/employees/${employeeId}/emergency-leave-permission`);
    const newCanApply = response.data.canApplyEmergencyLeave;
    
    setEmployees(prevEmployees =>
      prevEmployees.map(emp =>
        emp._id === employeeId ? { ...emp, canApplyEmergencyLeave: newCanApply } : emp
      )
    );
    
    if (selectedEmployeeForDetails?._id === employeeId) {
      setSelectedEmployeeForDetails(prev => ({ ...prev, canApplyEmergencyLeave: newCanApply }));
    }

    // Update local storage
    const storedStates = JSON.parse(localStorage.getItem('emergencyToggleStates') || '{}');
    storedStates[employeeId] = newCanApply;
    localStorage.setItem('emergencyToggleStates', JSON.stringify(storedStates));
    
    toast.success(`Unplanned Leave permission ${newCanApply ? 'enabled' : 'disabled'} for ${employee.name}`);
  } catch (err) {
    console.error('Error toggling Emergency Leave permission:', err.response?.data || err.message);
    toast.error(err.response?.data?.message || 'Failed to update Unplanned Leave permission');
  } finally {
    setEmergencyLoading(prev => ({ ...prev, [employeeId]: false }));
  }
};

const canShowEmergencyToggle = (employee) => {
  if (!user || !employee) return false;

  const managerialIds = ['24004', '10001', '23005', '25012', '24024', '17001','23001','23008','24001'];
  const isManager = managerialIds.includes(user.employeeId);

  // Admin can see toggle for all employees
  if (user.loginType === 'Admin') return true;

  // CEO can toggle for all employees
  if (user.loginType === 'CEO') return true;

  // Manager (Employee with specific IDs) can see toggle for their subordinates
  if (user.loginType === 'Employee' && isManager) {
    return employee.managerId === user.employeeId;
  }

  // HOD can see toggle for employees in same department (including themselves)
  if (user.loginType === 'HOD') {
    const userDeptId = user.department?._id?.toString();
    const employeeDeptId = employee.department?._id?.toString();
    
    // Allow for self
    if (user._id?.toString() === employee._id?.toString()) return true;

    // Allow for employees in same department
    if (userDeptId && employeeDeptId && userDeptId === employeeDeptId) {
      return true;
    }
  }

  return false;
};


  const handleFilter = () => {
    setCurrentPage(1);
  };

  const fetchAllEmployees = async () => {
  if (!isCEO) return;
  
  try {
    setLoading(true);
    const response = await api.get('/employees');
    
    // Normalize departments
    const storedStates = JSON.parse(localStorage.getItem('emergencyToggleStates') || '{}');
    const updatedEmployees = response.data.map(emp => {
      const normalizedDept = normalizeDepartment(emp.department, departments);

      return {
        ...emp,
        department: normalizedDept,
        canApplyEmergencyLeave:
          storedStates[emp._id] !== undefined
            ? storedStates[emp._id]
            : emp.canApplyEmergencyLeave !== undefined
            ? emp.canApplyEmergencyLeave
            : false,
      };
    });

    setEmployees(updatedEmployees);
    console.log('✅ All employees fetched:', updatedEmployees.length);
  } catch (err) {
    console.error('Error fetching all employees:', err);
    setError('Failed to fetch all employees');
    toast.error('Failed to fetch all employees');
  } finally {
    setLoading(false);
  }
};

 const hodDepartmentName =
  loginType === 'HOD' && user?.department
    ? normalizeDepartment(user.department, departments)?.name || 'Unknown'
    : '';

  console.log('Rendering EmployeeList, loading:', loading, 'error:', error, 'employees:', employees.length);

  if (loading) {
    return (
      <ContentLayout title="Employee List">
        <div className="w-full max-w-6xl mx-auto">
          <div className="mb-6 flex flex-col md:flex-row gap-4">
            <Skeleton className="h-10 max-w-sm" />
            <Skeleton className="h-10 max-w-sm" />
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      </ContentLayout>
    );
  }

  if (error && employees.length === 0) {
    return (
      <ContentLayout title="Employee List">
        <div className="w-full max-w-6xl mx-auto">
          <p className="text-red-500">{error}</p>
        </div>
      </ContentLayout>
    );
  }

  try {
    return (
      <ContentLayout title="Employee List">
        <div className="w-full max-w-6xl mx-auto">
          {error && (
            <p className="text-yellow-500 mb-4">{error}</p>
          )}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mb-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
          >
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="search">Search</Label>
              <Input
                id="search"
                placeholder="Search by name or ID"
                value={search}
                onChange={(e) => {
                  console.log('Search input changed:', e.target.value);
                  setSearch(e.target.value);
                }}
                className="mt-1 border-gray-300 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            {isCEO && !showAllEmployees && (
  <div className="flex-1 min-w-[200px]">
    <Button
      onClick={() => {
        setShowAllEmployees(true);
        fetchAllEmployees();
      }}
      className="bg-blue-600 hover:bg-blue-700 text-white mt-6"
    >
      See All Employees
    </Button>
  </div>
)}

{isCEO && showAllEmployees && (
  <div className="flex-1 min-w-[200px]">
    <Button
      onClick={() => {
        setShowAllEmployees(false);
        fetchData(); // ✅ Refetches original team view
      }}
      className="bg-gray-600 hover:bg-gray-700 text-white mt-6"
    >
      Back to My Team
    </Button>
  </div>
)}
        
            <div className="flex gap-3 mt-6">
  <Button
    className="bg-gray-100 hover:bg-gray-200 text-black"
    onClick={() => handleDownloadXLSX(filteredEmployees)}
  >
    📊 Download XLSX
  </Button>

  <Button
    className="bg-gray-100 hover:bg-gray-200 text-black"
    onClick={() => handleDownloadPDF(filteredEmployees)}
  >
    📝 Download PDF
  </Button>
</div>

          </motion.div>
          {filteredEmployees.length === 0 ? (
            <div className="text-center py-8 bg-gray-100 rounded-lg">
              <p className="text-lg font-semibold text-gray-700">No employees found.</p>
              {departmentFilter !== 'all' && loginType !== 'HOD' && (
                <p className="text-sm text-gray-500 mt-2">
                  The selected department may not match any employees. Try selecting "All Departments".
                </p>
              )}
              {filteredEmployees.length === 0 && employees.length > 0 && departmentFilter === 'all' && (
                <p className="text-sm text-red-500 mt-2">
                  Warning: Some employees may not have a valid department assigned.
                </p>
              )}
            </div>
          ) : (
            <>
              <Table>
    <TableHeader>
  <TableRow>
    <TableHead>Employee ID</TableHead>
    <TableHead>Name</TableHead>
    <TableHead>Department</TableHead>
    <TableHead>
      {/* Special exception for employee 123456 - always show "Actions" */}
      {user?.employeeId === '123456' 
        ? 'Actions' 
        : (loginType === 'Employee' && ['24004', '10001', '23005', '25012', '24024', '17001','23001','23008','24001'].includes(user?.employeeId)) 
          ? 'Unplanned Leave Access' 
          : (loginType === 'HOD' || loginType === 'CEO' || loginType === 'Admin') 
            ? 'Unplanned Leave Access' 
            : 'Actions'}
    </TableHead>
  </TableRow>
</TableHeader>

<TableBody>
  {paginatedEmployees.map(emp => (
    <TableRow key={emp._id}>
      <TableCell>{emp.employeeId}</TableCell>
      <TableCell>{emp.name}</TableCell>
      <TableCell>{emp.department?.name || 'N/A'}</TableCell>
      
      <TableCell className="space-x-2">
        {/* Special exception for employee 123456 - always show regular actions */}
        {user?.employeeId === '123456' ? (
          <>
            <Button
              onClick={() => handleViewDetails(emp)}
              className="bg-blue-600 hover:bg-blue-700"
            >
              View
            </Button>
            {loginType === 'Admin' && (
              <>
                <EmployeeUpdateForm
                  employee={emp}
                  onUpdate={handleUpdateSuccess}
                />
                <Button
                  onClick={() => handleDelete(emp._id)}
                  className="bg-red-600 hover:bg-red-700"
                >
                  Delete
                </Button>
              </>
            )}
          </>
        ) : (
          /* Show Emergency Leave Toggle for Managers, HODs, CEO, and Admin (except for 123456) */
          (loginType === 'Employee' && ['24004', '10001', '23005', '25012', '24024', '17001','23001','23008','24001'].includes(user?.employeeId)) ||
          loginType === 'HOD' || 
          loginType === 'CEO' || 
          loginType === 'Admin' ? (
            // Show Emergency Leave Toggle
            <div className="flex items-center space-x-2">
              <span className="text-sm text-gray-600">Unplanned Leave:</span>
              <button
                onClick={() => handleEmergencyToggle(emp._id)}
                disabled={emergencyLoading[emp._id]}
                className={`px-3 py-1 rounded-full text-sm font-medium transition-colors duration-200 ${
                  emp.canApplyEmergencyLeave
                    ? 'bg-green-600 text-white hover:bg-green-700'
                    : 'bg-red-600 text-white hover:bg-red-700'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {emergencyLoading[emp._id] ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : emp.canApplyEmergencyLeave ? (
                  'Enabled'
                ) : (
                  'Disabled'
                )}
              </button>
            </div>
          ) : (
            // For other roles: Show View, Update, Delete buttons
            <>
              <Button
                onClick={() => handleViewDetails(emp)}
                className="bg-blue-600 hover:bg-blue-700"
              >
                View
              </Button>
              {loginType === 'Admin' && (
                <>
                  <EmployeeUpdateForm
                    employee={emp}
                    onUpdate={handleUpdateSuccess}
                  />
                  <Button
                    onClick={() => handleDelete(emp._id)}
                    className="bg-red-600 hover:bg-red-700"
                  >
                    Delete
                  </Button>
                </>
              )}
            </>
          )
        )}
      </TableCell>
    </TableRow>
  ))}
</TableBody>
              </Table>
              <Pagination
                currentPage={currentPage}
                itemsPerPage={itemsPerPage}
                totalItems={filteredEmployees.length}
                onPageChange={setCurrentPage}
                onPageSizeChange={(size) => {
                  setItemsPerPage(size);
                  setCurrentPage(1);
                }}
              />
            </>
          )}
          {showDetails && selectedEmployeeForDetails && (
            <EmployeeDetails
              employee={selectedEmployeeForDetails}
              onClose={handleCloseDetailsModal}
              isAdmin={loginType === 'Admin'}
              onLockToggle={async (section) => {
                try {
                  const response = await api.patch(`/employees/${selectedEmployeeForDetails._id}/lock-section`, { section });
                  setSelectedEmployeeForDetails(response.data);
                  setEmployees(employees.map(emp => emp._id === response.data._id ? response.data : emp));
                  toast.success(`Section ${section} lock toggled successfully`);
                } catch (err) {
                  console.error('Error toggling section lock:', err.response?.data || err.message);
                  setError('Failed to toggle section lock. Please try again.');
                  toast.error(err.response?.data?.message || 'Failed to toggle section lock');
                }
              }}
              onEmployeeUpdate={handleEmployeeUpdate}
            />
          )}
        </div>
      </ContentLayout>
    );
  } catch (err) {
    console.error('Rendering error in EmployeeList:', err);
    return <div>Error rendering EmployeeList: {err.message}</div>;
  }
}

export default EmployeeList;