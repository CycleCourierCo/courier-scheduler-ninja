/**
 * User Management lists users first, then address-book contacts, as one paged list.
 * Users are already in memory; contacts are fetched from the server a page at a time,
 * so this works out which slice of each a page needs.
 */
export interface DirectoryWindow {
  total: number;
  totalPages: number;
  /** The page actually shown (clamped into range). */
  page: number;
  /** Slice of the in-memory user list: [userFrom, userTo). */
  userFrom: number;
  userTo: number;
  /** Offset into the contacts and how many to fetch (0 = none on this page). */
  contactFrom: number;
  contactTake: number;
  /** 1-based positions for "Showing a–b of N" (0 when empty). */
  showingFrom: number;
  showingTo: number;
}

export function directoryWindow(input: {
  page: number;
  size: number;
  userCount: number;
  contactCount: number;
}): DirectoryWindow {
  const size = Math.max(1, Math.floor(input.size) || 1);
  const users = Math.max(0, input.userCount);
  const contacts = Math.max(0, input.contactCount);
  const total = users + contacts;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Math.floor(input.page) || 1), totalPages);
  const start = (page - 1) * size;
  const end = Math.min(start + size, total);
  const userFrom = Math.min(start, users);
  const userTo = Math.min(end, users);
  const contactFrom = Math.max(0, start - users);
  const contactTake = Math.max(0, end - Math.max(start, users));
  return {
    total,
    totalPages,
    page,
    userFrom,
    userTo,
    contactFrom,
    contactTake,
    showingFrom: total === 0 ? 0 : start + 1,
    showingTo: end,
  };
}
