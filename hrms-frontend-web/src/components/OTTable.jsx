import React, { useState, useEffect } from "react";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "../components/ui/table";
import { Button } from "../components/ui/button";
import { useToast } from "../hooks/use-toast";
import OTForm from "./OTForm";

function OTTable({ unclaimedOTRecords, claimedOTRecords, onClaimSuccess }) {
  const { toast } = useToast();
  const [selectedOT, setSelectedOT] = useState(null);
  const [timers, setTimers] = useState({});

  useEffect(() => {
    const updateTimers = () => {
      const newTimers = {};
      unclaimedOTRecords.forEach((record) => {
        if (record.claimDeadline) {
          const deadline = new Date(record.claimDeadline);
          const now = new Date();
          const timeLeft = deadline - now;
          
          if (timeLeft > 0) {
            const hours = Math.floor(timeLeft / (1000 * 60 * 60));
            const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
            newTimers[record._id] = `${hours}h ${minutes}m`;
          } else {
            newTimers[record._id] = "Expired";
          }
        } else {
          newTimers[record._id] = "No deadline";
        }
      });
      setTimers(newTimers);
    };

    updateTimers();
    const interval = setInterval(updateTimers, 60000); // Update every minute
    return () => clearInterval(interval);
  }, [unclaimedOTRecords]);

  const isClaimed = (record) => {
    const recordDate = new Date(record.date).toDateString();
    return claimedOTRecords.some(
      (claimed) => new Date(claimed.date).toDateString() === recordDate
    );
  };

  const getStatusText = (claim) => {
    const { hod, ceo, admin } = claim.status;
    
    if (admin === 'Acknowledged') {
      return 'Completed';
    } else if (hod === 'Rejected' || ceo === 'Rejected') {
      return 'Rejected';
    } else if (admin === 'Pending' && ceo === 'Approved') {
      return 'Admin Review';
    } else if (ceo === 'Pending' && (hod === 'Approved' || hod === 'Submitted')) {
      return 'CEO Review';
    } else if (hod === 'Pending') {
      return 'HOD Review';
    }
    
    return 'Processing';
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'Completed': return 'text-green-600 font-semibold';
      case 'Rejected': return 'text-red-600 font-semibold';
      case 'Admin Review': return 'text-blue-600 font-semibold';
      case 'CEO Review': return 'text-yellow-600 font-semibold';
      case 'HOD Review': return 'text-orange-600 font-semibold';
      default: return 'text-gray-600';
    }
  };

  const canClaim = (record) => {
    return record.hours >= 1 && 
           timers[record._id] !== "Expired" && 
           !isClaimed(record) && 
           !record.isExpired;
  };

  return (
    <>
      <div className="space-y-6">
        {/* Unclaimed OT Records */}
        <div>
          <h3 className="text-lg font-semibold mb-3">Unclaimed OT Records</h3>
          <div className="overflow-x-auto">
            <Table className="min-w-full">
              <TableHeader>
                <TableRow>
                  <TableHead className="font-semibold">Date</TableHead>
                  <TableHead className="font-semibold">Day</TableHead>
                  <TableHead className="font-semibold">Hours</TableHead>
                  <TableHead className="font-semibold">Time Left</TableHead>
              
                  <TableHead className="font-semibold">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unclaimedOTRecords.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-4 text-gray-500">
                      No unclaimed OT records available.
                    </TableCell>
                  </TableRow>
                ) : (
                  unclaimedOTRecords.map((record) => (
                    <TableRow key={record._id} className="hover:bg-gray-50">
                      <TableCell>
                        {new Date(record.date).toLocaleDateString('en-IN')}
                      </TableCell>
                      <TableCell>
                        <span className={record.day === 'Sunday' ? 'text-red-600 font-semibold' : ''}>
                          {record.day}
                        </span>
                      </TableCell>
                      <TableCell>{record.hours}h</TableCell>
                      <TableCell>
                        <span className={timers[record._id] === "Expired" ? 'text-red-600 font-semibold' : 'text-blue-600'}>
                          {timers[record._id] || "Loading..."}
                        </span>
                      </TableCell>
                   
                      <TableCell>
                        <Button
                          size="sm"
                          onClick={() => setSelectedOT(record)}
                          className="bg-blue-500 hover:bg-blue-600 text-white"
                          disabled={!canClaim(record)}
                        >
                          {timers[record._id] === "Expired" ? "Expired" : 
                           isClaimed(record) ? "Claimed" : "Claim"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        {/* Claimed OT Records */}
        {claimedOTRecords.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold mb-3">Recent OT Claims</h3>
            <div className="overflow-x-auto">
              <Table className="min-w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead className="font-semibold">Date</TableHead>
                    <TableHead className="font-semibold">Hours</TableHead>
                  
                    <TableHead className="font-semibold">Status</TableHead>
                    <TableHead className="font-semibold">Submitted</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {claimedOTRecords.slice(0, 5).map((claim) => {
                    const status = getStatusText(claim);
                    return (
                      <TableRow key={claim._id} className="hover:bg-gray-50">
                        <TableCell>
                          {new Date(claim.date).toLocaleDateString('en-IN')}
                        </TableCell>
                        <TableCell>{claim.hours}h</TableCell>
                      
                        <TableCell>
                          <span className={getStatusColor(status)}>
                            {status}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-gray-500">
                          {new Date(claim.createdAt).toLocaleDateString('en-IN')}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </div>

      {/* OT Form Modal */}
      {selectedOT && (
        <OTForm
          open={!!selectedOT}
          onOpenChange={() => setSelectedOT(null)}
          otRecord={selectedOT}
          onClaimSuccess={() => {
            onClaimSuccess();
            toast({
              title: "Success",
              description: "OT claim submitted successfully! You can track its progress above.",
            });
          }}
        />
      )}
    </>
  );
}

export default OTTable;