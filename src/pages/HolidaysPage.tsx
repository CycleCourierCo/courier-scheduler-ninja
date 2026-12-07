import React, { useState, useEffect } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { CalendarOff, CalendarCheck, Trash2, Plus } from "lucide-react";
import Layout from "@/components/Layout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchHolidays, addHoliday, deleteHoliday, Holiday } from "@/services/holidayService";
import {
  fetchAllowedFridays,
  addAllowedFriday,
  deleteAllowedFriday,
  AllowedFriday,
} from "@/services/allowedFridaysService";
import { TableError, TableSkeleton } from "@/components/ui/table-states";

const HolidaysPage: React.FC = () => {
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [selectedDates, setSelectedDates] = useState<Date[]>([]);
  const [holidayName, setHolidayName] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [holidaysFailed, setHolidaysFailed] = useState(false);
  const [fridaysFailed, setFridaysFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [allowedFridays, setAllowedFridays] = useState<AllowedFriday[]>([]);
  const [selectedFridays, setSelectedFridays] = useState<Date[]>([]);
  const [fridayName, setFridayName] = useState("");
  const [isLoadingFridays, setIsLoadingFridays] = useState(true);
  const [isSubmittingFriday, setIsSubmittingFriday] = useState(false);

  const loadHolidays = async () => {
    try {
      const data = await fetchHolidays();
      setHolidays(data);
      setHolidaysFailed(false);
    } catch {
      setHolidaysFailed(true);
    } finally {
      setIsLoading(false);
    }
  };

  const loadAllowedFridays = async () => {
    try {
      const data = await fetchAllowedFridays();
      setAllowedFridays(data);
      setFridaysFailed(false);
    } catch {
      setFridaysFailed(true);
    } finally {
      setIsLoadingFridays(false);
    }
  };

  useEffect(() => {
    loadHolidays();
    loadAllowedFridays();
  }, []);

  const existingHolidayDates = holidays.map((h) => h.date);
  const existingFridayDates = allowedFridays.map((f) => f.date);

  const handleAdd = async () => {
    if (!holidayName.trim()) {
      toast.error("Give this holiday a name so it's easy to spot in the calendar (e.g. Christmas Day).");
      return;
    }
    if (selectedDates.length === 0) {
      toast.error("Pick at least one date on the calendar to mark as a holiday.");
      return;
    }

    setIsSubmitting(true);
    let added = 0;
    let skipped = 0;

    for (const date of selectedDates) {
      const dateStr = format(date, "yyyy-MM-dd");
      if (existingHolidayDates.includes(dateStr)) {
        skipped++;
        continue;
      }
      try {
        await addHoliday(dateStr, holidayName.trim());
        added++;
      } catch {
        skipped++;
      }
    }

    if (added > 0) toast.success(`Added ${added} holiday date${added > 1 ? "s" : ""}`);
    if (skipped > 0) toast.warning(`${skipped} date${skipped > 1 ? "s" : ""} already existed or failed`);

    setSelectedDates([]);
    setHolidayName("");
    await loadHolidays();
    setIsSubmitting(false);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteHoliday(id);
      toast.success("Holiday removed");
      await loadHolidays();
    } catch {
      toast.error("Couldn't remove this holiday. Try again in a moment.");
    }
  };

  const handleAddFriday = async () => {
    if (!fridayName.trim()) {
      toast.error("Add a short note so staff know why this Friday is allowed (e.g. 'End of month push').");
      return;
    }
    if (selectedFridays.length === 0) {
      toast.error("Pick at least one Friday on the calendar to allow bookings.");
      return;
    }

    setIsSubmittingFriday(true);
    let added = 0;
    let skipped = 0;

    for (const date of selectedFridays) {
      const dateStr = format(date, "yyyy-MM-dd");
      if (existingFridayDates.includes(dateStr)) {
        skipped++;
        continue;
      }
      try {
        await addAllowedFriday(dateStr, fridayName.trim());
        added++;
      } catch {
        skipped++;
      }
    }

    if (added > 0) toast.success(`Added ${added} Friday${added > 1 ? "s" : ""}`);
    if (skipped > 0) toast.warning(`${skipped} Friday${skipped > 1 ? "s" : ""} already existed or failed`);

    setSelectedFridays([]);
    setFridayName("");
    await loadAllowedFridays();
    setIsSubmittingFriday(false);
  };

  const handleDeleteFriday = async (id: string) => {
    try {
      await deleteAllowedFriday(id);
      toast.success("Allowed Friday removed");
      await loadAllowedFridays();
    } catch {
      toast.error("Couldn't remove this date. Try again in a moment.");
    }
  };

  const holidayDateObjects = holidays.map((h) => new Date(h.date + "T00:00:00"));
  const allowedFridayObjects = allowedFridays.map((f) => new Date(f.date + "T00:00:00"));

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-5xl">
        <h1 className="text-3xl font-bold mb-6 flex items-center gap-2">
          <CalendarOff className="h-8 w-8 text-primary" />
          Holiday Management
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Add holidays card */}
          <Card>
            <CardHeader>
              <CardTitle>Add Holidays</CardTitle>
              <CardDescription>
                Select dates and provide a name. These dates will be blocked on sender and receiver availability calendars.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="holiday-name">Holiday Name</Label>
                <Input
                  id="holiday-name"
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                  placeholder="e.g. Christmas Day, Bank Holiday"
                />
              </div>

              <div className="border rounded-md p-2 bg-background">
                <Calendar
                  mode="multiple"
                  selected={selectedDates}
                  onSelect={(dates) => setSelectedDates(dates || [])}
                  className="p-3 pointer-events-auto"
                  modifiers={{ holiday: holidayDateObjects }}
                  modifiersClassNames={{ holiday: "bg-destructive/20 text-destructive font-semibold" }}
                />
              </div>

              {selectedDates.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {selectedDates.length} date{selectedDates.length > 1 ? "s" : ""} selected
                </p>
              )}

              <Button
                onClick={handleAdd}
                disabled={isSubmitting || !holidayName.trim() || selectedDates.length === 0}
                className="w-full"
              >
                <Plus className="mr-2 h-4 w-4" />
                {isSubmitting ? "Adding..." : "Add Holiday"}
              </Button>
            </CardContent>
          </Card>

          {/* Existing holidays card */}
          <Card>
            <CardHeader>
              <CardTitle>Existing Holidays</CardTitle>
              <CardDescription>
                {holidays.length} holiday{holidays.length !== 1 ? "s" : ""} configured
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <TableSkeleton headers={["Date", "Name", ""]} rows={8} />
              ) : holidaysFailed ? (
                <TableError message="Holidays didn't load." onRetry={loadHolidays} />
              ) : holidays.length === 0 ? (
                <p className="text-muted-foreground italic">No holidays added yet.</p>
              ) : (
                <div className="max-h-[500px] overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead className="w-[60px]"><span className="sr-only">Actions</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {holidays.map((holiday) => (
                        <TableRow key={holiday.id}>
                          <TableCell>
                            {format(new Date(holiday.date + "T00:00:00"), "EEE, MMM do yyyy")}
                          </TableCell>
                          <TableCell>{holiday.name}</TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete ${holiday.name}`}
                              onClick={() => handleDelete(holiday.id)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <h2 className="text-2xl font-bold mt-10 mb-4 flex items-center gap-2">
          <CalendarCheck className="h-7 w-7 text-primary" />
          Allowed Fridays
        </h2>
        <p className="text-sm text-muted-foreground mb-4">
          Fridays are blocked by default on customer availability calendars. Add specific Fridays here to make them
          selectable.
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Add allowed Fridays card */}
          <Card>
            <CardHeader>
              <CardTitle>Add Allowed Friday</CardTitle>
              <CardDescription>
                Only Friday dates are pickable. Customers will then be able to choose these dates on their availability calendar.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="friday-name">Note / Reason</Label>
                <Input
                  id="friday-name"
                  value={fridayName}
                  onChange={(e) => setFridayName(e.target.value)}
                  placeholder="e.g. Easter cover, Special operations"
                />
              </div>

              <div className="border rounded-md p-2 bg-background">
                <Calendar
                  mode="multiple"
                  selected={selectedFridays}
                  onSelect={(dates) => setSelectedFridays(dates || [])}
                  disabled={(date) => date.getDay() !== 5}
                  className="p-3 pointer-events-auto"
                  modifiers={{ allowed: allowedFridayObjects }}
                  modifiersClassNames={{ allowed: "bg-green-500/20 text-green-700 dark:text-green-400 font-semibold" }}
                />
              </div>

              {selectedFridays.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {selectedFridays.length} Friday{selectedFridays.length > 1 ? "s" : ""} selected
                </p>
              )}

              <Button
                onClick={handleAddFriday}
                disabled={isSubmittingFriday || !fridayName.trim() || selectedFridays.length === 0}
                className="w-full"
              >
                <Plus className="mr-2 h-4 w-4" />
                {isSubmittingFriday ? "Adding..." : "Allow Friday"}
              </Button>
            </CardContent>
          </Card>

          {/* Existing allowed Fridays card */}
          <Card>
            <CardHeader>
              <CardTitle>Allowed Fridays</CardTitle>
              <CardDescription>
                {allowedFridays.length} Friday{allowedFridays.length !== 1 ? "s" : ""} allowed
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingFridays ? (
                <TableSkeleton headers={["Date", "Note", ""]} rows={8} />
              ) : fridaysFailed ? (
                <TableError message="Allowed Fridays didn't load." onRetry={loadAllowedFridays} />
              ) : allowedFridays.length === 0 ? (
                <p className="text-muted-foreground italic">No Fridays allowed yet.</p>
              ) : (
                <div className="max-h-[500px] overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Note</TableHead>
                        <TableHead className="w-[60px]"><span className="sr-only">Actions</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allowedFridays.map((friday) => (
                        <TableRow key={friday.id}>
                          <TableCell>
                            {format(new Date(friday.date + "T00:00:00"), "EEE, MMM do yyyy")}
                          </TableCell>
                          <TableCell>{friday.name}</TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete allowed Friday ${friday.date}`}
                              onClick={() => handleDeleteFriday(friday.id)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
};

export default HolidaysPage;
