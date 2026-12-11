import React from 'react';
import { Timeslip } from '@/types/timeslip';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Clock, MapPin, TrendingUp, Check, X, Edit, ExternalLink, Zap, Trash2, GraduationCap } from 'lucide-react';
import { format } from 'date-fns';
import BillStatus from './BillStatus';

interface TimeslipCardProps {
  timeslip: Timeslip;
  isAdmin: boolean;
  onEdit?: (timeslip: Timeslip) => void;
  onApprove?: (id: string) => void;
  onReject?: (id: string) => void;
  onDelete?: (id: string) => void;
  /** Admin-only: create the QuickBooks bill again after a failure. */
  onRetryBill?: (id: string) => void;
  retryingBill?: boolean;
  /** On a trainer's training timeslip: the driver they trained. */
  trainedName?: string;
  /** Admin-only, on the trained driver's timeslip: who trained them. Never passed for drivers. */
  trainerName?: string;
}

const TimeslipCard: React.FC<TimeslipCardProps> = ({
  timeslip,
  isAdmin,
  onEdit,
  onApprove,
  onReject,
  onDelete,
  onRetryBill,
  retryingBill,
  trainedName,
  trainerName
}) => {
  const trainingBadge = timeslip.is_training ? (
    <Badge variant="outline" className="gap-1 border-primary/40 text-primary">
      <GraduationCap className="h-3 w-3" /> Driver Training
    </Badge>
  ) : null;
  const trainingLine = timeslip.is_training ? (
    <p className="text-sm text-muted-foreground">Trained {trainedName || 'a driver'}</p>
  ) : null;


  const statusColors = {
    draft: 'border-transparent bg-status-waiting text-status-waiting-foreground',
    approved: 'border-transparent bg-status-done text-primary-foreground',
    rejected: 'border-transparent bg-status-failed text-primary-foreground'
  };

  // Only per-mile drivers get the cut-down view; hourly drivers keep the full card
  if (!isAdmin && timeslip.pay_type === "per_mile") {
    return (
      <Card className="min-w-0 overflow-hidden">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 flex-wrap">
            <span className="break-words">{format(new Date(timeslip.date), 'EEEE, MMMM d, yyyy')}</span>
            <Badge variant="outline" className={statusColors[timeslip.status]}>
              {timeslip.status}
            </Badge>
            {trainingBadge}
          </CardTitle>
          {trainingLine}
        </CardHeader>
        <CardContent>
          <div className="text-sm space-y-1 p-3 bg-muted rounded-lg">
            <div className="flex justify-between">
              <span>Mileage:</span>
              <span className="font-medium">{timeslip.mileage ?? 0} miles</span>
            </div>
            <div className="flex justify-between">
              <span>Per-mile rate:</span>
              <span className="font-medium">£{(timeslip.per_mile_rate ?? 0).toFixed(2)}/mile</span>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="hover:shadow-md transition-shadow min-w-0 overflow-hidden">
        <CardHeader>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0 flex-1">
              <CardTitle className="flex items-center gap-2 flex-wrap">
                <span className="break-words">{timeslip.driver?.name || 'Unknown Driver'}</span>
                <Badge variant="outline" className={statusColors[timeslip.status]}>
                  {timeslip.status}
                </Badge>
                {trainingBadge}
              </CardTitle>
              <CardDescription>
                {format(new Date(timeslip.date), 'EEEE, MMMM d, yyyy')}
              </CardDescription>
              {trainingLine}
              {isAdmin && !timeslip.is_training && trainerName && (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <GraduationCap className="h-3 w-3" /> Trainer: {trainerName}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-primary">
                £{(timeslip.total_pay ?? 0).toFixed(2)}
              </p>
              <p className="text-xs text-muted-foreground">Total Pay</p>
            </div>
          </div>
        </CardHeader>


        <CardContent className="space-y-4">
          {/* Hours Breakdown */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
              <div className="flex items-center gap-1">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">{timeslip.driving_hours}h</span>
                <span className="text-muted-foreground">driving</span>
              </div>
              <div className="flex items-center gap-1">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">{timeslip.stop_hours}h</span>
                <span className="text-muted-foreground">stops</span>
              </div>
              <div className="flex items-center gap-1">
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">{timeslip.lunch_hours}h</span>
                <span className="text-muted-foreground">loading</span>
              </div>
            </div>
            
            {timeslip.custom_addons && timeslip.custom_addons.length > 0 && (
              <div className="space-y-1">
                {timeslip.custom_addons.map((addon, index) => (
                  <div key={index} className="flex items-center gap-1 text-sm text-primary">
                    <Zap className="h-4 w-4" />
                    <span className="font-medium">{addon.hours}h</span>
                    <span>{addon.title}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pay Details */}
          <div className="text-sm space-y-1 p-3 bg-muted rounded-lg">
            <div className="flex justify-between">
              <span>Total Hours:</span>
              <span className="font-medium">{timeslip.total_hours}h</span>
            </div>
            {isAdmin && <div className="flex justify-between">
              <span>Hourly Rate:</span>
              <span className="font-medium">{timeslip.pay_type === "per_mile" ? `£${(timeslip.per_mile_rate ?? 0).toFixed(2)}/mile` : `£${(timeslip.hourly_rate ?? 0).toFixed(2)}/h`}</span>
            </div>}
            {(timeslip.van_allowance ?? 0) > 0 && (
              <div className="flex justify-between text-primary">
                <span>Van Allowance:</span>
                <span className="font-medium">£{(timeslip.van_allowance ?? 0).toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Total Stops:</span>
              <span className="font-medium">{timeslip.total_stops}</span>
            </div>
            {isAdmin && timeslip.mileage && (
              <div className="flex justify-between text-muted-foreground">
                <span>Mileage:</span>
                <span className="font-medium">{timeslip.mileage} miles</span>
              </div>
            )}
            {isAdmin && timeslip.vehicle && (
              <div className="flex justify-between text-muted-foreground">
                <span>Vehicle:</span>
                <span className="font-medium">
                  {timeslip.vehicle.registration}
                  {timeslip.vehicle.make ? ` — ${timeslip.vehicle.make}` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Route Links */}
          {timeslip.route_links && timeslip.route_links.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Route Maps:</p>
              <div className="flex flex-wrap gap-2">
                {timeslip.route_links.map((link, index) => (
                  <Button
                    key={index}
                    variant="outline"
                    size="sm"
                    onClick={() => window.open(link, '_blank')}
                  >
                    <ExternalLink className="h-3 w-3 mr-1" />
                    Route {index + 1}
                  </Button>
                ))}
              </div>
            </div>
          )}


          {/* Admin Notes */}
          {timeslip.admin_notes && (
            <div className="text-sm p-3 bg-muted rounded-lg">
              <p className="font-medium mb-1">Admin Notes:</p>
              <p className="text-muted-foreground">{timeslip.admin_notes}</p>
            </div>
          )}

          {isAdmin && <BillStatus slip={timeslip} onRetry={onRetryBill} retrying={retryingBill} />}

          {/* Admin Actions */}
          {isAdmin && (
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onEdit?.(timeslip)}
                className="sm:flex-1"
              >
                <Edit className="h-4 w-4 mr-1" />
                Edit
              </Button>
              {timeslip.status === 'draft' && (
                <>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => onApprove?.(timeslip.id)}
                    className="sm:flex-1"
                  >
                    <Check className="h-4 w-4 mr-1" />
                    Approve
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => onReject?.(timeslip.id)}
                    className="sm:flex-1"
                  >
                    <X className="h-4 w-4 mr-1" />
                    Reject
                  </Button>
                </>
              )}
              <Button
                variant="destructive"
                size="sm"
                onClick={() => onDelete?.(timeslip.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
        )}

      </CardContent>
    </Card>
  );
};

export default TimeslipCard;
