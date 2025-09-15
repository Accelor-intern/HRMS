import React, { useState, useEffect, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import axios from 'axios';
import { toast } from 'react-toastify';

const ApprovalPage = () => {
  const { user, loading: authLoading } = useContext(AuthContext);
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [status, setStatus] = useState('Approved');
  const [remarks, setRemarks] = useState('');
  const [approvedDates, setApprovedDates] = useState([]);
  const [rejectedDates, setRejectedDates] = useState([]);

  useEffect(() => {
    if (!authLoading && user) {
      fetchApprovals();
    }
  }, [authLoading, user]);

  const fetchApprovals = async () => {
    try {
      const response = await axios.get(`${import.meta.env.VITE_APP_API_URL}/leaves/my-approvals`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, // Add auth header
      });
      console.log("API Response:", response.data);
      setApprovals(response.data.leaves || []);
    } catch (err) {
      console.error("Fetch approvals error:", err.response ? err.response.data : err.message);
      toast.error('Failed to fetch approvals. Check server connection or authentication.');
      setApprovals([]);
    } finally {
      setLoading(false);
    }
  };

  const handleApproveReject = async (leaveId) => {
    if (!status || (status === 'Rejected' && !remarks.trim())) {
      toast.error('Remarks are required for rejection');
      return;
    }

    try {
      const response = await axios.put(`${import.meta.env.VITE_APP_API_URL}/leaves/${leaveId}/approve`, {
        status,
        remarks: status === 'Rejected' ? remarks : '',
        approvedDates,
        rejectedDates,
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, // Add auth header
      });
      toast.success(`Leave ${status.toLowerCase()} successfully`);
      setSelectedLeave(null);
      fetchApprovals();
    } catch (err) {
      toast.error('Failed to process approval');
    }
  };

  if (loading || authLoading || !user) return <div>Loading...</div>;

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold mb-4">My Approvals</h1>
      {approvals.length === 0 ? (
        <p>No pending approvals for you.</p>
      ) : (
        <div>
          {approvals.map((leave) => {
            const approvalChain = leave.approvalChain || [];
            const currentIndex = approvalChain.findIndex(chain => chain.approver?._id?.toString() === user.id);
            const isLastApprover = currentIndex === approvalChain.length - 1;

            return (
              <div key={leave._id} className="border p-4 mb-4 rounded">
                <h2 className="text-lg font-semibold">Request by {leave.name}</h2>
                <p>Leave Type: {leave.leaveType}</p>
                <p>From: {new Date(leave.fullDay.from).toLocaleDateString()}</p>
                <p>To: {leave.fullDay.to ? new Date(leave.fullDay.to).toLocaleDateString() : 'N/A'}</p>
                <button
                  onClick={() => setSelectedLeave(leave)}
                  className="mt-2 bg-blue-500 text-white px-4 py-2 rounded"
                >
                  Review
                </button>
              </div>
            );
          })}
        </div>
      )}

      {selectedLeave && (
        <div className="fixed inset-0 bg-gray-800 bg-opacity-50 flex items-center justify-center">
          <div className="bg-white p-6 rounded shadow-lg w-1/2">
            <h2 className="text-xl font-bold mb-4">Review Leave Request</h2>
            <p>Employee: {selectedLeave.name}</p>
            <p>Leave Type: {selectedLeave.leaveType}</p>
            <p>From: {new Date(selectedLeave.fullDay.from).toLocaleDateString()}</p>
            <p>To: {selectedLeave.fullDay.to ? new Date(selectedLeave.fullDay.to).toLocaleDateString() : 'N/A'}</p>
            <p>Reason: {selectedLeave.reason}</p>

            <div className="mt-4">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="border p-2 rounded"
              >
                <option value="Approved">Approve</option>
                <option value="Rejected">Reject</option>
              </select>
              {status === 'Rejected' && (
                <textarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Enter remarks"
                  className="border p-2 mt-2 w-full rounded"
                />
              )}
            </div>

            <div className="mt-4">
              <button
                onClick={() => handleApproveReject(selectedLeave._id)}
                className="bg-green-500 text-white px-4 py-2 rounded mr-2"
              >
                Submit
              </button>
              <button
                onClick={() => setSelectedLeave(null)}
                className="bg-gray-500 text-white px-4 py-2 rounded"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ApprovalPage;