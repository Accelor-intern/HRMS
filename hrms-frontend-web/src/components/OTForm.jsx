import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../components/ui/dialog';
import { Label } from '../components/ui/label';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { useToast } from '../hooks/use-toast';
import api from '../services/api';

function OTForm({ open, onOpenChange, otRecord, onClaimSuccess }) {
  const { toast } = useToast();
  const [projectDetails, setProjectDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!projectDetails.trim()) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Project details are required.',
      });
      return;
    }

    setIsSubmitting(true);
    
    const payload = {
      date: otRecord.date,
      hours: Number(otRecord.hours),
      projectDetails: projectDetails.trim(),
    };

    console.log('Submitting OT with payload:', payload);

    try {
      const response = await api.post('/ot', payload);
      toast({
        title: 'Success',
        description: 'OT claim submitted successfully! It will be sent to your HOD for approval.',
      });
      
      // Reset form
      setProjectDetails('');
      
      // Call success callback and close dialog
      onClaimSuccess(response.data);
      onOpenChange(false);
    } catch (error) {
      console.error('OT Claim Error:', error.response?.data || error.message);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error.response?.data?.error || error.response?.data?.message || 'Failed to submit OT claim.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-IN', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const isExpired = otRecord?.isExpired || (otRecord?.claimDeadline && new Date() > new Date(otRecord.claimDeadline));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Submit Overtime Claim</DialogTitle>
            <p className="text-sm text-gray-600">
              Submit your OT claim for approval by your HOD
            </p>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            {/* Display pre-filled data */}
            <div className="space-y-2">
              <Label>Date</Label>
              <Input
                value={formatDate(otRecord?.date) || ''}
                readOnly
                className="bg-gray-100 cursor-not-allowed"
              />
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Day</Label>
                <Input
                  value={otRecord?.day || ''}
                  readOnly
                  className="bg-gray-100 cursor-not-allowed"
                />
              </div>
              
              <div className="space-y-2">
                <Label>Hours</Label>
                <Input
                  value={`${otRecord?.hours || 0} hours`}
                  readOnly
                  className="bg-gray-100 cursor-not-allowed"
                />
              </div>
            </div>

            {/* Claim deadline info */}
            {otRecord?.claimDeadline && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-md">
                <p className="text-sm">
                  <strong>Deadline:</strong> {new Date(otRecord.claimDeadline).toLocaleDateString('en-IN')} at 11:59 PM
                  {isExpired && (
                    <span className="ml-2 text-red-600 font-semibold">(EXPIRED)</span>
                  )}
                </p>
              </div>
            )}


            {/* Project Details */}
            <div className="space-y-2">
              <Label htmlFor="projectDetails">
                Project Details <span className="text-red-500">*</span>
              </Label>
              <Textarea
                id="projectDetails"
                value={projectDetails}
                onChange={(e) => setProjectDetails(e.target.value)}
                placeholder="Please describe the work/project for which OT was done..."
                rows={4}
                required
                disabled={isExpired}
                className={isExpired ? "bg-gray-100 cursor-not-allowed" : ""}
              />
              <p className="text-xs text-gray-500">
                Provide clear details about the project or work that required overtime.
              </p>
            </div>
          </div>
          
          <DialogFooter className="gap-2">
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => onOpenChange(false)} 
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button 
              type="submit" 
              disabled={isSubmitting || isExpired || !projectDetails.trim()}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {isSubmitting ? 'Submitting...' : isExpired ? 'Expired' : 'Submit Claim'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default OTForm;