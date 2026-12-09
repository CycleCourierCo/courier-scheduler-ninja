import React from 'react';
import { format } from 'date-fns';
import { Clock } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DayWork, formatMinutes } from '@/services/mechanicWorkService';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  work: DayWork;
  /** Who and when, e.g. "Imran Ali · Tuesday 8 December". */
  subtitle?: string;
}

/** The jobs behind a mechanic timeslip, each with how long its bike has been with us. */
const WorkDoneDialog: React.FC<Props> = ({ open, onOpenChange, work, subtitle }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[85dvh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-3 p-4 sm:p-6">
      <DialogHeader className="pr-8 text-left">
        <DialogTitle>Work done</DialogTitle>
        <DialogDescription>
          {subtitle ? `${subtitle} · ` : ''}
          {work.items.length} {work.items.length === 1 ? 'job' : 'jobs'} · {formatMinutes(work.totalMinutes)} recorded
        </DialogDescription>
      </DialogHeader>
      <ul className="-mx-1 min-h-0 flex-1 divide-y overflow-y-auto px-1">
        {work.items.map((item, i) => (
          <li key={i} className="flex items-start justify-between gap-3 py-2.5 text-sm">
            <div className="min-w-0 space-y-0.5">
              <div className="break-words font-medium">{item.label}</div>
              <div className="break-all text-xs text-muted-foreground">
                {format(new Date(item.at), 'HH:mm')}
                {item.detail ? ` · ${item.detail}` : ''}
              </div>
              {item.withUs && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3 shrink-0" />
                  {item.withUs}
                </div>
              )}
            </div>
            <span className="shrink-0 tabular-nums text-muted-foreground">{formatMinutes(item.minutes)}</span>
          </li>
        ))}
      </ul>
    </DialogContent>
  </Dialog>
);

export default WorkDoneDialog;
