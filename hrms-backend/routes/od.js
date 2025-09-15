import express from 'express';
import OD from '../models/OD.js';
import Employee from '../models/Employee.js';
import Notification from '../models/Notification.js';
import Audit from '../models/Audit.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import Department from '../models/Department.js';
const router = express.Router();


// Dedicated router function for POST / (Submit OD)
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
    if (outDate < today) {
      return res.status(400).json({ message: 'Date Out cannot be in the past' });
    }
    if (new Date(dateIn) < outDate) {
      return res.status(400).json({ message: 'Date In cannot be before Date Out' });
    }

    // Fetch the employee's approval flow based on odType and subtype
    const approvalFlow = user.odApprovalFlows.find(flow => 
      flow.odType === (odType === 'hour' ? 'hour' : odType) && 
      flow.subtype === (odType === 'hour' ? null : subtype)
    ) || { approvalChain: [] };

    // Dynamically create status object based on approval chain
    const status = new Map();
    approvalFlow.approvalChain.forEach((chain, index) => {
      const level = `level${index + 1}`;
      status.set(level, { status: 'Pending', approverId: chain.approver });
    });

    // Initialize statusHistory with the first approver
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

    // Notify the first approver in the chain
    if (approvalFlow.approvalChain.length > 0) {
      const firstApprover = await Employee.findById(approvalFlow.approvalChain[0].approver);
      if (firstApprover) {
        await Notification.create({
          userId: firstApprover.employeeId,
          message: `OD request from ${user.name} awaiting your approval`
        });
        if (global._io) {
          global._io.to(firstApprover.employeeId).emit('notification', {
            message: `OD request from ${user.name} awaiting your approval`
          });
        }
      }
    }

    res.json(od);
  } catch (err) {
    console.error("OD submission error:", err.stack);
    res.status(500).json({ message: "Server error", error: err.message });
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



// Get ODs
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

    if (req.user.role === 'Employee') {
      query.employeeId = user.employeeId;
    } else if (req.user.role === 'HOD') {
      query.department = user.department;
    }

    if (status && status !== 'all') {
      query.$or = [
        { 'initialStatus': status },
        { 'status.hod': status },
        { 'status.admin': status }
      ];
    }

    if (fromDate) {
      const startDate = new Date(fromDate);
      startDate.setHours(0, 0, 0, 0);
      query.dateOut = { $gte: startDate };
    }

    if (toDate) {
      const endDate = new Date(toDate);
      endDate.setHours(23, 59, 59, 999);
      query.dateIn = { $lte: endDate };
    }

    const total = await OD.countDocuments(query);
    const odRecords = await OD.find(query)
      .populate('department', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .select('employeeId name designation department dateOut dateIn timeOut timeIn purpose placeUnitVisit actualPunchTimes initialStatus status statusHistory');

    res.json({ odRecords, total });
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

router.put(
  "/:id/approve",
  auth,
  async (req, res) => {
    try {
      console.log('Received PUT /approve request:', req.params.id, 'body:', req.body, 'user:', req.user); // Debug log start

      const od = await OD.findById(req.params.id).populate("employee");
      if (!od) {
        console.log('OD not found:', req.params.id); // Debug
        return res.status(404).json({ message: "OD request not found" });
      }

      const user = await Employee.findById(req.user.id);
      if (!user) {
        console.log('User not found:', req.user.id); // Debug
        return res.status(404).json({ message: "User not found" });
      }

      const { status, reason } = req.body;

      // Determine the user's current stage based on their ID in the status object
      let userLevel = null;
      for (const [level, info] of od.status) {
        if (info.approverId && info.approverId.toString() === user._id.toString()) {
          userLevel = level;
          break;
        }
      }
      if (!userLevel) {
        console.log('User not assigned to any level:', user._id); // Debug
        return res.status(403).json({ message: "User not assigned to any level in this OD flow" });
      }

      // Define valid statuses for any level (customize if needed)
      const validStatuses = ["Allowed", "Denied", "Approved", "Rejected", "Acknowledged"];
      if (!validStatuses.includes(status)) {
        console.log('Invalid status:', status, 'for level:', userLevel); // Debug
        return res.status(400).json({
          message: `Invalid status for level ${userLevel}. Must be one of ${validStatuses.join(", ")}`,
        });
      }

      // Check 30-day limit
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      if (new Date(od.dateOut) < thirtyDaysAgo && od.status.get(userLevel).status !== "Pending") {
        console.log('30-day limit exceeded for OD:', od._id); // Debug
        return res.status(403).json({ message: "Cannot modify status after 30 days" });
      }

      // Determine the index of the current level to manage flow
      const levels = Array.from(od.status.keys()).sort((a, b) => 
        parseInt(a.replace('level', '')) - parseInt(b.replace('level', ''))
      );
      const currentIndex = levels.indexOf(userLevel);

      // Update the current level's status
      const levelInfo = od.status.get(userLevel);
      levelInfo.status = status;
      od.status.set(userLevel, levelInfo);

      // Manage flow progression
      if (status === "Approved" || status === "Allowed") {
        // Activate the next level if it exists
        if (currentIndex + 1 < levels.length) {
          const nextLevel = levels[currentIndex + 1];
          const nextInfo = od.status.get(nextLevel);
          nextInfo.status = "Pending";
          od.status.set(nextLevel, nextInfo);
          console.log('Activated next level:', nextLevel); // Debug
        }
        // Set further levels to "N/A"
        for (let i = currentIndex + 2; i < levels.length; i++) {
          const furtherLevel = levels[i];
          const furtherInfo = od.status.get(furtherLevel);
          furtherInfo.status = "N/A";
          od.status.set(furtherLevel, furtherInfo);
          console.log('Set further level to N/A:', furtherLevel); // Debug
        }
      } else if (status === "Rejected" || status === "Denied") {
        // Set all subsequent levels to "N/A"
        for (let i = currentIndex + 1; i < levels.length; i++) {
          const nextLevel = levels[i];
          const nextInfo = od.status.get(nextLevel);
          nextInfo.status = "N/A";
          od.status.set(nextLevel, nextInfo);
          console.log('Set subsequent level to N/A:', nextLevel); // Debug
        }
      }

      // Update initialStatus if this is the first level
      if (userLevel === "level1") {
        od.initialStatus = status;
        console.log('Updated initialStatus to:', status); // Debug
      }

      // Add to status history
      od.statusHistory.push({
        stage: userLevel,
        status,
        reason: reason || undefined,
        changedBy: user._id,
        changedAt: new Date(),
      });
      console.log('Added to statusHistory:', status, 'at', userLevel); // Debug

      od.markModified('status');
      await od.save();
      console.log('OD saved successfully:', od._id); // Debug

      // Create audit log
      await Audit.create({
        user: user.employeeId,
        action: `${status} OD`,
        details: `${status} OD request for ${od.name} with reason: ${reason || "No reason provided"}`,
      });
      console.log('Audit log created'); // Debug

      // Notify employee
      const employee = await Employee.findById(od.employee);
      if (employee) {
        await Notification.create({
          userId: employee.employeeId,
          message: `Your OD request has been ${status.toLowerCase()} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
        });
        if (global._io) {
          global._io.to(employee.employeeId).emit("notification", {
            message: `Your OD request has been ${status.toLowerCase()} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
          });
          console.log('Notification sent to employee:', employee.employeeId); // Debug
        }
      }

      // Notify next approver if applicable
      if (status === "Approved" || status === "Allowed") {
        if (currentIndex + 1 < levels.length) {
          const nextLevel = levels[currentIndex + 1];
          const nextApproverId = od.status.get(nextLevel).approverId;
          const nextApprover = await Employee.findById(nextApproverId);
          if (nextApprover) {
            await Notification.create({
              userId: nextApprover.employeeId,
              message: `OD request from ${od.name} awaiting your approval at ${nextLevel.toUpperCase()}`,
            });
            if (global._io) {
              global._io.to(nextApprover.employeeId).emit("notification", {
                message: `OD request from ${od.name} awaiting your approval at ${nextLevel.toUpperCase()}`,
              });
              console.log('Notification sent to next approver:', nextApprover.employeeId); // Debug
            }
          }
        }
      }

      // Notify admin of status change (except for Admin's own actions)
      const admin = await Employee.findOne({ loginType: "Admin" });
      if (admin && user.loginType !== "Admin") {
        await Notification.create({
          userId: admin.employeeId,
          message: `OD request status for ${od.name} changed to ${status} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
        });
        if (global._io) {
          global._io.to(admin.employeeId).emit("notification", {
            message: `OD request status for ${od.name} changed to ${status} at ${userLevel.toUpperCase()}. Reason: ${reason || "No reason provided"}`,
          });
          console.log('Notification sent to admin:', admin.employeeId); // Debug
        }
      }

      console.log('PUT /approve completed successfully'); // Debug end
      res.json(od);
    } catch (err) {
      console.error("OD approval error:", err.stack);
      res.status(500).json({ message: "Server error", error: err.message });
    }
  }
);

router.get('/my-approvals', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { type = 'pending', employeeId, fromDate, toDate, page = 1, limit = 10 } = req.query;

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

    // Apply additional filters
    if (employeeId) {
      if (!/^[A-Za-z0-9]+$/.test(employeeId)) {
        return res.status(400).json({ message: 'Invalid Employee ID format' });
      }
      query.employeeId = employeeId;
    }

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
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .select('employeeId name designation department dateOut dateIn timeOut timeIn purpose placeUnitVisit odType subtype numberOfDays estimatedTime initialStatus status statusHistory');

    res.json({ odRecords, total });
  } catch (err) {
    console.error('Fetch my OD approvals error:', err.stack);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;


