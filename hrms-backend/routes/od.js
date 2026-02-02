import express from 'express';
import mongoose from 'mongoose';
import OD from '../models/OD.js';
import Employee from '../models/Employee.js';
import Notification from '../models/Notification.js';
import Audit from '../models/Audit.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import Department from '../models/Department.js';
const router = express.Router();
import { sendPushNotification } from '../utils/fcmHelper.js';

// // Dedicated router function for POST / (Submit OD)
// router.post('/', auth, async (req, res) => {
//   try {
//     const user = await Employee.findById(req.user.id).populate('department');
//     if (!user) {
//       return res.status(404).json({ message: 'Employee not found' });
//     }
//     if (!user.designation) {
//       return res.status(400).json({ message: 'Employee designation is required' });
//     }
//     if (!user.department) {
//       return res.status(400).json({ message: 'Employee department is required' });
//     }

//     const { dateOut, dateIn, timeOut, timeIn, purpose, placeUnitVisit, odType, subtype, numberOfDays, estimatedTime } = req.body;
//     if (!dateOut || !dateIn || !purpose || !placeUnitVisit || !odType) {
//       return res.status(400).json({ message: 'All required fields must be provided' });
//     }
//     if (odType !== 'hour' && !subtype) {
//       return res.status(400).json({ message: 'Subtype (local/outstation) is required for single or multiple day OD' });
//     }

//     const today = new Date();
//     today.setHours(0, 0, 0, 0);
//     const outDate = new Date(dateOut);
//     if (outDate < today) {
//       return res.status(400).json({ message: 'Date Out cannot be in the past' });
//     }
//     if (new Date(dateIn) < outDate) {
//       return res.status(400).json({ message: 'Date In cannot be before Date Out' });
//     }

//     // Fetch the employee's approval flow based on odType and subtype
//     const approvalFlow = user.odApprovalFlows.find(flow => 
//       flow.odType === (odType === 'hour' ? 'hour' : odType) && 
//       flow.subtype === (odType === 'hour' ? null : subtype)
//     ) || { approvalChain: [] };

//     // Dynamically create status object based on approval chain
//     const status = new Map();
//     approvalFlow.approvalChain.forEach((chain, index) => {
//       const level = `level${index + 1}`;
//       status.set(level, { status: 'Pending', approverId: chain.approver });
//     });

//     // Initialize statusHistory with the first approver
//     const statusHistory = [{
//       stage: 'initial',
//       status: 'Pending',
//       reason: 'OD request submitted',
//       changedBy: user._id,
//       changedAt: new Date()
//     }];

//     const od = new OD({
//       employeeId: user.employeeId,
//       employee: user._id,
//       name: user.name,
//       designation: user.designation,
//       department: user.department,
//       dateOut,
//       dateIn,
//       timeOut,
//       timeIn,
//       purpose,
//       placeUnitVisit,
//       odType,
//       subtype,
//       numberOfDays,
//       estimatedTime,
//       initialStatus: 'Pending',
//       status,
//       statusHistory
//     });

//     await od.save();

//     // Notify the first approver in the chain
//     if (approvalFlow.approvalChain.length > 0) {
//       const firstApprover = await Employee.findById(approvalFlow.approvalChain[0].approver);
//       if (firstApprover) {
//         await Notification.create({
//           userId: firstApprover.employeeId,
//           message: `OD request from ${user.name} awaiting your approval`
//         });
//         if (global._io) {
//           global._io.to(firstApprover.employeeId).emit('notification', {
//             message: `OD request from ${user.name} awaiting your approval`
//           });
//         }
//       }
//     }

//     res.json(od);
//   } catch (err) {
//     console.error("OD submission error:", err.stack);
//     res.status(500).json({ message: "Server error", error: err.message });
//   }
// });


//router function 2 improvised gatepass one

// router.post('/', auth, async (req, res) => {
//   try {
//     const user = await Employee.findById(req.user.id).populate('department');
//     if (!user) {
//       return res.status(404).json({ message: 'Employee not found' });
//     }
//     if (!user.designation) {
//       return res.status(400).json({ message: 'Employee designation is required' });
//     }
//     if (!user.department) {
//       return res.status(400).json({ message: 'Employee department is required' });
//     }

//     const { dateOut, dateIn, timeOut, timeIn, purpose, placeUnitVisit, odType, subtype, numberOfDays, estimatedTime } = req.body;
//     if (!dateOut || !dateIn || !purpose || !placeUnitVisit || !odType) {
//       return res.status(400).json({ message: 'All required fields must be provided' });
//     }
//     if (odType !== 'hour' && !subtype) {
//       return res.status(400).json({ message: 'Subtype (local/outstation) is required for single or multiple day OD' });
//     }

//     const today = new Date();
//     today.setHours(0, 0, 0, 0);
//     const outDate = new Date(dateOut);
//     if (outDate < today) {
//       return res.status(400).json({ message: 'Date Out cannot be in the past' });
//     }
//     if (new Date(dateIn) < outDate) {
//       return res.status(400).json({ message: 'Date In cannot be before Date Out' });
//     }

//     // Determine if we need gatepass flow
//     let useGatepassFlow = false;
//     let finalApprovalChain = [];

//     // Check if odType is hour
//     if (odType === 'hour') {
//       useGatepassFlow = true;
//     } else {
//       // Check if it's a regular day (not Sunday) and within office hours
//       const isSunday = outDate.getDay() === 0;
//       const timeOutDate = new Date(`${dateOut}T${timeOut}`);
//       const startOfficeHours = new Date(timeOutDate);
//       startOfficeHours.setHours(9, 0, 0, 0);
//       const endOfficeHours = new Date(timeOutDate);
//       endOfficeHours.setHours(17, 30, 0, 0);

//       if (!isSunday && timeOutDate >= startOfficeHours && timeOutDate <= endOfficeHours) {
//         useGatepassFlow = true;
//       }
//     }

//     // Fetch the employee's approval flows
//     const gatepassFlow = user.odApprovalFlows.find(flow => 
//       flow.odType === 'gatepass' && flow.subtype === null
//     ) || { approvalChain: [] };

//     const originalFlow = user.odApprovalFlows.find(flow => 
//       flow.odType === (odType === 'hour' ? 'hour' : odType) && 
//       flow.subtype === (odType === 'hour' ? null : subtype)
//     ) || { approvalChain: [] };

//     // Combine approval flows if gatepass is required
//     if (useGatepassFlow) {
//       finalApprovalChain = [...gatepassFlow.approvalChain, ...originalFlow.approvalChain];
//     } else {
//       finalApprovalChain = [...originalFlow.approvalChain];
//     }

//     // Dynamically create status object based on approval chain
//     const status = new Map();
//     finalApprovalChain.forEach((chain, index) => {
//       const level = `level${index + 1}`;
//       status.set(level, { status: 'Pending', approverId: chain.approver });
//     });

//     // Initialize statusHistory with the first approver
//     const statusHistory = [{
//       stage: 'initial',
//       status: 'Pending',
//       reason: 'OD request submitted',
//       changedBy: user._id,
//       changedAt: new Date()
//     }];

//     const od = new OD({
//       employeeId: user.employeeId,
//       employee: user._id,
//       name: user.name,
//       designation: user.designation,
//       department: user.department,
//       dateOut,
//       dateIn,
//       timeOut,
//       timeIn,
//       purpose,
//       placeUnitVisit,
//       odType,
//       subtype,
//       numberOfDays,
//       estimatedTime,
//       initialStatus: 'Pending',
//       status,
//       statusHistory
//     });

//     await od.save();

//     // Notify the first approver in the chain
//     if (finalApprovalChain.length > 0) {
//       const firstApprover = await Employee.findById(finalApprovalChain[0].approver);
//       if (firstApprover) {
//         await Notification.create({
//           userId: firstApprover.employeeId,
//           message: `OD request from ${user.name} awaiting your approval`
//         });
//         if (global._io) {
//           global._io.to(firstApprover.employeeId).emit('notification', {
//             message: `OD request from ${user.name} awaiting your approval`
//           });
//         }
//       }
//     }

//     res.json(od);
//   } catch (err) {
//     console.error("OD submission error:", err.stack);
//     res.status(500).json({ message: "Server error", error: err.message });
//   }
// });

router.post('/', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    if (!user.designation) {
      return res.status(400).json({ message: 'Employee designation is required' });
    }
    if (!user.department) {
      return res.status(400).json({ message: 'Employee department is required' });
    }

    const { dateOut, dateIn, timeOut, timeIn, purpose, placeUnitVisit, odType, subtype, numberOfDays, estimatedTime } = req.body;
    if (!dateOut || !dateIn || !purpose || !placeUnitVisit || !odType) {
      return res.status(400).json({ message: 'All required fields must be provided' });
    }
    if (odType !== 'hour' && !subtype) {
      return res.status(400).json({ message: 'Subtype (local/outstation) is required for single or multiple day OD' });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const outDate = new Date(dateOut);
const todayStr = today.toISOString().split('T')[0];

    if (outDate < today) {
      return res.status(400).json({ message: 'Date Out cannot be in the past' });
    }
    if (new Date(dateIn) < outDate) {
      return res.status(400).json({ message: 'Date In cannot be before Date Out' });
    }

    if (odType === 'single' && timeIn && timeOut) {
      const [outH, outM] = timeOut.split(':').map(Number);
      const [inH, inM] = timeIn.split(':').map(Number);
      const outMinutes = outH * 60 + outM;
      const inMinutes = inH * 60 + inM;
      if (inMinutes <= outMinutes) {
        return res.status(400).json({ message: 'Time In must be greater than Time Out for single day OD' });
      }
    }
    if (odType === 'hour' && estimatedTime) {
      const hours = parseInt(estimatedTime);
      if (isNaN(hours) || hours < 1 || hours > 7) {
        return res.status(400).json({ message: 'Estimated hours must be a whole number between 1 and 7' });
      }
    }

    // ... (existing validations)

// if (dateOut === todayStr && timeOut) {  // Fix: Check for today
//   const [outH, outM] = timeOut.split(':').map(Number);
//   const now = new Date();
//   const currentTimeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
//   const [currH, currM] = currentTimeStr.split(':').map(Number);
//   const outMinutes = outH * 60 + outM;
//   const currMinutes = currH * 60 + currM;
//   if (outMinutes < currMinutes) {
//     return res.status(400).json({ message: 'Time Out cannot be in the past if Date Out is today' });
//   }
// }
// ... (rest unchanged)

    // Determine if gatepass flow is required
    let useGatepassFlow = false;
    if (odType === 'hour') {
      useGatepassFlow = true;
    } else {
      const dateOutStr = outDate.toISOString().split('T')[0];
      const timeOutDate = new Date(`${dateOutStr}T${timeOut}`);
      const startOfficeHours = new Date(`${dateOutStr}T09:00`);
      const endOfficeHours = new Date(`${dateOutStr}T17:30`);
      if (!isNaN(timeOutDate) && timeOutDate >= startOfficeHours && timeOutDate <= endOfficeHours && outDate.getDay() !== 0) {
        useGatepassFlow = true;
      }
    }

    // Fetch approval flows
    const gatepassFlow = user.odApprovalFlows.find(flow => flow.odType === 'gatepass' && flow.subtype === null) || { approvalChain: [] };
    const odFlow = user.odApprovalFlows.find(flow => flow.odType === odType && flow.subtype === subtype) || { approvalChain: [] };

    // Combine flows if gatepass is required, allowing duplicate approvers
    let finalApprovalChain = [];
    if (useGatepassFlow) {
      finalApprovalChain = [...gatepassFlow.approvalChain, ...odFlow.approvalChain];
    } else {
      finalApprovalChain = [...odFlow.approvalChain];
    }

    // Dynamically create status object based on approval chain
    const status = new Map();
    finalApprovalChain.forEach((chain, index) => {
      const level = `level${index + 1}`;
      const levelStatus = index === 0 ? 'Pending' : 'N/A';  // Fix: Only first level Pending, others N/A
      status.set(level, { status: levelStatus, approverId: chain.approver });
    });

    // Initialize statusHistory
    const statusHistory = [{
      stage: 'initial',
      status: 'Pending',
      reason: 'OD request submitted',
      changedBy: user._id,
      changedAt: new Date()
    }];

    const od = new OD({
      employeeId: user.employeeId,
      employee: user._id,
      name: user.name,
      designation: user.designation,
      department: user.department,
      dateOut,
      dateIn,
      timeOut,
      timeIn,
      purpose,
      placeUnitVisit,
      odType,
      subtype,
      numberOfDays,
      estimatedTime,
      initialStatus: 'Pending',
      status,
      statusHistory
    });

    await od.save();

   // Inside router.post('/', auth, async (req, res) => {
// After await od.save();

// Notify ONLY the first approver (Level 1)
if (finalApprovalChain.length > 0) {
  const firstApprover = await Employee.findById(finalApprovalChain[0].approver);
  if (firstApprover) {
    await Notification.create({
      userId: firstApprover.employeeId,
      message: `OD request from ${user.name} awaiting your approval (Level 1)`
    });
    if (global._io) {
      global._io.to(firstApprover.employeeId).emit('notification', {
        message: `OD request from ${user.name} awaiting your approval (Level 1)`
      });
    }

  // 🔔 FCM PUSH NOTIFICATION
        if (firstApprover.fcmToken) {
          console.log(`📤 Sending FCM to ${firstApprover.name}: New OD Request from ${user.name}`);
          await sendPushNotification(
            firstApprover.fcmToken,
            "New OD Request",
            `From: ${user.name} | ID: ${user.employeeId}`,
            {
              type: "od_request_approval_pending",
              odId: od._id.toString(),
              employeeId: user.employeeId,
              action: "approve"
            }
          );
        }
      }
    }

    res.json(od);
  } catch (err) {
    console.error("OD submission error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

router.put('/:id/approve', auth, async (req, res) => {
  try {
    console.log('Received PUT /approve request:', req.params.id, 'body:', req.body, 'user:', req.user);

    const od = await OD.findById(req.params.id).populate("employee");
    if (!od) {
      console.log('OD not found:', req.params.id);
      return res.status(404).json({ message: "OD request not found" });
    }

    const user = await Employee.findById(req.user.id);
    if (!user) {
      console.log('User not found:', req.user.id);
      return res.status(404).json({ message: "User not found" });
    }

    const { requestedStatus, reason, level } = req.body;

    if (!level) {
      return res.status(400).json({ message: "Level is required" });
    }

    const levelInfo = od.status.get(level);
    if (!levelInfo) {
      console.log('Level not found:', level);
      return res.status(404).json({ message: "Specified level not found" });
    }

    if (levelInfo.approverId.toString() !== user._id.toString()) {
      console.log('User not authorized for level:', level, 'approverId:', levelInfo.approverId);
      return res.status(403).json({ message: "Not authorized for this level" });
    }

    // Determine the index of the current level to manage flow
    const levels = Array.from(od.status.keys()).sort((a, b) => 
      parseInt(a.replace('level', '')) - parseInt(b.replace('level', ''))
    );
    const lastLevel = levels[levels.length - 1];
    const currentIndex = levels.indexOf(level);

  // In router.put('/:id/approve')
console.log('DEBUG HR Check:', {
  level,
  lastLevel,
  userEmployeeId: user.employeeId,
  isHR: user.employeeId === '123456',
  isFinalLevel: level === lastLevel,
  isHRFinalLevel: level === lastLevel && user.employeeId === '123456'
});

const isHRFinalLevel = level === lastLevel && user.employeeId === '123456';

// Define valid requested statuses based on whether it's HR final level
let validRequestedStatuses;
if (isHRFinalLevel) {
  validRequestedStatuses = ["acknowledge", "undo"];
} else {
  validRequestedStatuses = ["approve", "reject", "undo"];
}

    if (!validRequestedStatuses.includes(requestedStatus)) {
  console.log('Invalid requested status:', requestedStatus, 'for level:', level, 'isHRFinalLevel:', isHRFinalLevel);
  return res.status(400).json({
    message: `Invalid action for ${isHRFinalLevel ? 'HR acknowledgment' : 'level ' + level}. Must be one of ${validRequestedStatuses.join(", ")}`,
  });
}

    // Check 30-day limit
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    if (new Date(od.dateOut) < thirtyDaysAgo) {
      console.log('30-day limit exceeded for OD:', od._id);
      return res.status(403).json({ message: "Cannot modify status after 30 days" });
    }

    if (requestedStatus === "approve" || requestedStatus === "reject" || requestedStatus === "acknowledge") {
      if (levelInfo.status !== "Pending") {
        console.log('Level not pending:', level, 'status:', levelInfo.status);
        return res.status(400).json({ message: "Cannot approve/reject/acknowledge non-pending level" });
      }
    } else if (requestedStatus === "undo") {
      if (levelInfo.status === "Pending") {
        console.log('Cannot undo pending level:', level);
        return res.status(400).json({ message: "Cannot undo a pending status" });
      }
      // Check if subsequent levels have been acted upon
      for (let i = currentIndex + 1; i < levels.length; i++) {
        const nextLevelStatus = od.status.get(levels[i]).status;
        if (nextLevelStatus !== "Pending" && nextLevelStatus !== "N/A") {
          console.log('Subsequent level acted upon:', levels[i], 'status:', nextLevelStatus);
          return res.status(403).json({ message: "Cannot undo because subsequent approvals have been made" });
        }
      }
    }

    // Map requested action to actual status based on gatepass stage
    const isGatepass = od.odType === 'hour' || 
      (new Date(od.dateOut).getDay() !== 0 && // Not Sunday
       new Date(`${od.dateOut.toISOString().split('T')[0]}T${od.timeOut}`) >= new Date(`${od.dateOut.toISOString().split('T')[0]}T09:00`) &&
       new Date(`${od.dateOut.toISOString().split('T')[0]}T${od.timeOut}`) <= new Date(`${od.dateOut.toISOString().split('T')[0]}T17:30`));
    const isGatepassLevel = isGatepass && (level === "level1" || level === "level2");

    let status;
    if (requestedStatus === "acknowledge") {
      status = "Acknowledged";
    } else if (requestedStatus === "approve") {
      status = isGatepassLevel ? "Allowed" : "Approved";
    } else if (requestedStatus === "reject") {
      if (!reason) {
        return res.status(400).json({ message: "Reason required for rejection" });
      }
      status = isGatepassLevel ? "Denied" : "Rejected";
    } else if (requestedStatus === "undo") {
      const currentStatus = levelInfo.status;
      if (currentStatus === "Allowed" || currentStatus === "Approved" || currentStatus === "Acknowledged") {
        if (!reason) {
          return res.status(400).json({ message: "Reason required for rejection" });
        }
        if (isHRFinalLevel) {
          status = "Rejected"; // HR can undo to Rejected
        } else {
          status = isGatepassLevel ? "Denied" : "Rejected";
        }
      } else if (currentStatus === "Denied" || currentStatus === "Rejected") {
        if (isHRFinalLevel) {
          status = "Acknowledged"; // HR can undo back to Acknowledged
        } else {
          status = isGatepassLevel ? "Allowed" : "Approved";
        }
      } else {
        return res.status(400).json({ message: "Invalid status for undo" });
      }
    }

    // Update the current level's status
    levelInfo.status = status;
    od.status.set(level, levelInfo);

    // Manage flow progression
    if (status === "Approved" || status === "Allowed" || status === "Acknowledged") {
      // Activate the next level if it exists
      if (currentIndex + 1 < levels.length) {
        const nextLevel = levels[currentIndex + 1];
        const nextInfo = od.status.get(nextLevel);
        if (nextInfo.status === "N/A" || nextInfo.status === "Pending") {
          nextInfo.status = "Pending";
          od.status.set(nextLevel, nextInfo);

          // Notify next approver
          const nextApprover = await Employee.findById(nextInfo.approverId);
          if (nextApprover) {
            // Check if next level is HR final level
            const isNextHRFinal = nextLevel === lastLevel && nextApprover.employeeId === '123456';
            const actionWord = isNextHRFinal ? "acknowledgment" : "approval";
            const msg = `OD request for ${od.name} has been ${status.toLowerCase()} by ${user.name} (${level.toUpperCase()}), now awaiting your ${actionWord} at ${nextLevel.toUpperCase()}.`;

            //In-app
            await Notification.create({
              userId: nextApprover.employeeId,
              message: msg,
            });

            //Socket-io
            if (global._io) {
              global._io.to(nextApprover.employeeId).emit("notification", { message: msg });
              console.log('Notification sent to next approver:', nextApprover.employeeId);
            }

           // 🔔 FCM PUSH
            if (nextApprover.fcmToken) {
              console.log(`📤 Sending FCM to Next Approver (${nextApprover.name}): OD Forwarded`);
              await sendPushNotification(
                nextApprover.fcmToken,
                "OD Request Pending",
                `From: ${od.name} | Approved by: ${user.name}`,
                {
                  type: "od_forwarded_for_approval",
                  odId: od._id.toString(),
                  currentApprover: user.name,
                  level: nextLevel,
                  action: "approve"
                }
              );
            }
          }
          console.log('Activated and notified next level:', nextLevel);
        }
      }
    } else if (status === "Rejected" || status === "Denied") {
      // Set all subsequent levels to "N/A" and notify if changed
      for (let i = currentIndex + 1; i < levels.length; i++) {
        const nextLevel = levels[i];
        const nextInfo = od.status.get(nextLevel);
        if (nextInfo.status !== "N/A") {
          // Notify the approver that their approval is no longer needed
          const nextApprover = await Employee.findById(nextInfo.approverId);
          if (nextApprover) {
            const msg = `OD request for ${od.name} has been ${status.toLowerCase()} by ${user.name} (${level.toUpperCase()}), approval no longer needed at ${nextLevel.toUpperCase()}.`;
            await Notification.create({
              userId: nextApprover.employeeId,
              message: msg,
            });
            if (global._io) {
              global._io.to(nextApprover.employeeId).emit("notification", { message: msg });
              console.log('Notification sent to subsequent approver:', nextApprover.employeeId);
            }
          }
          nextInfo.status = "N/A";
          od.status.set(nextLevel, nextInfo);
          console.log('Set and notified subsequent level to N/A:', nextLevel);
        }
      }
    }

    // Update initialStatus based on level
    if (level === lastLevel && (status === "Approved" || status === "Allowed" || status === "Rejected" || status === "Denied" || status === "Acknowledged")) {
      od.initialStatus = status;
    } else if (level === "level1" && (status === "Allowed" || status === "Denied")) {
      od.initialStatus = status; // Temporary for gatepass
    }

    // Add to status history
    od.statusHistory.push({
      stage: level,
      status,
      reason: reason || undefined,
      changedBy: user._id,
      changedAt: new Date(),
    });
    console.log('Added to statusHistory:', status, 'at', level);

    od.markModified('status');
    await od.save();
    console.log('OD saved successfully:', od._id);

    // Create audit log
    await Audit.create({
      user: user.employeeId,
      action: `${status} OD`,
      details: `${status} OD request for ${od.name} with reason: ${reason || "No reason provided"}`,
    });
    console.log('Audit log created');

    // Notify employee
    const employee = await Employee.findById(od.employee);
    if (employee) {
      const actionText = requestedStatus === "undo" ? "reverted to" : "has been";
      const message = `Your OD request ${actionText} ${status.toLowerCase()} by ${user.name} (${level.toUpperCase()}). Reason: ${reason || "No reason provided"}`;
      await Notification.create({
        userId: employee.employeeId,
        message,
      });
      if (global._io) {
        global._io.to(employee.employeeId).emit("notification", { message });
        console.log('Notification sent to employee:', employee.employeeId);
      }

     // 🔔 FCM PUSH TO EMPLOYEE
      if (employee.fcmToken) {
        let title = "OD Status Updated";
        let emoji = "ℹ️";
        
        if (status === "Approved" || status === "Allowed" || status === "Acknowledged") {
          title = "OD Approved ✅";
          emoji = "✅";
        } else if (status === "Rejected" || status === "Denied") {
          title = "OD Rejected ❌";
          emoji = "❌";
        }
        
        console.log(`📤 Sending FCM to Employee (${employee.name}): OD ${status}`);
        await sendPushNotification(
          employee.fcmToken,
          title,
          `${emoji} By: ${user.name} | Level: ${level.toUpperCase()}`,
          {
            type: `od_${status.toLowerCase()}`,
            odId: od._id.toString(),
            approverName: user.name,
            level: level,
            status: status,
            reason: reason || "No reason provided"
          }
        );
      }
    }


    // Notify admin of status change (except for Admin's own actions)
    const admin = await Employee.findOne({ loginType: "Admin" });
    if (admin && user.loginType !== "Admin") {
      let message;
      if (requestedStatus === "undo") {
        message = `OD request for ${od.name} has been reverted to ${status} by ${user.name} (${level.toUpperCase()}). Reason: ${reason || "No reason provided"}`;
      } else if (status === "Approved" || status === "Allowed" || status === "Acknowledged") {
        // Check if there's a next level
        const hasNextLevel = currentIndex + 1 < levels.length && od.status.get(levels[currentIndex + 1]).status === "Pending";
        message = hasNextLevel 
          ? `OD request for ${od.name} has been ${status.toLowerCase()} by ${user.name} (${level.toUpperCase()}), pending next level.` 
          : `OD request for ${od.name} has been ${status.toLowerCase()} by ${user.name} (${level.toUpperCase()}). Reason: ${reason || "No reason provided"}`;
      } else {
        message = `OD request for ${od.name} has been ${status.toLowerCase()} by ${user.name} (${level.toUpperCase()}). Reason: ${reason || "No reason provided"}`;
      }
      await Notification.create({
        userId: admin.employeeId,
        message,
      });
      if (global._io) {
        global._io.to(admin.employeeId).emit("notification", { message });
        console.log('Notification sent to admin:', admin.employeeId);
      }
    // 🔔 FCM PUSH TO ADMIN
      if (admin.fcmToken) {
        console.log(`📤 Sending FCM to Admin: OD ${status} by ${user.name}`);
        await sendPushNotification(
          admin.fcmToken,
          `OD ${status}`,
          `Employee: ${od.name} | By: ${user.name}`,
          {
            type: "od_status_update_admin",
            odId: od._id.toString(),
            employeeName: od.name,
            approverName: user.name,
            status: status,
            level: level
          }
        );
      }
    }

    console.log('PUT /approve completed successfully');
    res.json(od);
  } catch (err) {
    console.error("OD approval error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});



// Cancel OD request - Change to PUT for status update
router.put('/:id/cancel', auth, async (req, res) => {
  try {
    const od = await OD.findById(req.params.id).populate('employee');
    if (!od) {
      return res.status(404).json({ message: 'OD not found' });
    }

    const user = await Employee.findById(req.user.id);
    if (!user || user.loginType !== 'Employee' || od.employee._id.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized to cancel this OD' });
    }

    // Check if already cancelled, rejected, or denied
    if (['Cancelled', 'Rejected', 'Denied'].includes(od.initialStatus)) {
      return res.status(400).json({ message: `Cannot cancel OD with status: ${od.initialStatus}` });
    }

    // Set all levels to N/A
    for (const [level, info] of od.status.entries()) {
      info.status = 'N/A';
      od.status.set(level, info);
    }

    od.initialStatus = 'Cancelled';
    od.statusHistory.push({
      stage: 'initial',
      status: 'Cancelled',
      reason: 'Cancelled by employee',
      changedBy: user._id,
      changedAt: new Date()
    });

    od.markModified('status');
    await od.save();

    // Notify all approvers in the chain
    const levels = Array.from(od.status.keys()).sort((a, b) => 
      parseInt(a.replace('level', '')) - parseInt(b.replace('level', ''))
    );
    
    for (const level of levels) {
      const approverId = od.status.get(level).approverId;
      const approver = await Employee.findById(approverId);
      if (approver) {
        const msg = `OD request for ${od.name} has been cancelled by the employee.`;
        await Notification.create({
          userId: approver.employeeId,
          message: msg
        });
        if (global._io) {
          global._io.to(approver.employeeId).emit('notification', { message: msg });
        }
// 🔔 FCM PUSH
        if (approver.fcmToken) {
          console.log(`📤 Sending FCM to Approver (${approver.name}): OD Cancelled`);
          await sendPushNotification(
            approver.fcmToken,
            "OD Request Cancelled",
            `${od.name} cancelled their OD request`,
            {
              type: "od_cancelled",
              odId: od._id.toString(),
              employeeName: od.name
            }
          );
        }
      }
    }

    // Notify admin
    const admin = await Employee.findOne({ loginType: 'Admin' });
    if (admin) {
      await Notification.create({
        userId: admin.employeeId,
        message: `OD request for ${od.name} has been cancelled by the employee.`
      });
      if (global._io) {
        global._io.to(admin.employeeId).emit('notification', {
          message: `OD request for ${od.name} has been cancelled by the employee.`
        });
      }
      // 🔔 FCM PUSH
      if (admin.fcmToken) {
        console.log(`📤 Sending FCM to Admin: OD Cancelled`);
        await sendPushNotification(
          admin.fcmToken,
          "OD Cancelled",
          `${od.name} cancelled their OD request`,
          {
            type: "od_cancelled_admin",
            odId: od._id.toString(),
            employeeName: od.name
          }
        );
      }
    }

    res.json({ message: 'OD request cancelled successfully', od });
  } catch (err) {
    console.error('OD cancel error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// Dedicated router function for PATCH /:id (Update OD Status)
router.patch('/:id', auth, async (req, res) => {
  try {
    const od = await OD.findById(req.params.id).populate('employee');
    if (!od) {
      return res.status(404).json({ message: 'OD request not found' });
    }

    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { status, reason, stage } = req.body;
    if (!status || !['Allowed', 'Denied', 'Approved', 'Rejected', 'Acknowledged'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status value' });
    }
    if (!stage || !['initial', 'level1', 'level2', 'level3', 'level4', 'level5'].includes(stage)) {
      return res.status(400).json({ message: 'Invalid stage value' });
    }

    const currentStage = stage;
    const approvalChain = od.employee.odApprovalFlows.find(flow => 
      flow.odType === (od.odType === 'hour' ? 'hour' : od.odType) && 
      flow.subtype === (od.odType === 'hour' ? null : od.subtype)
    )?.approvalChain || [];

    const levelIndex = parseInt(currentStage.replace('level', '')) - 1;
    if (levelIndex >= 0 && levelIndex < approvalChain.length) {
      const approverId = approvalChain[levelIndex].approver;
      if (approverId.toString() !== user._id.toString()) {
        return res.status(403).json({ message: 'Unauthorized to update this stage' });
      }
    } else if (currentStage === 'initial' && user._id.toString() !== od.employee.toString()) {
      return res.status(403).json({ message: 'Only the employee can update initial status' });
    }

    // Update the specific status level
    if (currentStage.startsWith('level')) {
      od.status[currentStage] = { status, approverId: user._id };
    } else {
      od.status[currentStage] = status;
    }

    // Update statusHistory
    od.statusHistory.push({
      stage: currentStage,
      status,
      reason,
      changedBy: user._id,
      changedAt: new Date()
    });

    // Determine next approver or final status
    const currentLevel = levelIndex;
    if (status === 'Allowed' || status === 'Approved') {
      if (currentLevel + 1 < approvalChain.length) {
        const nextApprover = await Employee.findById(approvalChain[currentLevel + 1].approver);
        if (nextApprover) {
          await Notification.create({
            userId: nextApprover.employeeId,
            message: `OD request from ${od.name} awaiting your approval`
          });
          if (global._io) {
            global._io.to(nextApprover.employeeId).emit('notification', {
              message: `OD request from ${od.name} awaiting your approval`
            });
          }
        }
      } else {
        // Notify admin for final acknowledgment if no more levels
        const admin = await Employee.findOne({ loginType: 'Admin' });
        if (admin) {
          await Notification.create({
            userId: admin.employeeId,
            message: `OD request from ${od.name} awaiting final Admin acknowledgment`
          });
          if (global._io) {
            global._io.to(admin.employeeId).emit('notification', {
              message: `OD request from ${od.name} awaiting final Admin acknowledgment`
            });
          }
        }
      }
    } else if (status === 'Denied' || status === 'Rejected') {
      // Notify the employee and admin
      await Notification.create({
        userId: od.employeeId,
        message: `Your OD request has been ${status.toLowerCase()} by ${user.name}. Reason: ${reason || 'No reason provided'}`
      });
      if (global._io) {
        global._io.to(od.employeeId).emit('notification', {
          message: `Your OD request has been ${status.toLowerCase()} by ${user.name}. Reason: ${reason || 'No reason provided'}`
        });
      }
      const admin = await Employee.findOne({ loginType: 'Admin' });
      if (admin) {
        await Notification.create({
          userId: admin.employeeId,
          message: `OD request from ${od.name} has been ${status.toLowerCase()} by ${user.name}`
        });
        if (global._io) {
          global._io.to(admin.employeeId).emit('notification', {
            message: `OD request from ${od.name} has been ${status.toLowerCase()} by ${user.name}`
          });
        }
      }
    }

    await od.save();
    res.json(od);
  } catch (err) {
    console.error("OD approval error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
  }
});



// Updated GET / in od.js
// Get ODs - For viewing own OD requests
router.get('/', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    let query = {};
    const {
      employeeId,
      departmentId,
      status,
      odType,
      subtype,
      fromDate,
      toDate,
      page = 1,
      limit = 10
    } = req.query;

    if (employeeId) {
      if (!/^[A-Za-z0-9]+$/.test(employeeId)) {
        return res.status(400).json({ message: 'Invalid Employee ID format' });
      }
      const employee = await Employee.findOne({ employeeId });
      if (!employee) {
        return res.status(404).json({ message: 'Employee not found' });
      }
      query.employeeId = employeeId;
    }

    if (departmentId && departmentId !== 'all') {
      const department = await Department.findById(departmentId);
      if (!department) {
        return res.status(404).json({ message: 'Department not found' });
      }
      query.department = departmentId;
    }

    // Role-based filtering
    // **FIXED: Both Employee and HOD see only their own requests on this page**
    if (req.user.role === 'Employee' || req.user.role === 'HOD') {
      query.employeeId = user.employeeId;
    }
    // Admin sees all (no additional filtering needed)

    if (status && status !== 'all') {
      const statusConditions = [
        { initialStatus: status }
      ];
      
      for (let i = 1; i <= 5; i++) {
        statusConditions.push({ [`status.level${i}.status`]: status });
      }
      
      query.$or = statusConditions;
    }

    if (odType && odType !== 'all') {
      query.odType = odType;
    }

    if (subtype && subtype !== 'all') {
      query.subtype = subtype;
    }

    if (fromDate) {
      const startDate = new Date(fromDate);
      startDate.setHours(0, 0, 0, 0);
      query.dateOut = { $gte: startDate };
    }

    if (toDate) {
      const endDate = new Date(toDate);
      endDate.setHours(23, 59, 59, 999);
      if (!query.dateOut) query.dateOut = {};
      query.dateOut.$lte = endDate;
    }

    console.log('Final query:', JSON.stringify(query, null, 2));

    const total = await OD.countDocuments(query);
    let odRecords = await OD.find(query)
      .populate('department', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .select('employeeId name designation department dateOut dateIn timeOut timeIn purpose placeUnitVisit actualPunchTimes initialStatus status statusHistory odType subtype');

    // Collect all unique approver IDs from status and statusHistory
    const approverIds = new Set();
    odRecords.forEach(od => {
      for (const level of Object.keys(od.status || {})) {
        const info = od.status[level];
        if (info && info.approverId) approverIds.add(info.approverId.toString());
      }
      od.statusHistory.forEach(h => {
        if (h.changedBy) approverIds.add(h.changedBy.toString());
      });
    });

    // Fetch approver names
    const approvers = await Employee.find({ 
      _id: { $in: Array.from(approverIds).map(id => new mongoose.Types.ObjectId(id)) } 
    }).select('_id name');

    const approverMap = {};
    approvers.forEach(emp => {
      approverMap[emp._id.toString()] = emp.name;
    });

    odRecords = odRecords.map(od => od.toObject());

    res.json({ odRecords, total, approverMap });
  } catch (err) {
    console.error('Fetch ODs error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// // Approve OD (ORIGINAL OGG)
// router.put('/:id/approve', auth, role(['HOD', 'CEO', 'Admin']), async (req, res) => {
//   try {
//     const od = await OD.findById(req.params.id).populate('employee');
//     if (!od) {
//       return res.status(404).json({ message: 'OD request not found' });
//     }

//     const user = await Employee.findById(req.user.id);
//     if (!user) {
//       return res.status(404).json({ message: 'User not found' });
//     }

//     const { status } = req.body;
//     const currentStage = req.user.role.toLowerCase();
//     const validStatuses = req.user.role === 'Admin' ? ['Acknowledged'] : ['Approved', 'Rejected'];

//     if (!validStatuses.includes(status)) {
//       return res.status(400).json({ message: `Invalid status. Must be one of ${validStatuses.join(', ')}` });
//     }

//     if (od.status[currentStage] !== 'Pending') {
//       return res.status(400).json({ message: `OD is not pending ${currentStage.toUpperCase()} approval` });
//     }

//     if (req.user.role === 'HOD' && user.department.toString() !== od.department.toString()) {
//       return res.status(403).json({ message: 'Not authorized to approve ODs for this department' });
//     }

//     if (req.user.role === "CEO" && !["Approved", "Submitted"].includes(leave.status.hod)) {
//       return res.status(400).json({ message: 'OD must be approved or submitted by HOD first' });
//     }

//     if (req.user.role === 'Admin' && od.status.ceo !== 'Approved') {
//       return res.status(400).json({ message: 'OD must be approved by CEO first' });
//     }

//     od.status[currentStage] = status;

//     if (status === 'Approved' && currentStage === 'hod') {
//       od.status.ceo = 'Pending';
//       const ceo = await Employee.findOne({ loginType: 'CEO' });
//       if (ceo) {
//         await Notification.create({ userId: ceo.employeeId, message: `OD request from ${od.name} awaiting CEO approval` });
//         if (global._io) global._io.to(ceo.employeeId).emit('notification', { message: `OD request from ${od.name} awaiting CEO approval` });
//       }
//     } else if (['Approved', 'Submitted'].includes(status) && currentStage === 'ceo') {
//       od.status.admin = 'Pending';
//       const admin = await Employee.findOne({ loginType: 'Admin' });
//       if (admin) {
//         await Notification.create({ userId: admin.employeeId, message: `OD request from ${od.name} awaiting Admin acknowledgment` });
//         if (global._io) global._io.to(admin.employeeId).emit('notification', { message: `OD request from ${od.name} awaiting Admin acknowledgment` });
//       }
//     }

//     await od.save();
//     await Audit.create({ user: user.employeeId, action: `${status} OD`, details: `${status} OD request for ${od.name}` });

//     const employee = await Employee.findById(od.employee);
//     if (employee) {
//       await Notification.create({ userId: employee.employeeId, message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}` });
//       if (global._io) global._io.to(employee.employeeId).emit('notification', { message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}` });
//     }

//     res.json(od);
//   } catch (err) {
//     console.error('OD approval error:', err.stack);
//     res.status(500).json({ message: 'Server error', error: err.message });
//   }
// });


// // Approve OD (working correctly but for night changes updating the function 09/07/2025)
// router.put(
//   "/:id/approve",
//   auth,
//   role(["HOD", "CEO", "Admin"]),
//   async (req, res) => {
//     try {
//       const od = await OD.findById(req.params.id).populate("employee");
//       if (!od) {
//         return res.status(404).json({ message: "OD request not found" });
//       }

//       const user = await Employee.findById(req.user.id);
//       if (!user) {
//         return res.status(404).json({ message: "User not found" });
//       }

//       const { status } = req.body;
//       const currentStage = req.user.role.toLowerCase();
//       const validStatuses =
//         req.user.role === "Admin" ? ["Acknowledged"] : ["Approved", "Rejected"];

//       if (!validStatuses.includes(status)) {
//         return res
//           .status(400)
//           .json({
//             message: `Invalid status. Must be one of ${validStatuses.join(", ")}`,
//           });
//       }

//       if (od.status[currentStage] !== "Pending") {
//         return res
//           .status(400)
//           .json({
//             message: `OD is not pending ${currentStage.toUpperCase()} approval`,
//           });
//       }

//       if (
//         req.user.role === "HOD" &&
//         user.department.toString() !== od.department.toString()
//       ) {
//         return res
//           .status(403)
//           .json({
//             message: "Not authorized to approve ODs for this department",
//           });
//       }

//       if (
//         req.user.role === "CEO" &&
//         !["Approved", "Submitted"].includes(od.status.hod)
//       ) {
//         return res
//           .status(400)
//           .json({ message: "OD must be approved or submitted by HOD first" });
//       }

//       if (req.user.role === "Admin" && od.status.ceo !== "Approved") {
//         return res
//           .status(400)
//           .json({ message: "OD must be approved by CEO first" });
//       }

//       od.status[currentStage] = status;

//       if (status === "Approved" && currentStage === "hod") {
//         od.status.ceo = "Pending";
//         const ceo = await Employee.findOne({ loginType: "CEO" });
//         if (ceo) {
//           await Notification.create({
//             userId: ceo.employeeId,
//             message: `OD request from ${od.name} awaiting CEO approval`,
//           });
//           if (global._io)
//             global._io
//               .to(ceo.employeeId)
//               .emit("notification", {
//                 message: `OD request from ${od.name} awaiting CEO approval`,
//               });
//         }
//       } else if (["Approved", "Submitted"].includes(status) && currentStage === "ceo") {
//         od.status.admin = "Pending";
//         const admin = await Employee.findOne({ loginType: "Admin" });
//         if (admin) {
//           await Notification.create({
//             userId: admin.employeeId,
//             message: `OD request from ${od.name} awaiting Admin acknowledgment`,
//           });
//           if (global._io)
//             global._io
//               .to(admin.employeeId)
//               .emit("notification", {
//                 message: `OD request from ${od.name} awaiting Admin acknowledgment`,
//               });
//         }
//       }

//       await od.save();
//       await Audit.create({
//         user: user.employeeId,
//         action: `${status} OD`,
//         details: `${status} OD request for ${od.name}`,
//       });

//       const employee = await Employee.findById(od.employee);
//       if (employee) {
//         await Notification.create({
//           userId: employee.employeeId,
//           message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}`,
//         });
//         if (global._io)
//           global._io
//             .to(employee.employeeId)
//             .emit("notification", {
//               message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}`,
//             });
//       }

//       res.json(od);
//     } catch (err) {
//       console.error("OD approval error:", err.stack);
//       res.status(500).json({ message: "Server error", error: err.message });
//     }
//   }
// );


//final router function
// router.put(
//   "/:id/approve",
//   auth,
//   role(["HOD", "Admin", "CEO"]),
//   async (req, res) => {
//     try {
//       const od = await OD.findById(req.params.id).populate("employee");
//       if (!od) {
//         return res.status(404).json({ message: "OD request not found" });
//       }

//       const user = await Employee.findById(req.user.id);
//       if (!user) {
//         return res.status(404).json({ message: "User not found" });
//       }

//       const { status, reason } = req.body;
//       const currentStage = req.user.role.toLowerCase();
//       const validStatuses = {
//         hod: ["Allowed", "Denied", "Approved", "Rejected"],
//         ceo: ["Approved", "Rejected"],
//         admin: ["Acknowledged"]
//       }[currentStage];

//       if (!validStatuses.includes(status)) {
//         return res
//           .status(400)
//           .json({
//             message: `Invalid status. Must be one of ${validStatuses.join(", ")} for ${currentStage.toUpperCase()}`,
//           });
//       }

//       const thirtyDaysAgo = new Date();
//       thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
//       if (new Date(od.dateOut) < thirtyDaysAgo && od.initialStatus !== "Pending" && od.status[currentStage] !== "Pending") {
//         return res.status(403).json({ message: "Cannot modify status after 30 days" });
//       }

//       // Authorization checks
//       if (req.user.role === "HOD" && user.department.toString() !== od.department.toString()) {
//         return res.status(403).json({ message: "Not authorized to modify ODs for this department" });
//       }
//       if (req.user.role === "CEO" && od.status.hod !== "Approved") {
//         return res.status(400).json({ message: "OD must be approved by HOD first" });
//       }
//       if (req.user.role === "Admin" && od.status.ceo !== "Approved") {
//         return res.status(400).json({ message: "OD must be approved by CEO first" });
//       }

//       // Update initialStatus or status
//       if (req.user.role === "HOD" && ["Allowed", "Denied"].includes(status)) {
//         od.initialStatus = status;
//         if (status === "Allowed") {
//           od.status.hod = "Pending"; // Reset to Pending for HOD approval
//           od.status.ceo = "N/A";
//           od.status.admin = "Pending";
//         } else if (status === "Denied") {
//           od.status.hod = "N/A";
//           od.status.ceo = "N/A";
//           od.status.admin = "N/A";
//         }
//       } else if (req.user.role === "HOD" && ["Approved", "Rejected"].includes(status)) {
//         if (od.initialStatus !== "Allowed") {
//           return res.status(400).json({ message: "OD must be allowed before approving or rejecting" });
//         }
//         od.status.hod = status;
//         if (status === "Rejected") {
//           od.status.ceo = "N/A";
//           od.status.admin = "N/A";
//         } else if (status === "Approved") {
//           od.status.ceo = "Pending";
//         }
//       } else if (req.user.role === "CEO" && ["Approved", "Rejected"].includes(status)) {
//         if (od.status.hod !== "Approved") {
//           return res.status(400).json({ message: "OD must be approved by HOD before CEO action" });
//         }
//         od.status.ceo = status;
//         if (status === "Rejected") {
//           od.status.admin = "N/A";
//         } else if (status === "Approved") {
//           od.status.admin = "Pending";
//         }
//       } else if (req.user.role === "Admin") {
//         od.status.admin = status;
//       }

//       // Add to status history
//       od.statusHistory.push({
//         stage: currentStage === "hod" && ["Allowed", "Denied"].includes(status) ? "initial" : currentStage,
//         status,
//         reason: reason || "No reason provided",
//         changedBy: user._id,
//         changedAt: new Date()
//       });

//       await od.save();

//       // Create audit log
//       await Audit.create({
//         user: user.employeeId,
//         action: `${status} OD`,
//         details: `${status} OD request for ${od.name} with reason: ${reason || "No reason provided"}`
//       });

//       // Notify employee
//       const employee = await Employee.findById(od.employee);
//       if (employee) {
//         await Notification.create({
//           userId: employee.employeeId,
//           message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//         });
//         if (global._io) {
//           global._io.to(employee.employeeId).emit('notification', {
//             message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//           });
//         }
//       }

//       // Notify admin for HOD actions
//       if (req.user.role === "HOD" && status === "Allowed") {
//         const admin = await Employee.findOne({ loginType: "Admin" });
//         if (admin) {
//           await Notification.create({
//             userId: admin.employeeId,
//             message: `OD request from ${od.name} awaiting Admin acknowledgment`
//           });
//           if (global._io) {
//             global._io.to(admin.employeeId).emit('notification', {
//               message: `OD request from ${od.name} awaiting Admin acknowledgment`
//             });
//           }
//         }
//       }

//       // Notify CEO for HOD approval
//       if (req.user.role === "HOD" && status === "Approved") {
//         const ceo = await Employee.findOne({ loginType: "CEO" });
//         if (ceo) {
//           await Notification.create({
//             userId: ceo.employeeId,
//             message: `OD request from ${od.name} awaiting CEO approval`
//           });
//           if (global._io) {
//             global._io.to(ceo.employeeId).emit('notification', {
//               message: `OD request from ${od.name} awaiting CEO approval`
//             });
//           }
//         }
//       }

//       // Notify admin of status change
//       const admin = await Employee.findOne({ loginType: "Admin" });
//       if (admin && req.user.role !== "Admin") {
//         await Notification.create({
//           userId: admin.employeeId,
//           message: `OD request status for ${od.name} changed to ${status} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//         });
//         if (global._io) {
//           global._io.to(admin.employeeId).emit('notification', {
//             message: `OD request status for ${od.name} changed to ${status} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//           });
//         }
//       }

//       res.json(od);
//     } catch (err) {
//       console.error("OD approval error:", err.stack);
//       res.status(500).json({ message: "Server error", error: err.message });
//     }
//   }
// );

// router.put(
//   "/:id/approve",
//   auth,
//   role(["HOD", "Admin", "CEO"]),
//   async (req, res) => {
//     try {
//       const od = await OD.findById(req.params.id).populate("employee");
//       if (!od) {
//         return res.status(404).json({ message: "OD request not found" });
//       }

//       const user = await Employee.findById(req.user.id);
//       if (!user) {
//         return res.status(404).json({ message: "User not found" });
//       }

//       const { status, reason } = req.body;
//      let currentStage = req.user.role.toLowerCase();

// if (req.user.role === "Admin") {
//   if (od.status.admin === "Pending" && od.initialStatus === "Allowed") {
//     currentStage = "admin";
//   } else if (od.status.finalAdmin === "Pending" && od.status.ceo === "Approved") {
//     currentStage = "finalAdmin";
//   }
// }

//       const validStatuses = {
//         hod: ["Allowed", "Denied", "Approved", "Rejected"],
//         ceo: ["Approved", "Rejected"],
//         admin: ["Allowed", "Denied"],
//         finalAdmin: ["Acknowledged"]
//       }[currentStage];

//       if (!validStatuses.includes(status)) {
//         return res
//           .status(400)
//           .json({
//             message: `Invalid status. Must be one of ${validStatuses.join(", ")} for ${currentStage.toUpperCase()}`,
//           });
//       }

//       const thirtyDaysAgo = new Date();
//       thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
//       if (new Date(od.dateOut) < thirtyDaysAgo && od.initialStatus !== "Pending" && od.status[currentStage] !== "Pending") {
//         return res.status(403).json({ message: "Cannot modify status after 30 days" });
//       }

//       // Authorization checks
//       if (req.user.role === "HOD" && user.department.toString() !== od.department.toString()) {
//         return res.status(403).json({ message: "Not authorized to modify ODs for this department" });
//       }
//       if (req.user.role === "Admin" && currentStage === "admin" && od.initialStatus !== "Allowed") {
//         return res.status(400).json({ message: "OD must be allowed by HOD first" });
//       }
//       if (req.user.role === "HOD" && ["Approved", "Rejected"].includes(status) && od.status.admin !== "Allowed") {
//         return res.status(400).json({ message: "OD must be allowed by Admin before HOD approval" });
//       }
//       if (req.user.role === "CEO" && od.status.hod !== "Approved") {
//         return res.status(400).json({ message: "OD must be approved by HOD before CEO action" });
//       }
//       if (req.user.role === "Admin" && currentStage === "finalAdmin" && od.status.ceo !== "Approved") {
//         return res.status(400).json({ message: "OD must be approved by CEO before final Admin acknowledgment" });
//       }

//       // Update initialStatus or status
//       if (req.user.role === "HOD" && ["Allowed", "Denied"].includes(status)) {
//         od.initialStatus = status; // This remains the initial HOD decision
//         if (status === "Allowed") {
//           od.status.admin = "Pending";
//           od.status.hod = "Pending"; // HOD's next action
//           od.status.ceo = "N/A";
//           od.status.finalAdmin = "N/A";
//         } else if (status === "Denied") {
//           od.status.admin = "N/A";
//           od.status.hod = "N/A";
//           od.status.ceo = "N/A";
//           od.status.finalAdmin = "N/A";
//         }
//       } else if (req.user.role === "Admin" && ["Allowed", "Denied"].includes(status)) {
//         od.status.admin = status;
//         if (status === "Allowed") {
//           od.status.hod = "Pending";
//           od.status.ceo = "N/A";
//           od.status.finalAdmin = "N/A";
//         } else if (status === "Denied") {
//           od.status.hod = "N/A";
//           od.status.ceo = "N/A";
//           od.status.finalAdmin = "N/A";
//         }
//       } else if (req.user.role === "HOD" && ["Approved", "Rejected"].includes(status)) {
//         od.status.hod = status;
//         if (status === "Approved") {
//           od.status.ceo = "Pending";
//           od.status.finalAdmin = "N/A";
//         } else if (status === "Rejected") {
//           od.status.ceo = "N/A";
//           od.status.finalAdmin = "N/A";
//         }
//       } else if (req.user.role === "CEO" && ["Approved", "Rejected"].includes(status)) {
//         od.status.ceo = status;
//         if (status === "Approved") {
//           od.status.finalAdmin = "Pending";
//         } else if (status === "Rejected") {
//           od.status.finalAdmin = "N/A";
//         }
//       } else if (req.user.role === "Admin" && status === "Acknowledged") {
//         od.status.finalAdmin = status;
//       }

//       // Add to status history with correct stage
//       od.statusHistory.push({
//         stage: req.user.role.toLowerCase() === "hod" && ["Allowed", "Denied"].includes(status) ? "hod" : currentStage,
//         status,
//         reason: reason || undefined, // Only store reason if provided
//         changedBy: user._id,
//         changedAt: new Date()
//       });

//       await od.save();

//       // Create audit log
//       await Audit.create({
//         user: user.employeeId,
//         action: `${status} OD`,
//         details: `${status} OD request for ${od.name} with reason: ${reason || "No reason provided"}`
//       });

//       // Notify employee
//       const employee = await Employee.findById(od.employee);
//       if (employee) {
//         await Notification.create({
//           userId: employee.employeeId,
//           message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//         });
//         if (global._io) {
//           global._io.to(employee.employeeId).emit('notification', {
//             message: `Your OD request has been ${status.toLowerCase()} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//           });
//         }
//       }

//       // Notify admin for HOD initial allow
//       if (req.user.role === "HOD" && status === "Allowed") {
//         const admin = await Employee.findOne({ loginType: "Admin" });
//         if (admin) {
//           await Notification.create({
//             userId: admin.employeeId,
//             message: `OD request from ${od.name} awaiting Admin permission`
//           });
//           if (global._io) {
//             global._io.to(admin.employeeId).emit('notification', {
//               message: `OD request from ${od.name} awaiting Admin permission`
//             });
//           }
//         }
//       }

//       // Notify HOD for Admin allow
//       if (req.user.role === "Admin" && status === "Allowed") {
//         const hod = await Employee.findOne({ loginType: "HOD", department: od.department });
//         if (hod) {
//           await Notification.create({
//             userId: hod.employeeId,
//             message: `OD request from ${od.name} awaiting HOD approval`
//           });
//           if (global._io) {
//             global._io.to(hod.employeeId).emit('notification', {
//               message: `OD request from ${od.name} awaiting HOD approval`
//             });
//           }
//         }
//       }

//       // Notify CEO for HOD approval
//       if (req.user.role === "HOD" && status === "Approved") {
//         const ceo = await Employee.findOne({ loginType: "CEO" });
//         if (ceo) {
//           await Notification.create({
//             userId: ceo.employeeId,
//             message: `OD request from ${od.name} awaiting CEO approval`
//           });
//           if (global._io) {
//             global._io.to(ceo.employeeId).emit('notification', {
//               message: `OD request from ${od.name} awaiting CEO approval`
//             });
//           }
//         }
//       }

//       // Notify admin for CEO approval
//       if (req.user.role === "CEO" && status === "Approved") {
//         const admin = await Employee.findOne({ loginType: "Admin" });
//         if (admin) {
//           await Notification.create({
//             userId: admin.employeeId,
//             message: `OD request from ${od.name} awaiting final Admin acknowledgment`
//           });
//           if (global._io) {
//             global._io.to(admin.employeeId).emit('notification', {
//               message: `OD request from ${od.name} awaiting final Admin acknowledgment`
//             });
//           }
//         }
//       }

//       // Notify admin of status change (except for Admin's own actions)
//       const admin = await Employee.findOne({ loginType: "Admin" });
//       if (admin && req.user.role !== "Admin") {
//         await Notification.create({
//           userId: admin.employeeId,
//           message: `OD request status for ${od.name} changed to ${status} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//         });
//         if (global._io) {
//           global._io.to(admin.employeeId).emit('notification', {
//             message: `OD request status for ${od.name} changed to ${status} by ${currentStage.toUpperCase()}. Reason: ${reason || "No reason provided"}`
//           });
//         }
//       }

//       res.json(od);
//     } catch (err) {
//       console.error("OD approval error:", err.stack);
//       res.status(500).json({ message: "Server error", error: err.message });
//     }
//   }
// );

// router.put(
//   "/:id/approve",
//   auth,
//   async (req, res) => {
//     try {
//       console.log('Received PUT /approve request:', req.params.id, 'body:', req.body, 'user:', req.user); // Debug log start

//       const od = await OD.findById(req.params.id).populate("employee");
//       if (!od) {
//         console.log('OD not found:', req.params.id); // Debug
//         return res.status(404).json({ message: "OD request not found" });
//       }

//       const user = await Employee.findById(req.user.id);
//       if (!user) {
//         console.log('User not found:', req.user.id); // Debug
//         return res.status(404).json({ message: "User not found" });
//       }

//       const { status, reason } = req.body;

//       // Determine the user's current stage based on their ID in the status object
//       let userLevel = null;
//       for (const [level, info] of od.status) {
//         if (info.approverId && info.approverId.toString() === user._id.toString()) {
//           userLevel = level;
//           break;
//         }
//       }
//       if (!userLevel) {
//         console.log('User not assigned to any level:', user._id); // Debug
//         return res.status(403).json({ message: "User not assigned to any level in this OD flow" });
//       }

//       // Define valid statuses for any level (customize if needed)
//       const validStatuses = ["Allowed", "Denied", "Approved", "Rejected", "Acknowledged"];
//       if (!validStatuses.includes(status)) {
//         console.log('Invalid status:', status, 'for level:', userLevel); // Debug
//         return res.status(400).json({
//           message: `Invalid status for level ${userLevel}. Must be one of ${validStatuses.join(", ")}`,
//         });
//       }

//       // Check 30-day limit
//       const thirtyDaysAgo = new Date();
//       thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
//       if (new Date(od.dateOut) < thirtyDaysAgo && od.status.get(userLevel).status !== "Pending") {
//         console.log('30-day limit exceeded for OD:', od._id); // Debug
//         return res.status(403).json({ message: "Cannot modify status after 30 days" });
//       }

//       // Determine the index of the current level to manage flow
//       const levels = Array.from(od.status.keys()).sort((a, b) => 
//         parseInt(a.replace('level', '')) - parseInt(b.replace('level', ''))
//       );
//       const currentIndex = levels.indexOf(userLevel);

//       // Update the current level's status
//       const levelInfo = od.status.get(userLevel);
//       levelInfo.status = status;
//       od.status.set(userLevel, levelInfo);

//       // Manage flow progression
//       if (status === "Approved" || status === "Allowed") {
//         // Activate the next level if it exists
//         if (currentIndex + 1 < levels.length) {
//           const nextLevel = levels[currentIndex + 1];
//           const nextInfo = od.status.get(nextLevel);
//           nextInfo.status = "Pending";
//           od.status.set(nextLevel, nextInfo);
//           console.log('Activated next level:', nextLevel); // Debug
//         }
//         // Set further levels to "N/A"
//         for (let i = currentIndex + 2; i < levels.length; i++) {
//           const furtherLevel = levels[i];
//           const furtherInfo = od.status.get(furtherLevel);
//           furtherInfo.status = "N/A";
//           od.status.set(furtherLevel, furtherInfo);
//           console.log('Set further level to N/A:', furtherLevel); // Debug
//         }
//       } else if (status === "Rejected" || status === "Denied") {
//         // Set all subsequent levels to "N/A"
//         for (let i = currentIndex + 1; i < levels.length; i++) {
//           const nextLevel = levels[i];
//           const nextInfo = od.status.get(nextLevel);
//           nextInfo.status = "N/A";
//           od.status.set(nextLevel, nextInfo);
//           console.log('Set subsequent level to N/A:', nextLevel); // Debug
//         }
//       }

//       // Update initialStatus if this is the first level
//       if (userLevel === "level1") {
//         od.initialStatus = status;
//         console.log('Updated initialStatus to:', status); // Debug
//       }

//       // Add to status history
//       od.statusHistory.push({
//         stage: userLevel,
//         status,
//         reason: reason || undefined,
//         changedBy: user._id,
//         changedAt: new Date(),
//       });
//       console.log('Added to statusHistory:', status, 'at', userLevel); // Debug

//       od.markModified('status');
//       await od.save();
//       console.log('OD saved successfully:', od._id); // Debug

//       // Create audit log
//       await Audit.create({
//         user: user.employeeId,
//         action: `${status} OD`,
//         details: `${status} OD request for ${od.name} with reason: ${reason || "No reason provided"}`,
//       });
//       console.log('Audit log created'); // Debug

//       // Notify employee
//       const employee = await Employee.findById(od.employee);
//       if (employee) {
//         await Notification.create({
//           userId: employee.employeeId,
//           message: `Your OD request has been ${status.toLowerCase()} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
//         });
//         if (global._io) {
//           global._io.to(employee.employeeId).emit("notification", {
//             message: `Your OD request has been ${status.toLowerCase()} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
//           });
//           console.log('Notification sent to employee:', employee.employeeId); // Debug
//         }
//       }

//       // Notify next approver if applicable
//       if (status === "Approved" || status === "Allowed") {
//         if (currentIndex + 1 < levels.length) {
//           const nextLevel = levels[currentIndex + 1];
//           const nextApproverId = od.status.get(nextLevel).approverId;
//           const nextApprover = await Employee.findById(nextApproverId);
//           if (nextApprover) {
//             await Notification.create({
//               userId: nextApprover.employeeId,
//               message: `OD request from ${od.name} awaiting your approval at ${nextLevel.toUpperCase()}`,
//             });
//             if (global._io) {
//               global._io.to(nextApprover.employeeId).emit("notification", {
//                 message: `OD request from ${od.name} awaiting your approval at ${nextLevel.toUpperCase()}`,
//               });
//               console.log('Notification sent to next approver:', nextApprover.employeeId); // Debug
//             }
//           }
//         }
//       }

//       // Notify admin of status change (except for Admin's own actions)
//       const admin = await Employee.findOne({ loginType: "Admin" });
//       if (admin && user.loginType !== "Admin") {
//         await Notification.create({
//           userId: admin.employeeId,
//           message: `OD request status for ${od.name} changed to ${status} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
//         });
//         if (global._io) {
//           global._io.to(admin.employeeId).emit("notification", {
//             message: `OD request status for ${od.name} changed to ${status} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
//           });
//           console.log('Notification sent to admin:', admin.employeeId); // Debug
//         }
//       }

//       console.log('PUT /approve completed successfully'); // Debug end
//       res.json(od);
//     } catch (err) {
//       console.error("OD approval error:", err.stack);
//       res.status(500).json({ message: "Server error", error: err.message });
//     }
//   }
// );

router.get('/my-approvals', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { type = 'pending', 
  searchTerm, 
  fromDate, 
  toDate, 
  month,           // ✅ ADD
  year,            // ✅ ADD
  sortOrder = 'newest',  // ✅ ADD with default
  page = 1, 
  limit = 10 
} = req.query;
    const maxLevels = 5; // Adjust based on your typical max approval levels (from schema)

    let conditions = [];

    if (type === 'pending') {
      // For pending: User is approver at a level that's Pending, and all previous levels are Allowed/Approved
      for (let i = 1; i <= maxLevels; i++) {
        const level = `level${i}`;
        const condition = {
          [`status.${level}.approverId`]: user._id,
          [`status.${level}.status`]: 'Pending'
        };
        for (let j = 1; j < i; j++) {
          const prevLevel = `level${j}`;
          condition[`status.${prevLevel}.status`] = { $in: ['Allowed', 'Approved'] };
        }
        conditions.push(condition);
      }
    } else if (type === 'past') {
      // For past: User has acted on their level (not Pending/N/A), and within last 30 days for undo
      for (let i = 1; i <= maxLevels; i++) {
        const level = `level${i}`;
        const condition = {
          [`status.${level}.approverId`]: user._id,
          [`status.${level}.status`]: { $in: ['Allowed', 'Denied', 'Approved', 'Rejected', 'Acknowledged'] }
        };
        conditions.push(condition);
      }
    } else {
      return res.status(400).json({ message: 'Invalid type. Must be "pending" or "past"' });
    }

    let query = conditions.length > 0 ? { $or: conditions } : {};

  if (searchTerm && searchTerm.trim()) {
  const searchRegex = new RegExp(searchTerm.trim(), 'i'); // Case-insensitive search
  query.$and = query.$and || [];
  query.$and.push({
    $or: [
      { employeeId: searchRegex },
      { name: searchRegex }
    ]
  });
}

// Add month filter
if (month) {
  const monthNum = parseInt(month);
  if (!query.dateOut) query.dateOut = {};
  
  // Create date range for the specific month
  const year = parseInt(req.query.year) || new Date().getFullYear();
  const startDate = new Date(year, monthNum - 1, 1);
  const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999);
  
  query.dateOut.$gte = startDate;
  query.dateOut.$lte = endDate;
}

// Add year filter (if month not provided)
if (year && !month) {
  const yearNum = parseInt(year);
  if (!query.dateOut) query.dateOut = {};
  
  const startDate = new Date(yearNum, 0, 1);
  const endDate = new Date(yearNum, 11, 31, 23, 59, 59, 999);
  
  query.dateOut.$gte = startDate;
  query.dateOut.$lte = endDate;
}

// Add sort order
const sortDirection = sortOrder === 'oldest' ? 1 : -1;

    if (fromDate) {
      const startDate = new Date(fromDate);
      startDate.setHours(0, 0, 0, 0);
      if (!query.dateOut) query.dateOut = {};
      query.dateOut.$gte = startDate;
    }

    if (toDate) {
      const endDate = new Date(toDate);
      endDate.setHours(23, 59, 59, 999);
      if (!query.dateOut) query.dateOut = {};
      query.dateOut.$lte = endDate;
    }

    // For past approvals, enforce 30-day window (can be overridden by fromDate if older)
    if (type === 'past') {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      thirtyDaysAgo.setHours(0, 0, 0, 0);
      if (!query.dateOut) query.dateOut = {};
      query.dateOut.$gte = query.dateOut.$gte 
        ? new Date(Math.max(query.dateOut.$gte, thirtyDaysAgo)) // Use the stricter (more recent) date
        : thirtyDaysAgo;
    }

    const total = await OD.countDocuments(query);
    const odRecords = await OD.find(query)
      .populate('employee', 'name employeeId designation')
      .populate('department', 'name')
       .populate({
    path: 'statusHistory.changedBy',  // ADD THIS
    select: 'name employeeId'          // ADD THIS
  })
      .sort({ createdAt: sortDirection })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
    .select('employeeId name designation department dateOut dateIn timeOut timeIn purpose placeUnitVisit odType subtype numberOfDays estimatedTime initialStatus status statusHistory actualPunchTimes createdAt');  // ✅
    res.json({ odRecords, total });
  } catch (err) {
    console.error('Fetch my OD approvals error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;






