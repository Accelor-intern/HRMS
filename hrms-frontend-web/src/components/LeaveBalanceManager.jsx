import React, { useState, useEffect } from 'react';
import { Search, Download, Plus, Minus, Check, X, Filter, ChevronDown, ChevronUp, RefreshCw, Users } from 'lucide-react';

const LeaveBalanceManager = () => {
  const [employees, setEmployees] = useState([]);
  const [filteredEmployees, setFilteredEmployees] = useState([]);
  const [selectedEmployees, setSelectedEmployees] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [sortConfig, setSortConfig] = useState({ key: 'name', direction: 'asc' });
  const [bulkUpdateMode, setBulkUpdateMode] = useState(false);
  const [bulkUpdateValues, setBulkUpdateValues] = useState({
    paidLeaves: 0,
    medicalLeaves: 0,
    restrictedHolidays: 0,
    compensatoryLeaves: 0
  });
  const [loading, setLoading] = useState(true);
  const [departments, setDepartments] = useState([]);
  const [error, setError] = useState(null);

  // Fetch departments
  const fetchDepartments = async () => {
    try {
      const response = await fetch('/api/employees/departments', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) throw new Error('Failed to fetch departments');
      const data = await response.json();
      setDepartments(data);
    } catch (err) {
      console.error('Error fetching departments:', err);
    }
  };

  // Fetch employees
  const fetchEmployees = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/employees', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      
      if (!response.ok) throw new Error('Failed to fetch employees');
      
      const data = await response.json();
      
      // Transform data to handle department array
      const transformedData = data.map(emp => ({
        ...emp,
        departmentName: Array.isArray(emp.department) && emp.department.length > 0
          ? emp.department[0].name
          : emp.department?.name || 'No Department'
      }));
      
      setEmployees(transformedData);
      setFilteredEmployees(transformedData);
    } catch (err) {
      setError(err.message);
      console.error('Error fetching employees:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDepartments();
    fetchEmployees();
  }, []);

  // Get unique departments from employees
  const uniqueDepartments = ['all', ...new Set(
    employees.map(emp => emp.departmentName).filter(Boolean)
  )];

  // Filter and sort
  useEffect(() => {
    let filtered = [...employees];

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(emp =>
        emp.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.employeeId?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.email?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Department filter
    if (departmentFilter !== 'all') {
      filtered = filtered.filter(emp => emp.departmentName === departmentFilter);
    }

    // Sort
    filtered.sort((a, b) => {
      let aValue = a[sortConfig.key];
      let bValue = b[sortConfig.key];

      // Handle different data types
      if (sortConfig.key === 'name' || sortConfig.key === 'departmentName') {
        aValue = (aValue || '').toLowerCase();
        bValue = (bValue || '').toLowerCase();
      } else {
        aValue = Number(aValue) || 0;
        bValue = Number(bValue) || 0;
      }

      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    setFilteredEmployees(filtered);
  }, [employees, searchTerm, departmentFilter, sortConfig]);

  // Handle sort
  const handleSort = (key) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  // Handle select all
  const handleSelectAll = () => {
    if (selectedEmployees.size === filteredEmployees.length) {
      setSelectedEmployees(new Set());
    } else {
      setSelectedEmployees(new Set(filteredEmployees.map(emp => emp._id)));
    }
  };

  // Handle individual selection
  const handleSelect = (id) => {
    const newSelected = new Set(selectedEmployees);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedEmployees(newSelected);
  };

 // Handle bulk update
const handleBulkUpdate = async () => {
  if (selectedEmployees.size === 0) {
    alert('Please select at least one employee');
    return;
  }

  const confirmUpdate = window.confirm(
    `Are you sure you want to update leave balances for ${selectedEmployees.size} employee(s)?`
  );

  if (!confirmUpdate) return;

  setLoading(true);
  try {
    // Option 1: Use the bulk update endpoint (recommended)
    const response = await fetch('/api/employees/leave-balances/bulk-update', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      },
      body: JSON.stringify({
        employeeIds: Array.from(selectedEmployees),
        updates: bulkUpdateValues
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to update leave balances');
    }

    const result = await response.json();
    
    alert(`Leave balances updated successfully! Updated: ${result.successCount}, Failed: ${result.failedCount}`);
    setBulkUpdateMode(false);
    setSelectedEmployees(new Set());
    setBulkUpdateValues({
      paidLeaves: 0,
      medicalLeaves: 0,
      restrictedHolidays: 0,
      compensatoryLeaves: 0
    });
    
    // Refresh data
    await fetchEmployees();
  } catch (err) {
    alert(`Error updating leave balances: ${err.message}`);
    console.error('Error:', err);
  } finally {
    setLoading(false);
  }
};

  // Export to PDF
  const exportToPDF = () => {
    const sortedData = [...filteredEmployees].sort((a, b) => 
      (a.name || '').localeCompare(b.name || '')
    );

    let html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Leave Balance Report</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; }
          h1 { text-align: center; color: #333; }
          .meta { text-align: center; color: #666; margin-bottom: 20px; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
          th { background-color: #4CAF50; color: white; font-weight: bold; }
          tr:nth-child(even) { background-color: #f2f2f2; }
          .footer { margin-top: 20px; text-align: center; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <h1>Employee Leave Balance Report</h1>
        <div class="meta">
          <p>Generated on: ${new Date().toLocaleString()}</p>
          <p>Total Employees: ${sortedData.length}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>Employee ID</th>
              <th>Name</th>
              <th>Department</th>
              <th>Designation</th>
              <th>Paid Leaves (CL)</th>
              <th>Medical Leaves</th>
              <th>Unpaid Leaves</th>
              <th>Restricted Holidays</th>
              <th>Compensatory Leaves</th>
            </tr>
          </thead>
          <tbody>
            ${sortedData.map(emp => `
              <tr>
                <td>${emp.employeeId || 'N/A'}</td>
                <td>${emp.name || 'N/A'}</td>
                <td>${emp.departmentName || 'N/A'}</td>
                <td>${emp.designation || 'N/A'}</td>
                <td>${emp.paidLeaves || 0}</td>
                <td>${emp.medicalLeaves || 0}</td>
                <td>${emp.unpaidLeavesTaken || 0}</td>
                <td>${emp.restrictedHolidays || 0}</td>
                <td>${emp.compensatoryLeaves || 0}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <div class="footer">
          <p>This report is confidential and for internal use only.</p>
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '', 'width=800,height=600');
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  if (loading && employees.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center">
          <RefreshCw className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
          <p className="text-gray-600">Loading employees...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center">
          <X className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <p className="text-red-600 mb-4">{error}</p>
          <button
            onClick={fetchEmployees}
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-800 flex items-center gap-2">
                <Users className="w-8 h-8" />
                Leave Balance Manager
              </h1>
              <p className="text-gray-600 mt-1">
                Manage and update employee leave balances
              </p>
            </div>
            <button
              onClick={fetchEmployees}
              className="flex items-center gap-2 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
              <input
                type="text"
                placeholder="Search by name, ID, or email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div className="relative">
              <Filter className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none bg-white"
              >
                {uniqueDepartments.map(dept => (
                  <option key={dept} value={dept}>
                    {dept === 'all' ? 'All Departments' : dept}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={exportToPDF}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors"
            >
              <Download className="w-4 h-4" />
              Export to PDF
            </button>
          </div>

          {/* Bulk Actions */}
          <div className="mt-4 flex items-center justify-between">
            <div className="text-sm text-gray-600">
              Showing {filteredEmployees.length} of {employees.length} employees
              {selectedEmployees.size > 0 && ` • ${selectedEmployees.size} selected`}
            </div>
            <button
              onClick={() => setBulkUpdateMode(!bulkUpdateMode)}
              className={`px-4 py-2 rounded-lg transition-colors ${
                bulkUpdateMode
                  ? 'bg-red-500 text-white hover:bg-red-600'
                  : 'bg-blue-500 text-white hover:bg-blue-600'
              }`}
            >
              {bulkUpdateMode ? 'Cancel Bulk Update' : 'Bulk Update Mode'}
            </button>
          </div>
        </div>

        {/* Bulk Update Panel */}
        {bulkUpdateMode && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 mb-6">
            <h3 className="text-lg font-semibold text-blue-900 mb-4">
              Bulk Update Leave Balances
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Paid Leaves (CL)
                </label>
                <input
                  type="number"
                  value={bulkUpdateValues.paidLeaves}
                  onChange={(e) => setBulkUpdateValues(prev => ({
                    ...prev,
                    paidLeaves: e.target.value
                  }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Medical Leaves
                </label>
                <input
                  type="number"
                  value={bulkUpdateValues.medicalLeaves}
                  onChange={(e) => setBulkUpdateValues(prev => ({
                    ...prev,
                    medicalLeaves: e.target.value
                  }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Restricted Holidays
                </label>
                <input
                  type="number"
                  value={bulkUpdateValues.restrictedHolidays}
                  onChange={(e) => setBulkUpdateValues(prev => ({
                    ...prev,
                    restrictedHolidays: e.target.value
                  }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Compensatory Leaves
                </label>
                <input
                  type="number"
                  value={bulkUpdateValues.compensatoryLeaves}
                  onChange={(e) => setBulkUpdateValues(prev => ({
                    ...prev,
                    compensatoryLeaves: e.target.value
                  }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="0"
                />
              </div>
            </div>
            <p className="text-sm text-gray-600 mb-4">
              Note: Positive values will add to current balance, negative values will subtract. Values cannot go below 0.
            </p>
            <button
              onClick={handleBulkUpdate}
              disabled={selectedEmployees.size === 0}
              className="flex items-center gap-2 px-6 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              <Check className="w-4 h-4" />
              Apply to {selectedEmployees.size} Employee(s)
            </button>
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-100 border-b border-gray-200">
                <tr>
                  {bulkUpdateMode && (
                    <th className="px-4 py-3 text-left">
                      <input
                        type="checkbox"
                        checked={selectedEmployees.size === filteredEmployees.length}
                        onChange={handleSelectAll}
                        className="w-4 h-4 rounded border-gray-300"
                      />
                    </th>
                  )}
                  <th
                    onClick={() => handleSort('employeeId')}
                    className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center gap-2">
                      Employee ID
                      {sortConfig.key === 'employeeId' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('name')}
                    className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center gap-2">
                      Name
                      {sortConfig.key === 'name' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('departmentName')}
                    className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center gap-2">
                      Department
                      {sortConfig.key === 'departmentName' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                    Designation
                  </th>
                  <th
                    onClick={() => handleSort('paidLeaves')}
                    className="px-4 py-3 text-center text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center justify-center gap-2">
                      CL
                      {sortConfig.key === 'paidLeaves' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('medicalLeaves')}
                    className="px-4 py-3 text-center text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center justify-center gap-2">
                      ML
                      {sortConfig.key === 'medicalLeaves' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('unpaidLeavesTaken')}
                    className="px-4 py-3 text-center text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center justify-center gap-2">
                      Unpaid
                      {sortConfig.key === 'unpaidLeavesTaken' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('restrictedHolidays')}
                    className="px-4 py-3 text-center text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center justify-center gap-2">
                      RH
                      {sortConfig.key === 'restrictedHolidays' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSort('compensatoryLeaves')}
                    className="px-4 py-3 text-center text-xs font-medium text-gray-700 uppercase tracking-wider cursor-pointer hover:bg-gray-200"
                  >
                    <div className="flex items-center justify-center gap-2">
                      Comp
                      {sortConfig.key === 'compensatoryLeaves' && (
                        sortConfig.direction === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredEmployees.map((emp) => (
                  <tr
                    key={emp._id}
                    className={`hover:bg-gray-50 transition-colors ${
                      selectedEmployees.has(emp._id) ? 'bg-blue-50' : ''
                    }`}
                  >
                    {bulkUpdateMode && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedEmployees.has(emp._id)}
                          onChange={() => handleSelect(emp._id)}
                          className="w-4 h-4 rounded border-gray-300"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">
                      {emp.employeeId || 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {emp.name || 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {emp.departmentName || 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {emp.designation || 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        {emp.paidLeaves || 0}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        {emp.medicalLeaves || 0}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                        {emp.unpaidLeavesTaken || 0}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                        {emp.restrictedHolidays || 0}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                        {emp.compensatoryLeaves || 0}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredEmployees.length === 0 && (
            <div className="text-center py-12">
              <Users className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">No employees found</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LeaveBalanceManager;