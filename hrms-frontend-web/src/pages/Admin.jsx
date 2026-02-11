import React from 'react';
import { Routes, Route } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Dashboard from '../components/Dashboard';
import EmployeeList from '../components/EmployeeList';
import EmployeeForm from '../components/EmployeeForm';
import LeaveList from '../components/LeaveList';
import ODList from '../components/ODList';
import Attendance from '../components/Attendance';
import ApproveOT from '../components/OTApproval';
import PunchMissedForm from '../components/PunchMissedForm';
import PunchMissedList from '../components/PunchMissedList';
import PayrollDownloadForm from '../components/PayrollDownloadForm';
import GenerateLetters from '../components/GenerateLetters';
import SetApprovalChain from '../components/SetApprovalChain';
import ODFlowSetup from '../components/ODFlowSetup';
import ODApprovals from '../components/ODApprovals';
import ApprovalPage from '../components/ApprovalPage';
import SetGeneralApprovals from '../components/SetGeneralApprovals';
import DailyAttendanceDashboard from '../components/DailyAttendanceDashboard';
import ShiftViewer from '../components/ShiftViewer';
import HRLeaveEntry from '../components/HRLeaveEntry';
import CompensatoryClaimsList from '../components/CompensatoryClaimsList';
import SalaryCompilation from '../components/SalaryCompilation';
import AWIList from '../components/AWIList';
import LeaveCount from '../components/LeaveBalanceManager';
import ManagerManagement from '../components/ManagerManagement';

function Admin() {
  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <div className="flex-1 pt-16">
        <Routes>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="employees" element={<EmployeeList />} />
          <Route path="add-employee" element={<EmployeeForm />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="approve-leave" element={<LeaveList />} />
          <Route path="approve-od" element={<ODList />} />
          <Route path="approve-ot" element={<ApproveOT />} />
          <Route path="punch-missed" element={<PunchMissedForm />} />
          <Route path="approve-punch-missed" element={<PunchMissedList />} />
          <Route path="payroll-download" element={<PayrollDownloadForm />} />
          <Route path="/generate-letters" element={<GenerateLetters />} />
          <Route path="/set-approval-chain" element={<SetApprovalChain />} />
          <Route path="/od-flow-setup" element={<ODFlowSetup />} />
          <Route path="/od-approval-page" element={<ODApprovals />} />
          <Route path="/approval-page" element={<ApprovalPage />} />
          <Route path="/general-approval" element={<SetGeneralApprovals />} />
          <Route path="/daily-attendance" element={<DailyAttendanceDashboard />} />
          <Route path="/shift-viewer" element={<ShiftViewer/>} />
          <Route path="/hr-leave-entry" element={<HRLeaveEntry/>} />
          <Route path="/compensatory-list" element={<CompensatoryClaimsList/>} />
          <Route path="/salary-compilation" element={<SalaryCompilation/>} />
          <Route path="/awi-list" element={<AWIList/>} />
          <Route path="/leave-count" element={<LeaveCount/>} />
          <Route path="/manager-management" element={<ManagerManagement/>} />
        </Routes>
      </div>
    </div>
  );
}

export default Admin;