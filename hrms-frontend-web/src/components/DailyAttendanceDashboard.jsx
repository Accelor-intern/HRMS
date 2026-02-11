import React, { useState, useEffect, useRef } from 'react';
import { Download, Calendar, UserX, Briefcase } from 'lucide-react';

const DailyAttendanceDashboard = () => {
  const [leaves, setLeaves] = useState([]);
  const [ods, setOds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date());
  const printRef = useRef(null);

  useEffect(() => {
    fetchTodayData();
  }, []);

const fetchTodayData = async () => {
  setLoading(true);
  
  try {
    console.log('🔄 Fetching leaves...');
    const leavesResponse = await fetch('http://52.66.243.94/api/dailyattendancedashboard/leaves/today');
    
    console.log('📊 Leaves Response Status:', leavesResponse.status);
    console.log('📊 Leaves Response Headers:', leavesResponse.headers.get('content-type'));
    
    if (!leavesResponse.ok) {
      const text = await leavesResponse.text();
      console.error('❌ Leaves Response Body:', text);
      throw new Error(`Leaves API ${leavesResponse.status}: ${text.substring(0, 200)}`);
    }

    console.log('🔄 Fetching ODs...');
    const odsResponse = await fetch('http://52.66.243.94/api/dailyattendancedashboard/ods/today');
    
    console.log('📊 ODs Response Status:', odsResponse.status);
    console.log('📊 ODs Response Headers:', odsResponse.headers.get('content-type'));
    
    if (!odsResponse.ok) {
      const text = await odsResponse.text();
      console.error('❌ ODs Response Body:', text);
      throw new Error(`ODs API ${odsResponse.status}: ${text.substring(0, 200)}`);
    }

    const leavesData = await leavesResponse.json();
    const odsData = await odsResponse.json();

    console.log('✅ Leaves Data:', leavesData);
    console.log('✅ ODs Data:', odsData);

    setLeaves(leavesData);
    setOds(odsData);
    
  } catch (error) {
    console.error('🔴 Error fetching attendance data:', error);
    console.error('🔴 Error stack:', error.stack);
    alert(`Failed to load data:\n${error.message}`);
  } finally {
    setLoading(false);
  }
};

const getLeaveStatus = (leave) => {
  // ✨ NEW: Emergency leaves are always "Unplanned"
  if (leave.genre === 'emergency') {
    return { status: 'Unplanned', color: 'bg-red-100 text-red-800' };
  }

  // ✨ Handle HR direct entries
  if (leave.hrEntry === true) {
    return { status: 'HR Entry', color: 'bg-blue-100 text-blue-800' };
  }

  // ✨ Handle approved status directly
  if (leave.status === 'Approved') {
    return { status: 'Approved', color: 'bg-green-100 text-green-800' };
  }

  // Check approval chain for backward compatibility
  if (leave.approvalChain && leave.approvalChain.length > 0) {
    const firstApprover = leave.approvalChain[0];
    if (firstApprover.status === 'Approved') {
      return { status: 'Planned', color: 'bg-green-100 text-green-800' };
    } else if (firstApprover.status === 'Pending') {
      return { status: 'Unplanned', color: 'bg-red-100 text-red-800' };
    }
  }

  // ✨ Handle pending status
  if (leave.status === 'Pending') {
    return { status: 'Pending', color: 'bg-yellow-100 text-yellow-800' };
  }

  return { status: 'Unknown', color: 'bg-gray-100 text-gray-800' };
};

const getLeaveDetails = (leave) => {
  console.log('🔍 getLeaveDetails called for:', {
    employeeId: leave.employeeId,
    name: leave.name,
    genre: leave.genre,
    fromDuration: leave.fromDuration,
    fromSession: leave.fromSession,
    from: leave.from,
    to: leave.to
  });

  // ✨ FIXED: Handle emergency leaves with proper duration display
  if (leave.genre === 'emergency') {
    // ✨ NEW: Determine if it's short or half based on session type
    if (leave.fromSession) {
      // Short leave sessions: morning, midday, evening
      if (['morning', 'midday', 'evening'].includes(leave.fromSession)) {
        return `Short (${leave.fromSession})`;
      }
      // Half leave sessions: forenoon, afternoon
      else if (['forenoon', 'afternoon'].includes(leave.fromSession)) {
        return `Half (${leave.fromSession})`;
      }
    }
    
    // Check for fromDuration explicitly
    if (leave.fromDuration === 'half' && leave.fromSession) {
      return `Half (${leave.fromSession})`;
    } else if (leave.fromDuration === 'short' && leave.fromSession) {
      return `Short (${leave.fromSession})`;
    } else if (leave.fromDuration === 'full') {
      return 'Full';
    }
    
    // Check if dates are same (single day)
    if (leave.from && leave.to && leave.from === leave.to) {
      return 'Single Day';
    } else if (leave.from && !leave.to) {
      return 'Single Day';
    }
    
    // Final fallback
    return 'Emergency';
  }
  
  // Handle other genres normally
  let details = leave.genre.charAt(0).toUpperCase() + leave.genre.slice(1);
  
  if (leave.genre === 'half') {
    details += ` (${leave.fromSession || ''})`;
  } else if (leave.genre === 'short') {
    details += ` (${leave.fromSession || leave.toSession || ''})`;
  } else if (leave.genre === 'multiple') {
    details += ' Days';
  }
  
  return details;
};

  // ✨ NEW: Function to display leave type properly
  const getLeaveTypeDisplay = (leave) => {
    // For emergency genre, show the actual leave type (not "Emergency")
    if (leave.genre === 'emergency') {
      // If leaveType is "Emergency", show "Unplanned Leave"
      if (leave.leaveType === 'Emergency') {
        return 'Unplanned Leave';
      }
      // Otherwise show the actual leave type
      return leave.leaveType;
    }
    
    // For other genres, show the leave type as is
    return leave.leaveType;
  };

 const getOdDetails = (od) => {
  let details = od.odType ? od.odType.charAt(0).toUpperCase() + od.odType.slice(1) : '';
  if (od.subtype) {
    details += ` - ${od.subtype.charAt(0).toUpperCase() + od.subtype.slice(1)}`;
  }
  return details;
};

  const handlePrint = (format) => {
    const printWindow = window.open('', '_blank');
    const title = `Attendance Report - ${currentDate.toLocaleDateString()}`;
    
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${title}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { 
              font-family: Arial, sans-serif; 
              padding: 20px;
              background: white;
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
              padding-bottom: 20px;
              border-bottom: 3px solid #2563eb;
            }
            .header h1 {
              color: #1e40af;
              font-size: 28px;
              margin-bottom: 10px;
            }
            .header p {
              color: #4b5563;
              font-size: 16px;
            }
            .summary {
              display: flex;
              gap: 20px;
              margin-bottom: 30px;
            }
            .summary-card {
              flex: 1;
              padding: 15px;
              border-radius: 8px;
              border-left: 4px solid;
            }
            .summary-card.leaves {
              background: #dbeafe;
              border-color: #2563eb;
            }
            .summary-card.ods {
              background: #e9d5ff;
              border-color: #9333ea;
            }
            .summary-card h3 {
              font-size: 14px;
              margin-bottom: 5px;
            }
            .summary-card .count {
              font-size: 32px;
              font-weight: bold;
            }
            .section {
              margin-bottom: 40px;
            }
            .section-title {
              font-size: 20px;
              font-weight: bold;
              color: #1f2937;
              margin-bottom: 15px;
              padding-bottom: 10px;
              border-bottom: 2px solid #e5e7eb;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 20px;
            }
            th {
              background-color: #f3f4f6;
              padding: 12px;
              text-align: left;
              font-size: 13px;
              font-weight: 600;
              color: #374151;
              border: 1px solid #d1d5db;
            }
            td {
              padding: 10px 12px;
              font-size: 13px;
              color: #1f2937;
              border: 1px solid #d1d5db;
            }
            tr:nth-child(even) {
              background-color: #f9fafb;
            }
            .status-badge {
              display: inline-block;
              padding: 4px 12px;
              border-radius: 12px;
              font-size: 12px;
              font-weight: 600;
            }
            .status-planned {
              background-color: #d1fae5;
              color: #065f46;
            }
            .status-approved {
              background-color: #d1fae5;
              color: #065f46;
            }
            .status-unplanned {
              background-color: #fee2e2;
              color: #991b1b;
            }
            .status-pending {
              background-color: #fef3c7;
              color: #92400e;
            }
            /* ✨ HR Entry status */
            .status-hr {
              background-color: #dbeafe;
              color: #1e40af;
            }
            .status-unknown {
              background-color: #f3f4f6;
              color: #4b5563;
            }
            .no-data {
              text-align: center;
              padding: 40px;
              color: #6b7280;
              font-style: italic;
            }
            @media print {
              body { padding: 10px; }
              .no-print { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>Daily Attendance Dashboard</h1>
            <p>${currentDate.toLocaleDateString('en-US', { 
              weekday: 'long', 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}</p>
          </div>
          
          <div class="summary">
            <div class="summary-card leaves">
              <h3>Employees on Leave</h3>
              <div class="count">${leaves.length}</div>
            </div>
            <div class="summary-card ods">
              <h3>Employees on OD</h3>
              <div class="count">${ods.length}</div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">Employees on Leave Today</div>
            ${leaves.length === 0 ? '<div class="no-data">No employees on leave today</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Employee ID</th>
                    <th>Name</th>
                    <th>Designation</th>
                    <th>Leave Type</th>
                    <th>Duration</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${leaves.map((leave, index) => {
                    const leaveStatus = getLeaveStatus(leave);
                    return `
                      <tr>
                        <td>${index + 1}</td>
                        <td>${leave.employeeId}</td>
                        <td><strong>${leave.name}</strong></td>
                        <td>${leave.designation}</td>
                        <td>${getLeaveTypeDisplay(leave)}</td>
                        <td>${getLeaveDetails(leave)}</td>
                        <td>
                          <span class="status-badge status-${leaveStatus.status.toLowerCase().replace(' ', '-')}">
                            ${leaveStatus.status}
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            `}
          </div>

          <div class="section">
            <div class="section-title">Employees on OD Today</div>
            ${ods.length === 0 ? '<div class="no-data">No employees on OD today</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Employee ID</th>
                    <th>Name</th>
                    <th>Designation</th>
                    <th>OD Type</th>
                    <th>Purpose</th>
                    <th>Duration</th>
                    <th>Place</th>
                  </tr>
                </thead>
                <tbody>
                  ${ods.map((od, index) => `
                    <tr>
                      <td>${index + 1}</td>
                      <td>${od.employeeId}</td>
                      <td><strong>${od.name}</strong></td>
                      <td>${od.designation}</td>
                      <td>${getOdDetails(od)}</td>
                      <td>${od.purpose}</td>
                      <td>${od.numberOfDays} ${od.numberOfDays === 1 ? 'day' : 'days'}</td>
                      <td>${od.placeUnitVisit}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </body>
      </html>
    `);
    
    printWindow.document.close();
    
    setTimeout(() => {
      if (format === 'pdf') {
        printWindow.print();
      } else if (format === 'jpg') {
        printWindow.print();
      }
    }, 250);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading attendance data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Calendar className="w-8 h-8 text-blue-600" />
              <div>
                <h1 className="text-2xl font-bold text-gray-800">
                  Daily Attendance Dashboard
                </h1>
                <p className="text-gray-600 mt-1">
                  {currentDate.toLocaleDateString('en-US', { 
                    weekday: 'long', 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric' 
                  })}
                </p>
              </div>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => handlePrint('pdf')}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Download PDF
              </button>
              <button
                onClick={() => handlePrint('jpg')}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Download JPG
              </button>
            </div>
          </div>
          
          {/* Summary Cards */}
          <div className="grid grid-cols-2 gap-4 mt-6">
            <div className="bg-blue-50 rounded-lg p-4 border-l-4 border-blue-600">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-blue-600 font-medium">Employees on Leave</p>
                  <p className="text-3xl font-bold text-blue-800 mt-1">{leaves.length}</p>
                </div>
                <UserX className="w-10 h-10 text-blue-400" />
              </div>
            </div>
            <div className="bg-purple-50 rounded-lg p-4 border-l-4 border-purple-600">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-purple-600 font-medium">Employees on OD</p>
                  <p className="text-3xl font-bold text-purple-800 mt-1">{ods.length}</p>
                </div>
                <Briefcase className="w-10 h-10 text-purple-400" />
              </div>
            </div>
          </div>
        </div>

        {/* Dashboard Content */}
        <div ref={printRef} className="bg-white rounded-lg shadow-sm p-6">
          {/* Leaves Table */}
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <UserX className="w-6 h-6 text-blue-600" />
              <h2 className="text-xl font-bold text-gray-800">Employees on Leave Today</h2>
            </div>
            
            {leaves.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                No employees on leave today
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-blue-50">
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        S.No
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Employee ID
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Name
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Designation
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Leave Type
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Duration
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaves.map((leave, index) => {
                      const leaveStatus = getLeaveStatus(leave);
                      return (
                        <tr key={leave._id} className="hover:bg-gray-50">
                          <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                            {index + 1}
                          </td>
                          <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                            {leave.employeeId}
                          </td>
                          <td className="border border-gray-300 px-4 py-3 text-sm font-medium text-gray-900">
                            {leave.name}
                          </td>
                          <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                            {leave.designation}
                          </td>
                          <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                            {getLeaveTypeDisplay(leave)}
                          </td>
                          <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                            {getLeaveDetails(leave)}
                          </td>
                          <td className="border border-gray-300 px-4 py-3">
                            <span className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold ${leaveStatus.color}`}>
                              {leaveStatus.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* OD Table */}
          <div>
            <div className="flex items-center gap-2 mb-4">
              <Briefcase className="w-6 h-6 text-purple-600" />
              <h2 className="text-xl font-bold text-gray-800">Employees on OD Today</h2>
            </div>
            
            {ods.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                No employees on OD today
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-purple-50">
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        S.No
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Employee ID
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Name
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Designation
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        OD Type
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Purpose
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Duration
                      </th>
                      <th className="border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-700">
                        Place
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ods.map((od, index) => (
                      <tr key={od._id} className="hover:bg-gray-50">
                        <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                          {index + 1}
                        </td>
                        <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                          {od.employeeId}
                        </td>
                        <td className="border border-gray-300 px-4 py-3 text-sm font-medium text-gray-900">
                          {od.name}
                        </td>
                        <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                          {od.designation}
                        </td>
                        <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                          {getOdDetails(od)}
                        </td>
                        <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                          {od.purpose}
                        </td>
                        <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                          {od.numberOfDays} {od.numberOfDays === 1 ? 'day' : 'days'}
                        </td>
                        <td className="border border-gray-300 px-4 py-3 text-sm text-gray-700">
                          {od.placeUnitVisit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DailyAttendanceDashboard;