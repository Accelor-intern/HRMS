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
import { Loader2, Filter, X } from 'lucide-react';
import { Switch } from '../components/ui/switch';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// Helper to normalize department field from any format to { _id, name }
const normalizeDepartment = (deptField, departmentsList = []) => {
  if (
    deptField &&
    typeof deptField === 'object' &&
    !Array.isArray(deptField) &&
    deptField._id &&
    deptField.name
  ) {
    return deptField;
  }

  if (Array.isArray(deptField) && deptField.length > 0) {
    const firstDept = deptField[0];

    if (typeof firstDept === 'object' && firstDept._id && firstDept.name) {
      return {
        _id: firstDept._id.toString(),
        name: firstDept.name,
      };
    }

    if (typeof firstDept === 'string') {
      const match = departmentsList.find((d) => d._id === firstDept);
      return match || { _id: firstDept, name: 'Unknown' };
    }
  }

  if (typeof deptField === 'string') {
    const match = departmentsList.find((d) => d._id === deptField);
    return match || { _id: deptField, name: 'Unknown' };
  }

  return null;
};

// Helper to get all department names from array
const getAllDepartmentNames = (deptField, departmentsList = []) => {
  if (!deptField) return [];

  if (Array.isArray(deptField)) {
    return deptField
      .map((dept) => {
        if (typeof dept === 'object' && dept.name) {
          return dept.name;
        }
        if (typeof dept === 'string') {
          const match = departmentsList.find((d) => d._id === dept);
          return match ? match.name : 'Unknown';
        }
        return 'Unknown';
      })
      .filter(Boolean);
  }

  const normalized = normalizeDepartment(deptField, departmentsList);
  return normalized ? [normalized.name] : [];
};

function EmployeeList() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();

  const initialFilters = useMemo(
    () => ({
      departmentId:
        user?.loginType === 'HOD' && user?.department
          ? user.department._id
          : 'all',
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
  const [emergencyLoading, setEmergencyLoading] = useState({});
  const departmentOrder = ['Admin', 'R&D', 'Production', 'AMETL'];
  const [showAllEmployees, setShowAllEmployees] = useState(false);
  const [showResignedEmployees, setShowResignedEmployees] = useState(false);

  const [showDownloadFilters, setShowDownloadFilters] = useState(false);
  const [downloadFilters, setDownloadFilters] = useState({
    department: 'all',
    employeeType: 'all',
    dojSort: 'none',
  });

  const [availableDepartments, setAvailableDepartments] = useState([]);

  const managerialIds = [
    '24004', '10001', '23005', '25012', '24024',
    '17001', '23001', '23008', '24001', '25018', '26022',
  ];
  const dualRoleCEOs = ['10001', '23005'];

  // ✅ CRITICAL FIX: Define role variables FIRST
  const isCEO = user?.loginType === 'CEO';
  const isHR = user?.loginType === 'Admin';
  const isHOD = user?.loginType === 'HOD';

  // ✅ NOW define getColumnVisibility AFTER role variables
  const getColumnVisibility = () => {
    return {
      showDOJ: isHR || isCEO,  // Only HR and CEO see DOJ
      showEmployeeType: isHR || isCEO || isHOD,  // HR, CEO, and HOD see Employee Type
      showDesignation: true  // Everyone sees Designation
    };
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);

    try {
      const userRes = await api.get('/auth/me').catch((err) => {
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem('token');
          navigate('/login');
          throw new Error('not_authenticated');
        }
        throw new Error('Failed to fetch user details.');
      });

      const userLoginType = userRes.data.loginType || '';
      const userEmployeeId = userRes.data.employeeId || '';
      const userDepartments = userRes.data.department || [];

      setLoginType(userLoginType);
      setOriginalLoginType(userLoginType);

      let deptList = [];
      try {
        const deptRes = await api.get('/departments');
        deptList = deptRes.data.filter(
          (dept) => dept._id && dept.name?.trim() !== ''
        );
        setDepartments(deptList);
      } catch (err) {
        console.error('Error fetching departments:', err);
      }

      // For multi-department users
      if (Array.isArray(userDepartments) && userDepartments.length > 1) {
        const userDeptObjects = userDepartments
          .map((dept) => normalizeDepartment(dept, deptList))
          .filter(Boolean);
        setAvailableDepartments(userDeptObjects);
      } else {
        setAvailableDepartments([]);
      }

      let endpoint = '/employees';
      let params = {};

      const isManager = managerialIds.includes(userEmployeeId);
      const isDualRoleCEO = dualRoleCEOs.includes(userEmployeeId);

      if (userLoginType === 'Employee' && isManager) {
        endpoint = '/employees/my-team';
        params = { showResigned: showResignedEmployees };
      } else if (userLoginType === 'CEO' && isDualRoleCEO) {
        endpoint = '/employees/my-team';
        params = { showResigned: showResignedEmployees };
      } else if (userLoginType === 'CEO') {
        endpoint = '/employees';
        params = {
          departmentId: departmentFilter === 'all' ? undefined : departmentFilter,
          showResigned: showResignedEmployees,
        };
      } else if (userLoginType === 'HOD') {
        endpoint = '/employees/department';
        params = { showResigned: showResignedEmployees };
      } else if (userLoginType === 'Admin') {
        params = {
          departmentId: departmentFilter === 'all' ? undefined : departmentFilter,
          showResigned: showResignedEmployees,
        };
      } else {
        setError('Access denied: You do not have permission to view employee list');
        setEmployees([]);
        setLoading(false);
        return;
      }

      const empRes = await api.get(endpoint, { params }).catch((err) => {
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem('token');
          navigate('/login');
          throw new Error('not_authenticated');
        }
        throw new Error('Failed to fetch employees.');
      });

      const storedStates = JSON.parse(
        localStorage.getItem('emergencyToggleStates') || '{}'
      );

      const updatedEmployees = empRes.data.map((emp) => {
        const normalizedDept = normalizeDepartment(emp.department, deptList);
        return {
          ...emp,
          department: normalizedDept,
          allDepartments: getAllDepartmentNames(emp.department, deptList),
          canApplyEmergencyLeave:
            storedStates[emp._id] !== undefined
              ? storedStates[emp._id]
              : emp.canApplyEmergencyLeave !== undefined
              ? emp.canApplyEmergencyLeave
              : false,
        };
      });

      setEmployees(updatedEmployees);
      setOriginalEmployees(updatedEmployees);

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
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, departmentFilter, user, showResignedEmployees]);

  const sortEmployeesForCEO = (list) => {
    return [...list].sort((a, b) => {
      const deptA = a.department?.name || '';
      const deptB = b.department?.name || '';
      const indexA = departmentOrder.indexOf(deptA);
      const indexB = departmentOrder.indexOf(deptB);
      return (
        (indexA !== -1 ? indexA : Infinity) -
        (indexB !== -1 ? indexB : Infinity)
      );
    });
  };

  // Apply download filters
  const applyDownloadFilters = (data) => {
    let filtered = [...data];

    if (downloadFilters.department !== 'all') {
      filtered = filtered.filter((emp) => {
        if (emp.allDepartments && emp.allDepartments.length > 0) {
          const selectedDeptName = departments.find(
            (d) => d._id === downloadFilters.department
          )?.name;
          return emp.allDepartments.includes(selectedDeptName);
        }
        return emp.department?._id === downloadFilters.department;
      });
    }

    if (downloadFilters.employeeType !== 'all') {
      filtered = filtered.filter(
        (emp) => emp.employeeType === downloadFilters.employeeType
      );
    }

    if (downloadFilters.dojSort !== 'none') {
      filtered.sort((a, b) => {
        const dateA = new Date(a.dateOfJoining);
        const dateB = new Date(b.dateOfJoining);
        return downloadFilters.dojSort === 'asc'
          ? dateA - dateB
          : dateB - dateA;
      });
    }

    return filtered;
  };

  // ✅ UPDATED PDF download with HOD support
  const handleDownloadPDF = (data, byDepartment = false) => {
    console.log('📄 PDF Download started');
    console.log('Data length:', data?.length);
    console.log('User role:', { isHR, isCEO, isHOD });

    if (!data || data.length === 0) {
      toast.error('No employees to export.');
      return;
    }

    let finalList = applyDownloadFilters(data);
    console.log('After filters:', finalList.length);

    if (isCEO && downloadFilters.dojSort === 'none') {
      finalList = sortEmployeesForCEO(finalList);
    }

    if (finalList.length === 0) {
      toast.error('No employees match the selected filters.');
      return;
    }

    const { showDOJ, showEmployeeType, showDesignation } = getColumnVisibility();
    console.log('Column visibility:', { showDOJ, showEmployeeType, showDesignation });

    try {
      if (byDepartment) {
        const departmentsMap = {};
        finalList.forEach((emp) => {
          const deptName = emp.department?.name || 'Unknown Department';
          if (!departmentsMap[deptName]) {
            departmentsMap[deptName] = [];
          }
          departmentsMap[deptName].push(emp);
        });

        const doc = new jsPDF();
        let startY = 20;

        Object.keys(departmentsMap)
          .sort()
          .forEach((deptName, index) => {
            if (index > 0) {
              doc.addPage();
              startY = 20;
            }

            doc.setFontSize(16);
            doc.text(`Employee List - ${deptName}`, 14, startY);

            const tableHeaders = ['Employee ID', 'Name'];
            if (showDesignation) tableHeaders.push('Designation');
            if (showEmployeeType) tableHeaders.push('Type');
            if (showDOJ) tableHeaders.push('DOJ');

            const tableData = departmentsMap[deptName].map((emp) => {
              const row = [emp.employeeId, emp.name];
              if (showDesignation) row.push(emp.designation || 'N/A');
              if (showEmployeeType) row.push(emp.employeeType || 'N/A');
              if (showDOJ)
                row.push(
                  emp.dateOfJoining
                    ? new Date(emp.dateOfJoining).toLocaleDateString()
                    : 'N/A'
                );
              return row;
            });

            autoTable(doc, {
              startY: startY + 10,
              head: [tableHeaders],
              body: tableData,
              theme: 'striped',
              styles: { fontSize: 10 },
            });
          });

        doc.save('employee_list_by_department.pdf');
      } else {
        const doc = new jsPDF();
        doc.setFontSize(16);
        doc.text('Employee List (Filtered)', 14, 20);

        const tableHeaders = ['Employee ID', 'Name', 'Department'];
        if (showDesignation) tableHeaders.push('Designation');
        if (showEmployeeType) tableHeaders.push('Type');
        if (showDOJ) tableHeaders.push('DOJ');

        console.log('PDF Headers:', tableHeaders);

        const tableData = finalList.map((emp) => {
          const row = [
            emp.employeeId,
            emp.name,
            emp.department?.name || 'N/A',
          ];
          if (showDesignation) row.push(emp.designation || 'N/A');
          if (showEmployeeType) row.push(emp.employeeType || 'N/A');
          if (showDOJ)
            row.push(
              emp.dateOfJoining
                ? new Date(emp.dateOfJoining).toLocaleDateString()
                : 'N/A'
            );
          return row;
        });

        autoTable(doc, {
          startY: 30,
          head: [tableHeaders],
          body: tableData,
          theme: 'striped',
          styles: { fontSize: 9 },
        });

        doc.save('employee_list_filtered.pdf');
      }

      toast.success(`Downloaded ${finalList.length} employees`);
      console.log('✅ PDF download successful');
    } catch (error) {
      console.error('❌ PDF generation error:', error);
      toast.error('Failed to generate PDF');
    }
  };

  // ✅ UPDATED XLSX download with HOD support
  const handleDownloadXLSX = (data, byDepartment = false) => {
    console.log('📊 XLSX Download started');
    console.log('Data length:', data?.length);
    console.log('User role:', { isHR, isCEO, isHOD });

    if (!data || data.length === 0) {
      toast.error('No employees to export.');
      return;
    }

    let finalList = applyDownloadFilters(data);
    console.log('After filters:', finalList.length);

    if (isCEO && downloadFilters.dojSort === 'none') {
      finalList = sortEmployeesForCEO(finalList);
    }

    if (finalList.length === 0) {
      toast.error('No employees match the selected filters.');
      return;
    }

    const { showDOJ, showEmployeeType, showDesignation } = getColumnVisibility();
    console.log('Column visibility:', { showDOJ, showEmployeeType, showDesignation });

    try {
      if (byDepartment) {
        const workbook = XLSX.utils.book_new();
        const departmentsMap = {};

        finalList.forEach((emp) => {
          const deptName = emp.department?.name || 'Unknown Department';
          if (!departmentsMap[deptName]) {
            departmentsMap[deptName] = [];
          }
          departmentsMap[deptName].push(emp);
        });

        Object.keys(departmentsMap)
          .sort()
          .forEach((deptName) => {
            const worksheetData = departmentsMap[deptName].map((emp) => {
              const row = {
                'Employee ID': emp.employeeId,
                'Name': emp.name,
              };
              if (showDesignation) row['Designation'] = emp.designation || 'N/A';
              if (showEmployeeType) row['Employee Type'] = emp.employeeType || 'N/A';
              if (showDOJ)
                row['Date of Joining'] = emp.dateOfJoining
                  ? new Date(emp.dateOfJoining).toLocaleDateString()
                  : 'N/A';
              return row;
            });

            const worksheet = XLSX.utils.json_to_sheet(worksheetData);
            XLSX.utils.book_append_sheet(
              workbook,
              worksheet,
              deptName.substring(0, 31)
            );
          });

        XLSX.writeFile(workbook, 'employee_list_by_department.xlsx');
      } else {
        const worksheetData = finalList.map((emp) => {
          const row = {
            'Employee ID': emp.employeeId,
            'Name': emp.name,
            'Department': emp.department?.name || 'N/A',
          };
          if (showDesignation) row['Designation'] = emp.designation || 'N/A';
          if (showEmployeeType) row['Employee Type'] = emp.employeeType || 'N/A';
          if (showDOJ)
            row['Date of Joining'] = emp.dateOfJoining
              ? new Date(emp.dateOfJoining).toLocaleDateString()
              : 'N/A';
          return row;
        });

        console.log('XLSX first row sample:', worksheetData[0]);

        const worksheet = XLSX.utils.json_to_sheet(worksheetData);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Employees');
        XLSX.writeFile(workbook, 'employee_list_filtered.xlsx');
      }

      toast.success(`Downloaded ${finalList.length} employees`);
      console.log('✅ XLSX download successful');
    } catch (error) {
      console.error('❌ XLSX generation error:', error);
      toast.error('Failed to generate XLSX');
    }
  };

  const filteredEmployees = useMemo(() => {
    let filtered = employees;

    if (search) {
      filtered = filtered.filter(
        (emp) =>
          emp.name.toLowerCase().includes(search.toLowerCase()) ||
          emp.employeeId.toLowerCase().includes(search.toLowerCase())
      );
    }

    if (loginType !== 'HOD' && departmentFilter && departmentFilter !== 'all') {
      filtered = filtered.filter((emp) => {
        if (!emp.department || !emp.department._id) {
          return false;
        }

        if (emp.allDepartments && emp.allDepartments.length > 0) {
          const selectedDeptName = departments.find(
            (d) => d._id === departmentFilter
          )?.name;
          return emp.allDepartments.includes(selectedDeptName);
        }

        return emp.department._id.toString() === departmentFilter;
      });
    }

    return filtered;
  }, [employees, search, departmentFilter, loginType, departments]);

  const paginatedEmployees = filteredEmployees.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this employee?')) return;
    try {
      await api.delete(`/employees/${id}`);
      setEmployees(employees.filter((emp) => emp._id !== id));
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
        fullEmployee.department = normalizeDepartment(
          fullEmployee.department,
          departments
        );
      }
      setSelectedEmployeeForDetails(fullEmployee);
      setShowDetails(true);
    } catch (err) {
      console.error(
        'Error fetching full employee details:',
        err.response?.data || err.message
      );
      setError('Failed to load employee details. Please try again.');
      toast.error(
        err.response?.data?.message || 'Failed to load employee details'
      );
    }
  };

  const handleCloseDetailsModal = () => {
    setShowDetails(false);
    setSelectedEmployeeForDetails(null);
  };

  const handleUpdateSuccess = (updatedEmployee) => {
    if (typeof updatedEmployee.department === 'string') {
      updatedEmployee.department = departments.find(
        (d) => d._id === updatedEmployee.department
      );
    }
    setEmployees((prevEmployees) =>
      prevEmployees.map((emp) =>
        emp._id === updatedEmployee._id ? { ...emp, ...updatedEmployee } : emp
      )
    );
    toast.success('Employee updated successfully');
  };

  const handleEmployeeUpdate = (updatedEmployee) => {
    setEmployees((prevEmployees) =>
      prevEmployees.map((emp) =>
        emp._id === updatedEmployee._id ? { ...emp, ...updatedEmployee } : emp
      )
    );
    setSelectedEmployeeForDetails(updatedEmployee);
  };

  const handleEmergencyToggle = async (employeeId) => {
    const employee = employees.find((emp) => emp._id === employeeId);
    if (!employee) return;

    setEmergencyLoading((prev) => ({ ...prev, [employeeId]: true }));
    try {
      const response = await api.patch(
        `/employees/${employeeId}/emergency-leave-permission`
      );
      const newCanApply = response.data.canApplyEmergencyLeave;

      setEmployees((prevEmployees) =>
        prevEmployees.map((emp) =>
          emp._id === employeeId
            ? { ...emp, canApplyEmergencyLeave: newCanApply }
            : emp
        )
      );

      if (selectedEmployeeForDetails?._id === employeeId) {
        setSelectedEmployeeForDetails((prev) => ({
          ...prev,
          canApplyEmergencyLeave: newCanApply,
        }));
      }

      const storedStates = JSON.parse(
        localStorage.getItem('emergencyToggleStates') || '{}'
      );
      storedStates[employeeId] = newCanApply;
      localStorage.setItem(
        'emergencyToggleStates',
        JSON.stringify(storedStates)
      );

      toast.success(
        `Unplanned Leave permission ${newCanApply ? 'enabled' : 'disabled'} for ${employee.name}`
      );
    } catch (err) {
      console.error(
        'Error toggling Emergency Leave permission:',
        err.response?.data || err.message
      );
      toast.error(
        err.response?.data?.message ||
          'Failed to update Unplanned Leave permission'
      );
    } finally {
      setEmergencyLoading((prev) => ({ ...prev, [employeeId]: false }));
    }
  };

  const canShowEmergencyToggle = (employee) => {
    if (!user || !employee) return false;

    const isManager = managerialIds.includes(user.employeeId);

    if (user.loginType === 'Admin') return true;
    if (user.loginType === 'CEO') return true;

    if (user.loginType === 'Employee' && isManager) {
      return employee.managerId === user.employeeId;
    }

    if (user.loginType === 'HOD') {
      const userDeptId = user.department?._id?.toString();
      const employeeDeptId = employee.department?._id?.toString();

      if (user._id?.toString() === employee._id?.toString()) return true;

      if (userDeptId && employeeDeptId && userDeptId === employeeDeptId) {
        return true;
      }
    }

    return false;
  };

  const fetchAllEmployees = async () => {
    if (!isCEO) return;

    try {
      setLoading(true);
      const response = await api.get('/employees', {
        params: { showResigned: showResignedEmployees },
      });

      const storedStates = JSON.parse(
        localStorage.getItem('emergencyToggleStates') || '{}'
      );

      const updatedEmployees = response.data.map((emp) => {
        const normalizedDept = normalizeDepartment(emp.department, departments);
        return {
          ...emp,
          department: normalizedDept,
          allDepartments: getAllDepartmentNames(emp.department, departments),
          canApplyEmergencyLeave:
            storedStates[emp._id] !== undefined
              ? storedStates[emp._id]
              : emp.canApplyEmergencyLeave !== undefined
              ? emp.canApplyEmergencyLeave
              : false,
        };
      });

      setEmployees(updatedEmployees);
    } catch (err) {
      console.error('Error fetching all employees:', err);
      setError('Failed to fetch all employees');
      toast.error('Failed to fetch all employees');
    } finally {
      setLoading(false);
    }
  };

  // Determine column header text
  const getActionsColumnHeader = () => {
    if (user?.employeeId === '123456') return 'Actions';

    if (
      loginType === 'Employee' &&
      managerialIds.includes(user?.employeeId)
    ) {
      return 'Unplanned Leave Access';
    }

    if (
      loginType === 'HOD' ||
      loginType === 'CEO' ||
      loginType === 'Admin'
    ) {
      return 'Unplanned Leave Access';
    }

    return 'Actions';
  };

  // Check if employee row should show emergency toggle
  const shouldShowEmergencyToggle = () => {
    if (user?.employeeId === '123456') return false;

    return (
      (loginType === 'Employee' &&
        managerialIds.includes(user?.employeeId)) ||
      loginType === 'HOD' ||
      loginType === 'CEO' ||
      loginType === 'Admin'
    );
  };

  // --- RENDER ---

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

  const employeeTypes = [
    ...new Set(employees.map((emp) => emp.employeeType).filter(Boolean)),
  ];
  const departmentsForFilter =
    availableDepartments.length > 0 ? availableDepartments : departments;

  return (
    <ContentLayout title="Employee List">
      <div className="w-full max-w-6xl mx-auto">
        {error && <p className="text-yellow-500 mb-4">{error}</p>}

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-6 space-y-4"
        >
          {/* Search and CEO toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="search">Search</Label>
              <Input
                id="search"
                placeholder="Search by name or ID"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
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
                    fetchData();
                  }}
                  className="bg-gray-600 hover:bg-gray-700 text-white mt-6"
                >
                  Back to My Team
                </Button>
              </div>
            )}
          </div>

          {/* Download Filters Section */}
          <div className="border rounded-lg p-4 bg-gray-50">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <Filter className="h-5 w-5" />
                Download Filters
              </h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowDownloadFilters(!showDownloadFilters)}
              >
                {showDownloadFilters ? 'Hide' : 'Show'} Filters
              </Button>
            </div>

            {showDownloadFilters && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                {/* Department filter */}
                <div>
                  <Label htmlFor="download-dept">Department</Label>
                  <Select
                    value={downloadFilters.department}
                    onValueChange={(value) =>
                      setDownloadFilters((prev) => ({
                        ...prev,
                        department: value,
                      }))
                    }
                  >
                    <SelectTrigger id="download-dept">
                      <SelectValue placeholder="All Departments" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Departments</SelectItem>
                      {departmentsForFilter.map((dept) => (
                        <SelectItem key={dept._id} value={dept._id}>
                          {dept.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
{/* Employee Type filter - Show for HR, CEO, AND HOD */}
{(isHR || isCEO || isHOD) && (
  <div>
    <Label htmlFor="download-type">Employee Type</Label>
    <Select
      value={downloadFilters.employeeType}
      onValueChange={(value) =>
        setDownloadFilters((prev) => ({
          ...prev,
          employeeType: value,
        }))
      }
    >
      <SelectTrigger id="download-type">
        <SelectValue placeholder="All Types" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Types</SelectItem>
        {employeeTypes.map((type) => (
          <SelectItem key={type} value={type}>
            {type}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
)}

                {/* DOJ sort - only for Admin & CEO */}
                {(isHR || isCEO) && (
                  <div>
                    <Label htmlFor="download-doj">Date of Joining Sort</Label>
                    <Select
                      value={downloadFilters.dojSort}
                      onValueChange={(value) =>
                        setDownloadFilters((prev) => ({
                          ...prev,
                          dojSort: value,
                        }))
                      }
                    >
                      <SelectTrigger id="download-doj">
                        <SelectValue placeholder="No Sorting" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No Sorting</SelectItem>
                        <SelectItem value="asc">Oldest First</SelectItem>
                        <SelectItem value="desc">Newest First</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

            {/* Download buttons */}
            <div className="flex flex-wrap items-center gap-3">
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

              {isHR && (
                <Button
                  onClick={() => {
                    setShowResignedEmployees(!showResignedEmployees);
                    setCurrentPage(1);
                  }}
                  className={
                    showResignedEmployees
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-gray-600 hover:bg-gray-700 text-white'
                  }
                >
                  {showResignedEmployees
                    ? '📋 Show Active Employees'
                    : '🗂️ Show Past Employees'}
                </Button>
              )}

              {(downloadFilters.department !== 'all' ||
                downloadFilters.employeeType !== 'all' ||
                downloadFilters.dojSort !== 'none') && (
                <Button
                  variant="outline"
                  onClick={() =>
                    setDownloadFilters({
                      department: 'all',
                      employeeType: 'all',
                      dojSort: 'none',
                    })
                  }
                  className="flex items-center gap-2"
                >
                  <X className="h-4 w-4" />
                  Clear Filters
                </Button>
              )}
            </div>

            {/* Active filters display */}
            {showDownloadFilters && (
              <div className="mt-3 text-sm text-gray-600">
                <strong>Active Filters:</strong>{' '}
                {downloadFilters.department !== 'all' &&
                  `Department: ${
                    departmentsForFilter.find(
                      (d) => d._id === downloadFilters.department
                    )?.name || 'Unknown'
                  } • `}
                {downloadFilters.employeeType !== 'all' &&
                  `Type: ${downloadFilters.employeeType} • `}
                {downloadFilters.dojSort !== 'none' &&
                  `DOJ: ${
                    downloadFilters.dojSort === 'asc'
                      ? 'Oldest First'
                      : 'Newest First'
                  } • `}
                {downloadFilters.department === 'all' &&
                  downloadFilters.employeeType === 'all' &&
                  downloadFilters.dojSort === 'none' &&
                  'None'}
              </div>
            )}
          </div>
        </motion.div>

        {/* Employee Table */}
        {filteredEmployees.length === 0 ? (
          <div className="text-center py-8 bg-gray-100 rounded-lg">
            <p className="text-lg font-semibold text-gray-700">
              No employees found.
            </p>
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>{getActionsColumnHeader()}</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {paginatedEmployees.map((emp) => (
                  <TableRow key={emp._id}>
                    <TableCell>{emp.employeeId}</TableCell>
                    <TableCell>{emp.name}</TableCell>
                    <TableCell>
                      {emp.allDepartments && emp.allDepartments.length > 1
                        ? emp.allDepartments.join(', ')
                        : emp.department?.name || 'N/A'}
                    </TableCell>

                    <TableCell className="space-x-2">
                      {user?.employeeId === '123456' ? (
                        // Special admin user - show View/Edit/Delete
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
                      ) : shouldShowEmergencyToggle() ? (
                        // Managers, HOD, CEO, Admin - show emergency toggle
                        <div className="flex items-center space-x-2">
                          <span className="text-sm text-gray-600">
                            Unplanned Leave:
                          </span>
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
                        // Regular employees - show View/Edit/Delete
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

        {/* Employee Details Modal */}
        {showDetails && selectedEmployeeForDetails && (
          <EmployeeDetails
            employee={selectedEmployeeForDetails}
            onClose={handleCloseDetailsModal}
            isAdmin={loginType === 'Admin'}
            onLockToggle={async (section) => {
              try {
                const response = await api.patch(
                  `/employees/${selectedEmployeeForDetails._id}/lock-section`,
                  { section }
                );
                setSelectedEmployeeForDetails(response.data);
                setEmployees(
                  employees.map((emp) =>
                    emp._id === response.data._id ? response.data : emp
                  )
                );
                toast.success(`Section ${section} lock toggled successfully`);
              } catch (err) {
                console.error(
                  'Error toggling section lock:',
                  err.response?.data || err.message
                );
                setError('Failed to toggle section lock. Please try again.');
                toast.error(
                  err.response?.data?.message ||
                    'Failed to toggle section lock'
                );
              }
            }}
            onEmployeeUpdate={handleEmployeeUpdate}
          />
        )}
      </div>
    </ContentLayout>
  );
}

export default EmployeeList;