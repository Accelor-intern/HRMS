// Create this file: /utils/shiftActivationCron.js
import cron from 'node-cron';
import Employee from '../models/Employee.js';
import Audit from '../models/Audit.js';

/**
 * Activates upcoming shifts that should be effective today
 * Runs every day at 12:01 AM
 */
export const startShiftActivationCron = () => {
  // Run at 12:01 AM every day (1 minute past midnight)
  cron.schedule('35 03 * * *', async () => {
    console.log('🕐 Running shift activation cron job...');
    
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      // Find all employees with upcoming shifts
      const employees = await Employee.find({
        'upcomingShifts.0': { $exists: true } // Has at least one upcoming shift
      });
      
      console.log(`📋 Found ${employees.length} employees with upcoming shifts`);
      
      let activatedCount = 0;
      
      for (const employee of employees) {
        let shiftActivated = false;
        
        // Sort upcoming shifts by effectiveFrom
        employee.upcomingShifts.sort((a, b) => 
          new Date(a.effectiveFrom) - new Date(b.effectiveFrom)
        );
        
        // Find shifts that should be activated today
        let latestShiftToActivate = null;
        const remainingShifts = [];
        
        for (const upcomingShift of employee.upcomingShifts) {
          const effectiveDate = new Date(upcomingShift.effectiveFrom);
          effectiveDate.setHours(0, 0, 0, 0);
          
          if (effectiveDate <= today) {
            // This shift should be activated (keep the latest one)
            latestShiftToActivate = upcomingShift;
          } else {
            // Keep future shifts
            remainingShifts.push(upcomingShift);
          }
        }
        
        // Activate the shift if found
        if (latestShiftToActivate) {
          employee.shift = latestShiftToActivate.shift;
          employee.shiftEffectiveFrom = latestShiftToActivate.effectiveFrom;
          employee.shiftValidUpto = latestShiftToActivate.validUpto;
          employee.upcomingShifts = remainingShifts;
          
          await employee.save();
          
          console.log(`✅ Activated shift "${latestShiftToActivate.shift}" for employee ${employee.employeeId}`);
          
          // Audit log
          try {
            await Audit.create({
              action: 'auto_activate_shift',
              user: 'system_cron',
              details: `Auto-activated shift ${latestShiftToActivate.shift} for employee ${employee.employeeId} (effective from ${latestShiftToActivate.effectiveFrom})`,
            });
          } catch (auditErr) {
            console.warn('Audit logging failed:', auditErr.message);
          }
          
          activatedCount++;
          shiftActivated = true;
        }
        
        if (!shiftActivated) {
          console.log(`ℹ️ No shifts to activate for employee ${employee.employeeId}`);
        }
      }
      
      console.log(`✅ Shift activation cron completed. Activated ${activatedCount} shifts.`);
    } catch (error) {
      console.error('❌ Error in shift activation cron:', error);
    }
  });
  
  console.log('✅ Shift activation cron job scheduled (runs daily at 12:01 AM)');
};

/**
 * Manual trigger for immediate shift activation (useful for testing)
 */
export const triggerShiftActivationNow = async () => {
  console.log('🔄 Manually triggering shift activation...');
  
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const employees = await Employee.find({
      'upcomingShifts.0': { $exists: true }
    });
    
    console.log(`📋 Found ${employees.length} employees with upcoming shifts`);
    
    let activatedCount = 0;
    
    for (const employee of employees) {
      employee.upcomingShifts.sort((a, b) => 
        new Date(a.effectiveFrom) - new Date(b.effectiveFrom)
      );
      
      let latestShiftToActivate = null;
      const remainingShifts = [];
      
      for (const upcomingShift of employee.upcomingShifts) {
        const effectiveDate = new Date(upcomingShift.effectiveFrom);
        effectiveDate.setHours(0, 0, 0, 0);
        
        if (effectiveDate <= today) {
          latestShiftToActivate = upcomingShift;
        } else {
          remainingShifts.push(upcomingShift);
        }
      }
      
      if (latestShiftToActivate) {
        employee.shift = latestShiftToActivate.shift;
        employee.shiftEffectiveFrom = latestShiftToActivate.effectiveFrom;
        employee.shiftValidUpto = latestShiftToActivate.validUpto;
        employee.upcomingShifts = remainingShifts;
        
        await employee.save();
        
        console.log(`✅ Activated shift "${latestShiftToActivate.shift}" for employee ${employee.employeeId}`);
        activatedCount++;
      }
    }
    
    console.log(`✅ Manual activation completed. Activated ${activatedCount} shifts.`);
    return { success: true, activatedCount };
  } catch (error) {
    console.error('❌ Error in manual shift activation:', error);
    return { success: false, error: error.message };
  }
};