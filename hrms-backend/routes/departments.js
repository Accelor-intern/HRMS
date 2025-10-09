// Complete departments.js with debug logs
import express from 'express';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';
import Audit from '../models/Audit.js';
import auth from '../middleware/auth.js';
import role from '../middleware/role.js';
import mongoose from 'mongoose';

const router = express.Router();

router.get('/', auth, async (req, res) => {
  try {
    const user = await Employee.findById(req.user.id).populate('department');
    
    if (!user) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    console.log('=== DEPARTMENT FETCH DEBUG ===');
    console.log('User:', user.name);
    console.log('User Role:', req.user.role);
    console.log('User Department (raw):', user.department);
    console.log('Is Array:', Array.isArray(user.department));
    
    let departments;

    // If user is HOD, return only their assigned departments
    if (req.user.role === 'HOD') {
      if (!user.department || (Array.isArray(user.department) && user.department.length === 0)) {
        console.log('No departments assigned to this HOD');
        return res.json([]); // No departments assigned
      }

      // Handle both single department and array of departments
      const deptArray = Array.isArray(user.department) ? user.department : [user.department];
      console.log('Department Array:', deptArray);
      
      // Map to extract _id and name properly
      departments = deptArray.map(dept => {
        // Check if dept is populated (has _id and name) or just an ObjectId
        if (dept && typeof dept === 'object' && dept._id) {
          console.log('Mapped dept:', { _id: dept._id.toString(), name: dept.name });
          return {
            _id: dept._id.toString(),
            name: dept.name
          };
        } else {
          console.log('Department not properly populated:', dept);
          return null;
        }
      }).filter(d => d !== null); // Remove any null entries

      // If departments weren't populated, fetch them manually
      if (departments.length === 0) {
        console.log('Departments not populated, fetching manually...');
        const deptIds = deptArray.map(d => d.toString());
        const fetchedDepts = await Department.find({ _id: { $in: deptIds } }).select('name');
        departments = fetchedDepts;
        console.log('Manually fetched departments:', departments);
      }

      console.log('Final departments for HOD:', departments);
    } else {
      // For Admin, CEO, and other roles, return all departments
      departments = await Department.find().select('name');
      console.log('Returning all departments for role:', req.user.role);
    }

    console.log('=== END DEBUG ===');
    res.json(departments);
  } catch (err) {
    console.error('Error fetching departments:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create a department (Admin only)
router.post('/', auth, role(['Admin']), async (req, res) => {
  try {
    const department = new Department({ name: req.body.name });
    await department.save();
    await Audit.create({
      userId: req.user.employeeId,
      action: 'Create Department',
      details: `Created department ${req.body.name}`,
    });
    res.status(201).json(department);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Update a department (Admin only)
router.put('/:id', auth, role(['Admin']), async (req, res) => {
  try {
    const department = await Department.findById(req.params.id);
    if (!department) return res.status(404).json({ message: 'Department not found' });

    department.name = req.body.name;
    await department.save();
    await Audit.create({
      userId: req.user.employeeId,
      action: 'Update Department',
      details: `Updated department ${department.name}`,
    });
    res.json(department);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete a department (Admin only)
router.delete('/:id', auth, role(['Admin']), async (req, res) => {
  try {
    const department = await Department.findById(req.params.id);
    if (!department) return res.status(404).json({ message: 'Department not found' });

    const employees = await Employee.find({ department: req.params.id });
    if (employees.length > 0)
      return res.status(400).json({ message: 'Cannot delete department with assigned employees' });

    await Department.deleteOne({ _id: req.params.id });
    await Audit.create({
      userId: req.user.employeeId,
      action: 'Delete Department',
      details: `Deleted department ${department.name}`,
    });
    res.json({ message: 'Department deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;