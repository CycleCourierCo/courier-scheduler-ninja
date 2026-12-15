import type { ComponentType } from "react";
import type { UserRole } from "@/types/user";
import { ScanLine,
  Home, Package, Package2, Upload, Truck, FileText, PoundSterling, Star, Calendar, CalendarClock,
  ClipboardCheck, Warehouse, Clock, Wrench, Car, Fuel, ShieldAlert, Boxes,
  BarChart3, TrendingUp, Inbox, CheckSquare, Megaphone, Mail, BookOpen, User, Users,
  Shield, CalendarOff, Key, Webhook, Store, Lock, KanbanSquare, MapPin,
  MessageSquare, LineChart, Smartphone,
} from "lucide-react";

export type AppRouteSection =
  | "Orders" | "Operations" | "Workshop" | "Fleet" | "Insight" | "Comms" | "Admin";

export interface AppRoute {
  /** Stable key stored in role_route_permissions.route_key */
  key: string;
  /** Primary path used for navigation links */
  path: string;
  label: string;
  section: AppRouteSection;
  icon: ComponentType<{ className?: string }>;
  /** Extra path prefixes covered by this key (detail pages, sub-routes) */
  prefixes?: string[];
  /** Default roles allowed (admin always allowed, never listed) */
  defaultRoles: UserRole[];
  /** Hidden from role menus (still permission-checked) */
  hiddenInMenu?: boolean;
}

const CUSTOMERS: UserRole[] = ["b2b_customer"];

export const APP_ROUTES: AppRoute[] = [
  // Orders
  { key: "dashboard", path: "/dashboard", label: "Dashboard", section: "Orders", icon: Home,
    defaultRoles: [...CUSTOMERS, "route_planner", "sales", "cs_agent"] },
  { key: "create-order", path: "/create-order", label: "Create Order", section: "Orders", icon: Package,
    defaultRoles: [...CUSTOMERS] },
  { key: "bulk-upload", path: "/bulk-upload", label: "Bulk Upload", section: "Orders", icon: Upload,
    defaultRoles: [...CUSTOMERS] },
  { key: "order-detail", path: "/orders", label: "Order Details", section: "Orders", icon: FileText,
    prefixes: ["/orders/"], hiddenInMenu: true,
    defaultRoles: ["route_planner", "cs_agent"] },
  { key: "customer-order-detail", path: "/customer-orders", label: "Customer Order Details", section: "Orders", icon: FileText,
    prefixes: ["/customer-orders/"], hiddenInMenu: true,
    defaultRoles: [...CUSTOMERS, "route_planner", "cs_agent"] },
  { key: "invoices", path: "/invoices", label: "Invoices", section: "Orders", icon: FileText,
    defaultRoles: [] },
  { key: "quickbooks-products", path: "/quickbooks-products", label: "QuickBooks Products", section: "Orders", icon: FileText,
    hiddenInMenu: true, defaultRoles: [] },
  { key: "pricing", path: "/pricing", label: "Pricing", section: "Orders", icon: PoundSterling,
    defaultRoles: [...CUSTOMERS] },

  // Operations
  { key: "scheduling", path: "/scheduling", label: "Job Scheduling", section: "Operations", icon: Calendar,
    defaultRoles: ["route_planner"] },
  { key: "expiring-dates", path: "/expiring-dates", label: "Expiring Dates", section: "Operations", icon: CalendarClock,
    defaultRoles: ["route_planner"] },
  { key: "loading", path: "/loading", label: "Loading & Storage", section: "Operations", icon: Package,
    defaultRoles: ["loader"] },
  { key: "warehouse-stock", path: "/warehouse-stock", label: "Warehouse Stock", section: "Operations", icon: Warehouse,
    defaultRoles: [] },
  { key: "storage-bays", path: "/storage-bays", label: "Storage Bays", section: "Operations", icon: Warehouse,
    defaultRoles: [] },
  { key: "trunk-runs", path: "/trunk-runs", label: "Trunk Runs", section: "Operations", icon: Truck,
    defaultRoles: ["route_planner"] },
  { key: "clean-air-zones", path: "/clean-air-zones", label: "Clean Air Zones", section: "Operations", icon: Truck,
    defaultRoles: [] },
  { key: "ireland", path: "/ireland", label: "Ireland", section: "Operations", icon: Package2,
    defaultRoles: ["mechanic", "loader", ...CUSTOMERS] },
  { key: "drivers-rota", path: "/drivers-rota", label: "Drivers Rota", section: "Operations", icon: CalendarOff,
    defaultRoles: ["route_planner"] },
  { key: "demand-forecast", path: "/demand-forecast", label: "Demand Forecast", section: "Operations", icon: LineChart,
    defaultRoles: ["route_planner"] },
  { key: "bulk-availability", path: "/bulk-availability", label: "Bulk Availability", section: "Operations", icon: Clock,
    defaultRoles: [...CUSTOMERS] },
  { key: "my-stock", path: "/my-stock", label: "My Stock", section: "Operations", icon: Warehouse,
    defaultRoles: [...CUSTOMERS] },

  // Workshop
  { key: "bicycle-inspections", path: "/bicycle-inspections", label: "Bicycle Inspections", section: "Workshop", icon: Wrench,
    defaultRoles: ["mechanic", ...CUSTOMERS], prefixes: ["/bicycle-inspections/"] },
  { key: "labour-times", path: "/admin/labour-times", label: "Labour Times", section: "Workshop", icon: Wrench,
    defaultRoles: ["mechanic"] },
  { key: "parts-stock", path: "/parts-stock", label: "Bike Parts Stock", section: "Workshop", icon: Boxes,
    defaultRoles: ["mechanic", "project_manager", "cs_agent"] },
  { key: "parts-suppliers", path: "/parts-suppliers", label: "Supplier Price Lists", section: "Workshop", icon: Boxes,
    defaultRoles: ["mechanic", "project_manager", "cs_agent"] },
  { key: "mechanic-clock", path: "/mechanic-clock", label: "Mechanic Clock", section: "Workshop", icon: Clock,
    defaultRoles: ["mechanic"] },
  { key: "box-my-bike", path: "/box-my-bike", label: "Box My Bike", section: "Workshop", icon: Package2,
    defaultRoles: ["mechanic", "loader", ...CUSTOMERS] },
  { key: "build-my-bike", path: "/build-my-bike", label: "Build My Bike", section: "Workshop", icon: Wrench,
    defaultRoles: ["mechanic", "loader", "cs_agent", ...CUSTOMERS] },

  // Fleet
  { key: "equipment", path: "/equipment", label: "Equipment", section: "Fleet", icon: Boxes,
    defaultRoles: ["loader", "fleet_manager"] },
  { key: "fleet", path: "/fleet", label: "Fleet Dashboard", section: "Fleet", icon: Car,
    prefixes: ["/fleet/"], defaultRoles: ["fleet_manager"] },
  { key: "driver-timeslips", path: "/timeslips", label: "Timeslips", section: "Fleet", icon: Clock,
    defaultRoles: ["driver", "timeslip_admin"] },
  { key: "scan", path: "/scan", label: "Scan Label", section: "Fleet", icon: ScanLine,
    defaultRoles: ["loader", "driver", "mechanic", "route_planner", "cs_agent"] },
  { key: "driver-today", path: "/driver/today", label: "Today's Route", section: "Fleet", icon: MapPin,
    defaultRoles: ["driver"] },
  { key: "loader-van-check", path: "/loader/van-check", label: "Van Check", section: "Fleet", icon: ClipboardCheck,
    defaultRoles: ["loader"] },
  { key: "my-holidays", path: "/my-holidays", label: "My Availability", section: "Fleet", icon: CalendarOff,
    defaultRoles: ["driver"] },
  { key: "fuel-finder", path: "/fuel-finder", label: "Fuel Finder", section: "Fleet", icon: Fuel,
    defaultRoles: ["driver"] },
  { key: "claims", path: "/claims", label: "Damage Claims", section: "Fleet", icon: ShieldAlert,
    prefixes: ["/claims/"], defaultRoles: ["cs_agent"] },

  // Insight
  { key: "analytics", path: "/analytics", label: "Analytics", section: "Insight", icon: BarChart3,
    defaultRoles: [] },
  { key: "route-profitability", path: "/route-profitability", label: "Route Profitability", section: "Insight", icon: TrendingUp,
    defaultRoles: [] },
  { key: "mechanic-profitability", path: "/mechanic-profitability", label: "Mechanic Profitability", section: "Insight", icon: Wrench,
    defaultRoles: [] },
  { key: "customer-profitability", path: "/customer-profitability", label: "Customer Profitability", section: "Insight", icon: PoundSterling,
    defaultRoles: [] },
  { key: "delivery-ratings", path: "/delivery-ratings", label: "Delivery Ratings", section: "Insight", icon: Star,
    defaultRoles: [] },

  // Comms
  { key: "lost_found", path: "/lost-and-found", label: "Lost and Found", section: "Comms", icon: Package,
    defaultRoles: ["cs_agent", "loader"] },
  { key: "inbox", path: "/inbox", label: "Customer Service Inbox", section: "Comms", icon: Inbox,
    prefixes: ["/inbox/"], defaultRoles: ["cs_agent"] },
  { key: "tasks", path: "/tasks", label: "Tasks", section: "Comms", icon: CheckSquare,
    prefixes: ["/tasks/"],
    defaultRoles: ["route_planner", "sales", "loader", "mechanic", "driver", "timeslip_admin", "cs_agent", "fleet_manager", "tech"] },
  { key: "project-management", path: "/project-management", label: "Project Management", section: "Operations", icon: KanbanSquare,
    defaultRoles: ["project_manager"] },
  { key: "notices", path: "/notices", label: "Notice Bars", section: "Comms", icon: Megaphone,
    defaultRoles: ["sales"] },
  { key: "emails", path: "/emails", label: "Announcement Emails", section: "Comms", icon: Mail,
    defaultRoles: ["sales"] },
  { key: "knowledge", path: "/knowledge", label: "Knowledge Base", section: "Comms", icon: BookOpen,
    prefixes: ["/knowledge/"],
    defaultRoles: ["route_planner", "sales", "loader", "mechanic", "driver", "timeslip_admin", "cs_agent", "fleet_manager", "tech"] },

  // Admin
  { key: "profile", path: "/profile", label: "Your Profile", section: "Admin", icon: User,
    defaultRoles: ["route_planner", "sales", "loader", "mechanic", "driver", "timeslip_admin", "cs_agent", "fleet_manager", "tech", ...CUSTOMERS] },
  { key: "reviews", path: "/reviews", label: "Employee Reviews", section: "Admin", icon: ClipboardCheck,
    prefixes: ["/reviews/"], defaultRoles: [] },
  { key: "my-reviews", path: "/my-reviews", label: "My Reviews", section: "Admin", icon: ClipboardCheck,
    defaultRoles: ["route_planner", "sales", "loader", "mechanic", "driver", "timeslip_admin", "cs_agent", "fleet_manager", "tech"] },
  { key: "users", path: "/users", label: "User Management", section: "Admin", icon: Users,
    defaultRoles: [] },
  { key: "driver-app-rollout", path: "/driver-app-rollout", label: "Driver App Switch-over", section: "Admin", icon: Smartphone,
    defaultRoles: [] },
  { key: "account-approvals", path: "/account-approvals", label: "Account Approvals", section: "Admin", icon: Shield,
    defaultRoles: [] },
  { key: "holidays", path: "/holidays", label: "Holidays", section: "Admin", icon: CalendarOff,
    defaultRoles: [] },
  { key: "api-keys", path: "/api-keys", label: "API Keys", section: "Admin", icon: Key,
    defaultRoles: ["tech"] },
  { key: "webhooks", path: "/webhooks", label: "Webhooks", section: "Admin", icon: Webhook,
    defaultRoles: ["tech"] },
  { key: "shopify-integration", path: "/shopify-integration", label: "Shopify Integration", section: "Admin", icon: Store,
    defaultRoles: ["tech"] },
  { key: "email-centre", path: "/admin/email-centre", label: "Email Centre", section: "Comms", icon: Mail,
    defaultRoles: [] },
  { key: "whatsapp-centre", path: "/admin/whatsapp-centre", label: "WhatsApp Centre", section: "Comms", icon: MessageSquare,
    defaultRoles: [] },
  { key: "route-permissions", path: "/admin/route-permissions", label: "Route Permissions", section: "Admin", icon: Lock,
    defaultRoles: [] },
];

export const ROUTE_SECTIONS: AppRouteSection[] =
  ["Orders", "Operations", "Workshop", "Fleet", "Insight", "Comms", "Admin"];

/** Roles that can be granted page access (admin excluded — always full access) */
export const ASSIGNABLE_PERMISSION_ROLES: UserRole[] = [
  "route_planner", "sales", "loader", "mechanic", "driver",
  "timeslip_admin", "cs_agent", "fleet_manager", "tech", "project_manager", "b2b_customer",
];

/** Resolve a pathname to a route definition */
export const findRouteForPath = (pathname: string): AppRoute | undefined => {
  const exact = APP_ROUTES.find(r => r.path === pathname);
  if (exact) return exact;
  return APP_ROUTES.find(r => (r.prefixes ?? []).some(p => pathname.startsWith(p)));
};

export const DEFAULT_PERMISSION_MATRIX = (): Record<string, string[]> => {
  const matrix: Record<string, string[]> = {};
  for (const route of APP_ROUTES) matrix[route.key] = [...route.defaultRoles];
  return matrix;
};
