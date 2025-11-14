import React, { useState, useEffect } from 'react';
import { Calendar, Users, Clock, Building2, Filter, Download, AlertCircle, CheckCircle, Loader2 } from 'lucide-react';

const ShiftViewer = () => {
  const [loading, setLoading] = useState(true);
  const [accessInfo, setAccessInfo] = useState(null);
  const [shiftData, setShiftData] = useState(null);
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [viewMode, setViewMode] = useState('detailed'); // 'detailed' or 'summary'
  const [error, setError] = useState('');

  // Initialize dates (today to 7 days from now)
  useEffect(() => {
    const today = new Date();
    const weekLater = new Date(today);
    weekLater.setDate(weekLater.getDate() + 7);
    
    setStartDate(today.toISOString().split('T')[0]);
    setEndDate(weekLater.toISOString().split('T')[0]);
  }, []);

  // Check access on mount
  useEffect(() => {
    checkAccess();
  }, []);

  // Fetch shift data when dates or department changes
  useEffect(() => {
    if (startDate && endDate && accessInfo) {
      fetchShiftData();
    }
  }, [startDate, endDate, selectedDepartment, accessInfo]);

  const checkAccess = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('http://52.66.243.94/api/employees/shift-viewer/access', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (data.hasAccess) {
        setAccessInfo(data);
      } else {
        setError('You do not have access to the shift viewer');
      }
    } catch (err) {
      setError('Failed to check access: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchShiftData = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const deptParam = selectedDepartment !== 'all' ? `&departmentId=${selectedDepartment}` : '';
      
      const response = await fetch(
        `http://52.66.243.94/api/employees/shift-viewer/data?startDate=${startDate}&endDate=${endDate}${deptParam}`,
        {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        }
      );

      const data = await response.json();
      setShiftData(data);
      setError('');
    } catch (err) {
      setError('Failed to fetch shift data: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const getShiftColor = (shift) => {
    const colors = {
      'Shift A (06:00-14:30)': 'bg-blue-100 text-blue-800 border-blue-300',
      'Shift B (14:00-22:30)': 'bg-green-100 text-green-800 border-green-300',
      'Shift C (22:00-06:30)': 'bg-purple-100 text-purple-800 border-purple-300',
      'General (09:00-17:30)': 'bg-orange-100 text-orange-800 border-orange-300',
      'Not Assigned': 'bg-gray-100 text-gray-600 border-gray-300'
    };
    return colors[shift] || colors['Not Assigned'];
  };

  const exportToCSV = () => {
    if (!shiftData || !shiftData.detailedData) return;

    const csvRows = [];
    csvRows.push(['Employee ID', 'Name', 'Designation', 'Department', 'Date', 'Day', 'Shift', 'Type']);

    shiftData.detailedData.forEach(emp => {
      emp.shifts.forEach(shift => {
        const type = shift.isCurrentShift ? 'Current' : shift.isUpcomingShift ? 'Upcoming' : '-';
        csvRows.push([
          emp.employeeId,
          emp.name,
          emp.designation,
          emp.department?.name || 'N/A',
          shift.date,
          shift.day,
          shift.shift,
          type
        ]);
      });
    });

    const csvContent = csvRows.map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shift-report-${startDate}-to-${endDate}.csv`;
    a.click();
  };

  if (loading && !shiftData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600">Loading shift viewer...</p>
        </div>
      </div>
    );
  }

  if (error && !accessInfo) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-800 text-center mb-2">Access Denied</h2>
          <p className="text-gray-600 text-center">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-800 flex items-center gap-3">
                <Clock className="w-8 h-8 text-blue-600" />
                Shift Viewer
              </h1>
              <p className="text-gray-600 mt-2">
                Welcome, <span className="font-semibold">{accessInfo?.name}</span> ({accessInfo?.employeeId})
              </p>
            </div>
            {/* <button
              onClick={exportToCSV}
              disabled={!shiftData}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Download className="w-5 h-5" />
              Export CSV
            </button> */}
          </div>

          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Building2 className="w-4 h-4" />
            <span>Access to: <span className="font-semibold">{accessInfo?.accessibleDepartments.join(', ')}</span></span>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-lg shadow-lg p-4 mb-4">
          <div className="flex items-center gap-2 mb-4">
            <Filter className="w-5 h-5 text-gray-600" />
            <h2 className="text-xl font-semibold text-gray-800">Filters</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Department</label>
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="all">All Accessible</option>
                {accessInfo?.departments.map(dept => (
                  <option key={dept._id} value={dept._id}>{dept.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">View Mode</label>
              <select
                value={viewMode}
                onChange={(e) => setViewMode(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="detailed">Detailed View</option>
                <option value="summary">Summary View</option>
              </select>
            </div>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="bg-white rounded-lg shadow-lg p-8 text-center">
            <Loader2 className="w-12 h-12 animate-spin text-blue-600 mx-auto mb-4" />
            <p className="text-gray-600">Loading shift data...</p>
          </div>
        )}

        {/* Error State */}
        {error && shiftData && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-600" />
            <p className="text-red-800">{error}</p>
          </div>
        )}

        {/* Data Display */}
        {!loading && shiftData && viewMode === 'detailed' && (
          <DetailedView shiftData={shiftData} getShiftColor={getShiftColor} />
        )}

        {!loading && shiftData && viewMode === 'summary' && (
          <SummaryView shiftData={shiftData} getShiftColor={getShiftColor} />
        )}
      </div>
    </div>
  );
};

// Detailed View Component - Table Format
const DetailedView = ({ shiftData, getShiftColor }) => {
  // Group employees by date and shift
  const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const formatDayName = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { weekday: 'long' });
  };

  // Get unique dates from the data
  const getDates = () => {
    if (!shiftData.detailedData || shiftData.detailedData.length === 0) return [];
    return shiftData.detailedData[0].shifts.map(s => s.date);
  };

  const dates = getDates();

  // Organize data by date and shift
  const getShiftDataForDate = (date) => {
    const shiftGroups = {
      'General (09:00-17:30)': [],
      'Shift A (06:00-14:30)': [],
      'Shift B (14:00-22:30)': [],
      'Shift C (22:00-06:30)': []
    };

    shiftData.detailedData.forEach(emp => {
      const shiftOnDate = emp.shifts.find(s => s.date === date);
      if (shiftOnDate && shiftGroups[shiftOnDate.shift]) {
        shiftGroups[shiftOnDate.shift].push({
          name: emp.name,
          employeeId: emp.employeeId,
          designation: emp.designation,
          isCurrentShift: shiftOnDate.isCurrentShift,
          isUpcomingShift: shiftOnDate.isUpcomingShift
        });
      }
    });

    return shiftGroups;
  };

  return (
    <div className="space-y-6">
      {dates.map(date => {
        const shiftGroups = getShiftDataForDate(date);
        const maxRows = Math.max(
          shiftGroups['General (09:00-17:30)'].length,
          shiftGroups['Shift A (06:00-14:30)'].length,
          shiftGroups['Shift B (14:00-22:30)'].length,
          shiftGroups['Shift C (22:00-06:30)'].length
        );

        return (
          <div key={date} className="bg-white rounded-lg shadow-lg overflow-hidden">
            {/* Date Header */}
            <div className=" text-black p-4">
              <h2 className="text-xl font-bold">{formatDayName(date)}</h2>
              <p className="text-sm opacity-90">{formatDate(date)}</p>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-100 border-b-2 border-gray-300">
                    <th className="p-3 text-left font-semibold text-gray-700 w-20">S.No</th>
                    <th className="p-3 text-left font-semibold text-gray-700 border-l border-gray-300">
                      <div className="text-blue-800">General</div>
                      <div className="text-xs text-gray-600">(09:00-17:30)</div>
                      <div className="text-xs text-gray-500">
                        ({shiftGroups['General (09:00-17:30)'].length})
                      </div>
                    </th>
                    <th className="p-3 text-left font-semibold text-gray-700 border-l border-gray-300">
                      <div className="text-red-800">Shift A</div>
                      <div className="text-xs text-gray-600">(06:00-14:30)</div>
                      <div className="text-xs text-gray-500">
                        ({shiftGroups['Shift A (06:00-14:30)'].length})
                      </div>
                    </th>
                    <th className="p-3 text-left font-semibold text-gray-700 border-l border-gray-300">
                      <div className="text-green-700">Shift B</div>
                      <div className="text-xs text-gray-600">(14:00-22:30)</div>
                      <div className="text-xs text-gray-500">
                        ({shiftGroups['Shift B (14:00-22:30)'].length})
                      </div>
                    </th>
                    <th className="p-3 text-left font-semibold text-gray-700 border-l border-gray-300">
                      <div className="text-purple-800">Shift C</div>
                      <div className="text-xs text-gray-600">(22:00-06:30)</div>
                      <div className="text-xs text-gray-500">
                        ({shiftGroups['Shift C (22:00-06:30)'].length})
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: Math.max(maxRows, 1) }).map((_, rowIndex) => (
                    <tr key={rowIndex} className="border-b border-gray-200 hover:bg-gray-50">
                      <td className="p-3 text-center text-gray-600 font-medium">{rowIndex + 1}</td>
                      
                      <td className="p-3 border-l border-gray-200">
                        {shiftGroups['General (09:00-17:30)'][rowIndex] ? (
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="font-medium text-gray-800">
                                {shiftGroups['General (09:00-17:30)'][rowIndex].name}
                              </div>
                              <div className="text-xs text-gray-500">
                                {shiftGroups['General (09:00-17:30)'][rowIndex].employeeId}
                              </div>
                            </div>
                            {shiftGroups['General (09:00-17:30)'][rowIndex].isUpcomingShift && (
                              <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                Upcoming
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-gray-400 text-sm">-</div>
                        )}
                      </td>

                      <td className="p-3 border-l border-gray-200">
                        {shiftGroups['Shift A (06:00-14:30)'][rowIndex] ? (
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="font-medium text-gray-800">
                                {shiftGroups['Shift A (06:00-14:30)'][rowIndex].name}
                              </div>
                              <div className="text-xs text-gray-500">
                                {shiftGroups['Shift A (06:00-14:30)'][rowIndex].employeeId}
                              </div>
                            </div>
                            {shiftGroups['Shift A (06:00-14:30)'][rowIndex].isUpcomingShift && (
                              <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                Upcoming
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-gray-400 text-sm">-</div>
                        )}
                      </td>

                      <td className="p-3 border-l border-gray-200">
                        {shiftGroups['Shift B (14:00-22:30)'][rowIndex] ? (
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="font-medium text-gray-800">
                                {shiftGroups['Shift B (14:00-22:30)'][rowIndex].name}
                              </div>
                              <div className="text-xs text-gray-500">
                                {shiftGroups['Shift B (14:00-22:30)'][rowIndex].employeeId}
                              </div>
                            </div>
                            {shiftGroups['Shift B (14:00-22:30)'][rowIndex].isUpcomingShift && (
                              <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                Upcoming
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-gray-400 text-sm">-</div>
                        )}
                      </td>

                      <td className="p-3 border-l border-gray-200">
                        {shiftGroups['Shift C (22:00-06:30)'][rowIndex] ? (
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="font-medium text-gray-800">
                                {shiftGroups['Shift C (22:00-06:30)'][rowIndex].name}
                              </div>
                              <div className="text-xs text-gray-500">
                                {shiftGroups['Shift C (22:00-06:30)'][rowIndex].employeeId}
                              </div>
                            </div>
                            {shiftGroups['Shift C (22:00-06:30)'][rowIndex].isUpcomingShift && (
                              <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                Upcoming
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-gray-400 text-sm">-</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// Summary View Component
const SummaryView = ({ shiftData, getShiftColor }) => {
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedShift, setSelectedShift] = useState(null);

  const getAllDates = () => {
    if (!shiftData.detailedData || shiftData.detailedData.length === 0) return [];
    return shiftData.detailedData[0].shifts.map(s => ({ date: s.date, day: s.day }));
  };

  const getShiftCountsForDate = (date) => {
    const counts = {
      'Shift A (06:00-14:30)': 0,
      'Shift B (14:00-22:30)': 0,
      'Shift C (22:00-06:30)': 0,
      'General (09:00-17:30)': 0,
      'Not Assigned': 0
    };

    shiftData.detailedData.forEach(emp => {
      const shiftOnDate = emp.shifts.find(s => s.date === date);
      if (shiftOnDate) {
        counts[shiftOnDate.shift] = (counts[shiftOnDate.shift] || 0) + 1;
      }
    });

    return counts;
  };

  const getEmployeesForDateAndShift = (date, shift) => {
    return shiftData.detailedData
      .filter(emp => {
        const shiftOnDate = emp.shifts.find(s => s.date === date);
        return shiftOnDate && shiftOnDate.shift === shift;
      })
      .map(emp => ({
        ...emp,
        shiftInfo: emp.shifts.find(s => s.date === date)
      }));
  };

  const dates = getAllDates();

  return (
    <div className="space-y-4">
      {/* Date Cards */}
      <div className="bg-white rounded-lg shadow-lg p-6">
        <h2 className="text-xl font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <Calendar className="w-5 h-5" />
          Date-wise Summary
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {dates.map(({ date, day }) => {
            const counts = getShiftCountsForDate(date);
            const total = Object.values(counts).reduce((a, b) => a + b, 0);

            return (
              <div
                key={date}
                onClick={() => setSelectedDate(selectedDate === date ? null : date)}
                className={`border-2 rounded-lg p-4 cursor-pointer transition-all hover:shadow-md ${
                  selectedDate === date ? 'border-blue-500 bg-blue-50' : 'border-gray-200'
                }`}
              >
                <div className="text-center mb-3">
                  <p className="font-bold text-lg text-gray-800">{day}</p>
                  <p className="text-sm text-gray-600">{date}</p>
                  <p className="text-2xl font-bold text-blue-600 mt-2">{total}</p>
                  <p className="text-xs text-gray-500">Total Employees</p>
                </div>

                <div className="space-y-1">
                  {Object.entries(counts).map(([shift, count]) => (
                    count > 0 && (
                      <div key={shift} className="flex justify-between text-xs">
                        <span className="text-gray-600">{shift.split(' ')[1]}</span>
                        <span className="font-semibold">{count}</span>
                      </div>
                    )
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Detailed Breakdown for Selected Date */}
      {selectedDate && (
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-4">
            Shift Details for {dates.find(d => d.date === selectedDate)?.day}, {selectedDate}
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {['Shift A (06:00-14:30)', 'Shift B (14:00-22:30)', 'Shift C (22:00-06:30)', 'General (09:00-17:30)'].map(shift => {
              const employees = getEmployeesForDateAndShift(selectedDate, shift);
              
              if (employees.length === 0) return null;

              return (
                <div key={shift} className={`border-2 rounded-lg p-4 ${getShiftColor(shift)}`}>
                  <h3 className="font-bold mb-3 flex items-center justify-between">
                    <span>{shift.split(' (')[0]}</span>
                    <span className="text-sm bg-white/50 px-2 py-1 rounded">{employees.length}</span>
                  </h3>

                  <div className="space-y-2">
                    {employees.map(emp => (
                      <div key={emp.employeeId} className="bg-white/50 rounded p-2">
                        <p className="font-semibold text-sm">{emp.name}</p>
                        <p className="text-xs opacity-75">
                          {emp.employeeId} • {emp.designation}
                        </p>
                        {emp.shiftInfo.isCurrentShift && (
                          <span className="text-xs bg-green-200 text-green-800 px-1 rounded mt-1 inline-block">Current</span>
                        )}
                        {emp.shiftInfo.isUpcomingShift && (
                          <span className="text-xs bg-blue-200 text-blue-800 px-1 rounded mt-1 inline-block">Upcoming</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default ShiftViewer;