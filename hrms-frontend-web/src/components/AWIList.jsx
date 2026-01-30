import React, { useState, useEffect } from 'react';
import { AlertCircle, Users, Clock, RefreshCw, Filter, Building2 } from 'lucide-react';

const AWIList = () => {
  const [loading, setLoading] = useState(true);
  const [awiData, setAwiData] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  

  // Auto-refresh every 30 minutes (1800000 ms)
  const AUTO_REFRESH_INTERVAL = 30 * 60 * 1000;

  useEffect(() => {
    fetchAWIData();
    
    // Set up auto-refresh
    const intervalId = setInterval(() => {
      console.log('🔄 Auto-refreshing AWI list...');
      fetchAWIData();
    }, AUTO_REFRESH_INTERVAL);

    return () => clearInterval(intervalId);
  }, [selectedDepartment]);

 const fetchAWIData = async () => {
  try {
    setLoading(true);
    const token = localStorage.getItem('token');
    const deptParam = selectedDepartment !== 'all' ? `?departmentId=${selectedDepartment}` : '';
    
    // ✅ Use environment variable
    const response = await fetch(
      `${import.meta.env.VITE_APP_API_URL}/employees/awi-list${deptParam}`,
      {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }
    );

    if (!response.ok) {
      throw new Error('Failed to fetch AWI data');
    }

    const data = await response.json();
    setAwiData(data);
    setDepartments(data.departments || []);
    setLastUpdated(new Date());
    setError('');
  } catch (err) {
    setError('Failed to fetch AWI data: ' + err.message);
    console.error('❌ Error fetching AWI:', err);
  } finally {
    setLoading(false);
  }
};

  const handleRefresh = () => {
    console.log('🔄 Manual refresh triggered');
    fetchAWIData();
  };

  if (loading && !awiData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-100 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="w-12 h-12 animate-spin text-red-600 mx-auto mb-4" />
          <p className="text-gray-600">Loading AWI data...</p>
        </div>
      </div>
    );
  }

  if (error && !awiData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-800 text-center mb-2">Error</h2>
          <p className="text-gray-600 text-center">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-100 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-800 flex items-center gap-3">
                <AlertCircle className="w-8 h-8 text-red-600" />
                AWI List (Absent Without Information)
              </h1>
              <p className="text-gray-600 mt-2">
                Date: <span className="font-semibold">{awiData?.date}</span> | 
                Time: <span className="font-semibold">{"00:01:23"}</span>
              </p>
            </div>
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="flex items-center gap-2 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="flex items-center gap-4 text-sm text-gray-600">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4" />
              <span>Total AWI: <span className="font-semibold text-red-600">{ 0}</span></span>
            </div>
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              <span>Genuine AWI: <span className="font-semibold text-red-600">{awiData?.genuineAWI?.length || 0}</span></span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4" />
              <span>Filtered (Shift Not Started): <span className="font-semibold text-gray-500">{awiData?.filteredOut || 0}</span></span>
            </div>
          </div>

          {lastUpdated && (
            <p className="text-xs text-gray-500 mt-2">
              Last updated: {lastUpdated.toLocaleTimeString()}
            </p>
          )}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-lg shadow-lg p-4 mb-4">
          <div className="flex items-center gap-2 mb-4">
            <Filter className="w-5 h-5 text-gray-600" />
            <h2 className="text-xl font-semibold text-gray-800">Filters</h2>
          </div>

          <div className="flex items-center gap-4">
            <label className="text-sm font-medium text-gray-700">Department:</label>
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
            >
              <option value="all">All Departments</option>
              {departments.map(dept => (
                <option key={dept._id} value={dept._id}>{dept.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* AWI List Table */}
        {loading && (
          <div className="bg-white rounded-lg shadow-lg p-8 text-center">
            <RefreshCw className="w-12 h-12 animate-spin text-red-600 mx-auto mb-4" />
            <p className="text-gray-600">Refreshing data...</p>
          </div>
        )}

        {!loading && awiData?.genuineAWI?.length === 0 && (
          <div className="bg-white rounded-lg shadow-lg p-8 text-center">
            <div className="text-green-600 mb-4">
              <svg className="w-16 h-16 mx-auto" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-800 mb-2">No Genuine AWI Found</h3>
            <p className="text-gray-600">All employees are accounted for!</p>
          </div>
        )}

        {!loading && awiData?.genuineAWI?.length > 0 && (
          <div className="bg-white rounded-lg shadow-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-red-100 border-b-2 border-red-300">
                    <th className="p-3 text-left font-semibold text-gray-700">S.No</th>
                    <th className="p-3 text-left font-semibold text-gray-700">Employee ID</th>
                    <th className="p-3 text-left font-semibold text-gray-700">Name</th>
                    <th className="p-3 text-left font-semibold text-gray-700">Designation</th>
                    <th className="p-3 text-left font-semibold text-gray-700">Department</th>
                    <th className="p-3 text-left font-semibold text-gray-700">Shift</th>
                    <th className="p-3 text-center font-semibold text-gray-700">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {awiData.genuineAWI.map((emp, index) => (
                    <tr key={emp.employeeId} className="border-b border-gray-200 hover:bg-red-50">
                      <td className="p-3 text-center text-gray-600 font-medium">{index + 1}</td>
                      <td className="p-3 font-medium text-gray-800">{emp.employeeId}</td>
                      <td className="p-3 text-gray-800">{emp.name}</td>
                      <td className="p-3 text-gray-600">{emp.designation}</td>
                      <td className="p-3 text-gray-600">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4" />
                          {emp.department?.name || 'N/A'}
                        </div>
                      </td>
                      <td className="p-3 text-gray-600">{emp.shift}</td>
                      <td className="p-3 text-center">
                        <span className="px-3 py-1 bg-red-100 text-red-800 rounded-full text-sm font-semibold">
                          AWI
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Info Box */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mt-6">
          <h3 className="text-sm font-semibold text-blue-800 mb-2">ℹ️ How it works:</h3>
          <ul className="text-sm text-blue-700 space-y-1">
            <li>• This list shows employees marked as AWI whose shift has already started</li>
            <li>• Employees whose shift hasn't started yet are automatically filtered out</li>
            <li>• The list auto-refreshes every 30 minutes to reflect latest attendance data</li>
            <li>• When an employee punches in, they'll be removed from this list in the next refresh</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default AWIList;