import express from 'express';
import Attendance from '../models/Attendance.js';
import Leave from '../models/Leave.js';
import OD from '../models/OD.js';
import CompensatoryClaim from '../models/CompensatoryClaim.js';
import OTClaim from '../models/OTClaim.js';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';
import ApologyCount from '../models/ApologyCount.js';
import auth from '../middleware/auth.js';

const router = express.Router();

console.log('✅ Salary Compilation routes module loaded');

// Health check route
router.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Salary compilation routes working' });
});

// Get departments
router.get('/departments', auth, async (req, res) => {
  console.log('📍 Hit /departments route');
  try {
    const departments = await Department.find().select('_id name').sort({ name: 1 });
    console.log(`✅ Found ${departments.length} departments`);
    res.json(departments);
  } catch (error) {
    console.error('Error fetching departments:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get employees with proper department population
router.get('/employees', auth, async (req, res) => {
  console.log('📍 Hit /employees route');
  try {
    const employees = await Employee.find({ status: 'Working' })
      .select('employeeId name designation department paidLeaves medicalLeaves')
      .populate({
        path: 'department',
        select: 'name',
        strictPopulate: false
      })
      .sort({ name: 1 });
    
    // Transform department array to string for display
    const transformedEmployees = employees.map(emp => {
      const empObj = emp.toObject();
      // Handle department array
      if (Array.isArray(empObj.department)) {
        empObj.departmentName = empObj.department.map(d => d?.name || 'N/A').join(', ');
        empObj.departmentIds = empObj.department.map(d => d?._id?.toString()).filter(Boolean);
      } else if (empObj.department) {
        empObj.departmentName = empObj.department.name || 'N/A';
        empObj.departmentIds = [empObj.department._id?.toString()].filter(Boolean);
      } else {
        empObj.departmentName = 'N/A';
        empObj.departmentIds = [];
      }
      return empObj;
    });
    
    console.log(`✅ Found ${employees.length} employees`);
    res.json(transformedEmployees);
  } catch (error) {
    console.error('Error fetching employees:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get attendance with correct field names
router.get('/attendance', auth, async (req, res) => {
  console.log('📍 Hit /attendance route');
  try {
    const { fromDate, toDate, employeeId, departmentId } = req.query;
    
    console.log('📊 Attendance query params:', { fromDate, toDate, employeeId, departmentId });
    
    let filter = {};
    
    if (fromDate && toDate) {
      filter.logDate = { 
        $gte: new Date(fromDate), 
        $lte: new Date(new Date(toDate).setHours(23, 59, 59, 999)) 
      };
    }
    
    if (employeeId) filter.employeeId = employeeId;
    
    // Handle department filter - department might be in array
    if (departmentId && departmentId !== 'all') {
      filter.department = departmentId;
    }

    console.log('📊 Attendance filter:', JSON.stringify(filter, null, 2));

    const attendance = await Attendance.find(filter)
      .populate({
        path: 'department',
        select: 'name',
        strictPopulate: false
      })
      .sort({ logDate: -1 });

    // Transform attendance to include department name
    const transformedAttendance = attendance.map(att => {
      const attObj = att.toObject();
      attObj.departmentName = attObj.department?.name || 'N/A';
      return attObj;
    });

    console.log(`✅ Found ${attendance.length} attendance records`);

    res.json({ attendance: transformedAttendance });
  } catch (error) {
    console.error('Error fetching attendance:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ✅ FIXED: Get leaves with CORRECT field names from Leave model
router.get('/leaves', auth, async (req, res) => {
  console.log('📍 Hit /leaves route');
  try {
    const { fromDate, toDate, employeeId, departmentId } = req.query;
    
    console.log('📊 Leaves query params:', { fromDate, toDate, employeeId, departmentId });
    
    let filter = {};
    
    if (fromDate && toDate) {
      const startDate = new Date(fromDate);
      startDate.setHours(0, 0, 0, 0);
      const endDate = new Date(toDate);
      endDate.setHours(23, 59, 59, 999);
      
      // ✅ FIXED: Use correct field names from Leave model
      filter.$or = [
        // Full day leaves
        { 'fullDay.from': { $gte: startDate, $lte: endDate } },
        { 'fullDay.to': { $gte: startDate, $lte: endDate } },
        { 
          'fullDay.from': { $lte: startDate },
          'fullDay.to': { $gte: endDate }
        },
        // Half day leaves
        { 'halfDay.date': { $gte: startDate, $lte: endDate } },
        // Short leaves
        { 'shortLeave.date': { $gte: startDate, $lte: endDate } }
      ];
    }
    
    if (employeeId) filter.employeeId = employeeId;
    
    // Handle department filter
    if (departmentId && departmentId !== 'all') {
      filter.department = departmentId;
    }

    console.log('📊 Leaves filter:', JSON.stringify(filter, null, 2));

    const leaves = await Leave.find(filter)
      .populate({
        path: 'department',
        select: 'name',
        strictPopulate: false
      })
      .populate({
        path: 'employee',
        select: 'employeeId name designation department',
        populate: {
          path: 'department',
          select: 'name'
        }
      })
      .sort({ createdAt: -1 });

    // Transform leaves to include computed fields
    const transformedLeaves = leaves.map(leave => {
      const leaveObj = leave.toObject();
      
      // Calculate leave days
      let days = 0;
      if (leaveObj.genre === 'short') {
        days = 0; // Short leaves don't count as full days
      } else if (leaveObj.genre === 'half' || leaveObj.halfDay?.date) {
        days = 0.5;
      } else if (leaveObj.fullDay?.from && leaveObj.fullDay?.to) {
        const from = new Date(leaveObj.fullDay.from);
        const to = new Date(leaveObj.fullDay.to);
        days = Math.ceil((to - from) / (1000 * 60 * 60 * 24)) + 1;
        
        // Adjust for half-day start/end
        if (leaveObj.fullDay.fromDuration === 'half') days -= 0.5;
        if (leaveObj.fullDay.toDuration === 'half') days -= 0.5;
      }
      
      leaveObj.calculatedDays = days;
      leaveObj.departmentName = leaveObj.department?.name || 'N/A';
      
      return leaveObj;
    });

    console.log(`✅ Found ${leaves.length} leave records`);
    
    // Debug: Log sample leave
    if (transformedLeaves.length > 0) {
      console.log('📊 Sample leave:', {
        employeeId: transformedLeaves[0].employeeId,
        leaveType: transformedLeaves[0].leaveType,
        status: transformedLeaves[0].status,
        genre: transformedLeaves[0].genre,
        fullDay: transformedLeaves[0].fullDay,
        calculatedDays: transformedLeaves[0].calculatedDays
      });
    }

    res.json({ leaves: transformedLeaves });
  } catch (error) {
    console.error('Error fetching leaves:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get OD records
router.get('/od', auth, async (req, res) => {
  console.log('📍 Hit /od route');
  try {
    const { fromDate, toDate, employeeId, departmentId } = req.query;
    
    let filter = {};
    
    if (fromDate && toDate) {
      const startDate = new Date(fromDate);
      const endDate = new Date(new Date(toDate).setHours(23, 59, 59, 999));
      
      // OD model might have different date field - check your OD model
      filter.$or = [
        { date: { $gte: startDate, $lte: endDate } },
        { fromDate: { $gte: startDate, $lte: endDate } },
        { 'dates.date': { $gte: startDate, $lte: endDate } }
      ];
    }
    
    if (employeeId) filter.employeeId = employeeId;
    if (departmentId && departmentId !== 'all') {
      filter.department = departmentId;
    }

    const odRecords = await OD.find(filter)
      .populate({
        path: 'department',
        select: 'name',
        strictPopulate: false
      })
      .sort({ createdAt: -1 });

    const transformedOD = odRecords.map(od => {
      const odObj = od.toObject();
      
      // Handle department array
      if (Array.isArray(odObj.department)) {
        odObj.departmentName = odObj.department.map(d => d?.name || 'N/A').join(', ');
      } else {
        odObj.departmentName = odObj.department?.name || 'N/A';
      }
      
      return odObj;
    });

    console.log(`✅ Found ${odRecords.length} OD records`);

    res.json({ odRecords: transformedOD });
  } catch (error) {
    console.error('Error fetching OD records:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get compensatory claims
router.get('/compensatory', auth, async (req, res) => {
  console.log('📍 Hit /compensatory route');
  try {
    const { fromDate, toDate, employeeId, departmentId } = req.query;
    
    let filter = {};
    
    if (fromDate && toDate) {
      filter.date = { 
        $gte: new Date(fromDate), 
        $lte: new Date(new Date(toDate).setHours(23, 59, 59, 999)) 
      };
    }
    
    if (employeeId) filter.employeeId = employeeId;
    if (departmentId && departmentId !== 'all') {
      // Handle department array in CompensatoryClaim
      filter.department = { $in: [departmentId] };
    }

    const compensatoryClaims = await CompensatoryClaim.find(filter)
      .populate({
        path: 'department',
        select: 'name',
        strictPopulate: false
      })
      .sort({ date: -1 });

    const transformedClaims = compensatoryClaims.map(claim => {
      const claimObj = claim.toObject();
      
      // Handle department array
      if (Array.isArray(claimObj.department)) {
        claimObj.departmentName = claimObj.department.map(d => d?.name || 'N/A').join(', ');
      } else {
        claimObj.departmentName = claimObj.department?.name || 'N/A';
      }
      
      return claimObj;
    });

    console.log(`✅ Found ${compensatoryClaims.length} compensatory claims`);

    res.json({ compensatoryClaims: transformedClaims });
  } catch (error) {
    console.error('Error fetching compensatory claims:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get OT claims
router.get('/ot', auth, async (req, res) => {
  console.log('📍 Hit /ot route');
  try {
    const { fromDate, toDate, employeeId, departmentId } = req.query;
    
    let filter = {};
    
    if (fromDate && toDate) {
      filter.date = { 
        $gte: new Date(fromDate), 
        $lte: new Date(new Date(toDate).setHours(23, 59, 59, 999)) 
      };
    }
    
    if (employeeId) filter.employeeId = employeeId;
    if (departmentId && departmentId !== 'all') {
      filter.department = departmentId;
    }

    const otClaims = await OTClaim.find(filter)
      .populate({
        path: 'department',
        select: 'name',
        strictPopulate: false
      })
      .sort({ date: -1 });

    const transformedClaims = otClaims.map(claim => {
      const claimObj = claim.toObject();
      claimObj.departmentName = claimObj.department?.name || 'N/A';
      return claimObj;
    });

    console.log(`✅ Found ${otClaims.length} OT claims`);

    res.json({ otClaims: transformedClaims });
  } catch (error) {
    console.error('Error fetching OT claims:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ✅ NEW: Get apology counts for the period
router.get('/apology-counts', auth, async (req, res) => {
  console.log('📍 Hit /apology-counts route');
  try {
    const { fromDate, toDate, employeeId } = req.query;
    
    let filter = {};
    
    if (fromDate && toDate) {
      const startDate = new Date(fromDate);
      const endDate = new Date(toDate);
      
      filter.year = { $gte: startDate.getFullYear(), $lte: endDate.getFullYear() };
      filter.month = { $gte: startDate.getMonth() + 1, $lte: endDate.getMonth() + 1 };
    }
    
    if (employeeId) filter.employeeId = employeeId;

    const apologyCounts = await ApologyCount.find(filter);

    console.log(`✅ Found ${apologyCounts.length} apology count records`);

    res.json({ apologyCounts });
  } catch (error) {
    console.error('Error fetching apology counts:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// ✅ NEW: Get employee balance info
router.get('/employee-balances', auth, async (req, res) => {
  console.log('📍 Hit /employee-balances route');
  try {
    const { employeeId, departmentId } = req.query;
    
    let filter = { status: 'Working' };
    
    if (employeeId) filter.employeeId = employeeId;
    if (departmentId && departmentId !== 'all') {
      filter.department = { $in: [departmentId] };
    }

    const employees = await Employee.find(filter)
      .select('employeeId name designation department paidLeaves medicalLeaves maternityClaims paternityClaims restrictedHolidays compensatoryLeaves unpaidLeavesTaken')
      .populate({
        path: 'department',
        select: 'name'
      });

    const balances = employees.map(emp => {
      const empObj = emp.toObject();
      
      // Handle department array
      if (Array.isArray(empObj.department)) {
        empObj.departmentName = empObj.department.map(d => d?.name || 'N/A').join(', ');
      } else {
        empObj.departmentName = empObj.department?.name || 'N/A';
      }
      
      return {
        employeeId: empObj.employeeId,
        name: empObj.name,
        designation: empObj.designation,
        departmentName: empObj.departmentName,
        paidLeaves: empObj.paidLeaves || 0,
        medicalLeaves: empObj.medicalLeaves || 0,
        maternityClaims: empObj.maternityClaims || 0,
        paternityClaims: empObj.paternityClaims || 0,
        restrictedHolidays: empObj.restrictedHolidays || 0,
        compensatoryLeaves: empObj.compensatoryLeaves || 0,
        unpaidLeavesTaken: empObj.unpaidLeavesTaken || 0
      };
    });

    console.log(`✅ Found balances for ${balances.length} employees`);

    res.json({ balances });
  } catch (error) {
    console.error('Error fetching employee balances:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

export default router;