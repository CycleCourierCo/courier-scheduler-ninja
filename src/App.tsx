import * as Sentry from "@sentry/react";
import { Suspense, lazy, useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AuthProvider } from "./contexts/AuthContext";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ErrorFallback from "./components/ErrorFallback";

import ProtectedRoute from "./components/ProtectedRoute";

// Eager: everything a customer or a public link can reach. Keeps the first
// download small so slow connections and older Safari don't stall on it.
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import SenderAvailability from "./pages/SenderAvailability";
import ReceiverAvailability from "./pages/ReceiverAvailability";
import RepairOffer from "./pages/RepairOffer";
import InspectionApproval from "./pages/InspectionApproval";
import InspectionOffer from "./pages/InspectionOffer";
import DeliveryRating from "./pages/DeliveryRating";
import DriverPhotos from "./pages/DriverPhotos";
import NiPartnerUpload from "./pages/NiPartnerUpload";
import TrackingPage from "./pages/TrackingPage";
import ScanPage from "./pages/ScanPage";
import ReportLostItem from "./pages/ReportLostItem";
const EtaPage = lazy(() => import("./pages/EtaPage"));
const DriverAppRollout = lazy(() => import("./pages/DriverAppRollout"));
import NotFound from "./pages/NotFound";
import TmpFailCheck from "./pages/TmpFailCheck";

// Lazy: staff/admin pages, loaded only when someone opens them.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const CreateOrder = lazy(() => import("./pages/CreateOrder"));
const CustomerOrderDetail = lazy(() => import("./pages/CustomerOrderDetail"));
const UserProfile = lazy(() => import("./pages/UserProfile"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));
const JobScheduling = lazy(() => import("./pages/JobScheduling"));
const ExpiringDatesPage = lazy(() => import("./pages/ExpiringDatesPage"));
const AccountApprovals = lazy(() => import("./pages/AccountApprovals"));
const ApiKeysPage = lazy(() => import("./pages/ApiKeysPage"));
const PartnerAppsPage = lazy(() => import("./pages/PartnerAppsPage"));
const OAuthAuthorizePage = lazy(() => import("./pages/OAuthAuthorizePage"));
const WebhookConfigPage = lazy(() => import("./pages/WebhookConfigPage"));
const InvoicesPage = lazy(() => import("./pages/InvoicesPage"));
const QuickBooksProducts = lazy(() => import("./pages/QuickBooksProducts"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const PrivacyPolicyPage = lazy(() => import("./pages/PrivacyPolicyPage"));
const TermsPage = lazy(() => import("./pages/TermsPage"));
const ApiDocumentationPage = lazy(() => import("./pages/ApiDocumentationPage"));
const LoadingUnloadingPage = lazy(() => import("./pages/LoadingUnloadingPage"));
const UserManagement = lazy(() => import("./pages/UserManagement"));
const BulkAvailabilityPage = lazy(() => import("./pages/BulkAvailabilityPage"));
const DriverTimeslips = lazy(() => import("./pages/DriverTimeslips"));
const MechanicClock = lazy(() => import("./pages/MechanicClock"));
const RouteProfitabilityPage = lazy(() => import("./pages/RouteProfitabilityPage"));
const MechanicProfitabilityPage = lazy(() => import("./pages/MechanicProfitabilityPage"));
const CustomerProfitabilityPage = lazy(() => import("./pages/CustomerProfitabilityPage"));
const DeliveryRatingsPage = lazy(() => import("./pages/DeliveryRatingsPage"));
const DemandForecastPage = lazy(() => import("./pages/DemandForecastPage"));
const BicycleInspections = lazy(() => import("./pages/BicycleInspections"));
const HolidaysPage = lazy(() => import("./pages/HolidaysPage"));
const PricingPage = lazy(() => import("./pages/PricingPage"));
const NoticeBarManagement = lazy(() => import("./pages/NoticeBarManagement"));
const AnnouncementEmailsPage = lazy(() => import("./pages/AnnouncementEmailsPage"));
const BulkOrderUpload = lazy(() => import("./pages/BulkOrderUpload"));
const WarehouseStockPage = lazy(() => import("./pages/WarehouseStockPage"));
const StorageBaysPage = lazy(() => import("./pages/StorageBaysPage"));
const TrunkRunsPage = lazy(() => import("./pages/TrunkRunsPage"));
const MyStockPage = lazy(() => import("./pages/MyStockPage"));
const ShopifyIntegrationPage = lazy(() => import("./pages/ShopifyIntegrationPage"));
const FuelFinderPage = lazy(() => import("./pages/FuelFinderPage"));
const FleetDashboard = lazy(() => import("./pages/fleet/FleetDashboard"));
const VehicleProfile = lazy(() => import("./pages/fleet/VehicleProfile"));
const InspectionForm = lazy(() => import("./pages/fleet/InspectionForm"));
const InspectionChecklists = lazy(() => import("./pages/fleet/InspectionChecklists"));
const FleetGarages = lazy(() => import("./pages/fleet/FleetGarages"));
const FleetRepairs = lazy(() => import("./pages/fleet/FleetRepairs"));
const VanPartsStock = lazy(() => import("./pages/fleet/VanPartsStock"));
const BikePartsStock = lazy(() => import("./pages/BikePartsStock"));
const SupplierPriceLists = lazy(() => import("./pages/SupplierPriceLists"));
const FleetCompliance = lazy(() => import("./pages/fleet/FleetCompliance"));
const FleetLiveMap = lazy(() => import("./pages/fleet/LiveMap"));
const FleetRouteReport = lazy(() => import("./pages/fleet/RouteReport"));
const EquipmentPage = lazy(() => import("./pages/EquipmentPage"));
const ClaimsList = lazy(() => import("./pages/ClaimsList"));
const LostAndFound = lazy(() => import("./pages/LostAndFound"));
const NewClaim = lazy(() => import("./pages/NewClaim"));
const ClaimDetail = lazy(() => import("./pages/ClaimDetail"));
const IrelandPage = lazy(() => import("./pages/IrelandPage"));
const CleanAirZonesPage = lazy(() => import("./pages/CleanAirZonesPage"));
const BoxMyBikePage = lazy(() => import("./pages/BoxMyBikePage"));
const BuildMyBikePage = lazy(() => import("./pages/BuildMyBikePage"));
const CustomerServiceInbox = lazy(() => import("./pages/CustomerServiceInbox"));
const CustomerServiceQueues = lazy(() => import("./pages/CustomerServiceQueues"));
const Tasks = lazy(() => import("./pages/Tasks"));
const ProjectManagement = lazy(() => import("./pages/ProjectManagement"));
const RoutePermissionsPage = lazy(() => import("./pages/RoutePermissionsPage"));
const LabourTimesAdmin = lazy(() => import("./pages/LabourTimesAdmin"));
const KnowledgeBase = lazy(() => import("./pages/KnowledgeBase"));
const ReviewsPage = lazy(() => import("./pages/ReviewsPage"));
const ReviewDetailPage = lazy(() => import("./pages/ReviewDetailPage"));
const MyReviewsPage = lazy(() => import("./pages/MyReviewsPage"));
const DriversRota = lazy(() => import("./pages/DriversRota"));
const EmailCentre = lazy(() => import("./pages/EmailCentre"));
const WhatsAppCentre = lazy(() => import("./pages/WhatsAppCentre"));
const DriverToday = lazy(() => import("./pages/DriverToday"));
const LoaderVanCheck = lazy(() => import("./pages/LoaderVanCheck"));
const DriverHolidayRequests = lazy(() => import("./pages/DriverHolidayRequests"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Heavy operational lists shouldn't re-download every time the window
      // regains focus; a short freshness window keeps pages snappy.
      staleTime: 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const PageLoader = () => (
  <div className="flex min-h-[60vh] items-center justify-center">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
    <span className="sr-only">Loading</span>
  </div>
);

function App() {
  useEffect(() => {
    // The app mounted, so the shell fallback did its job — allow future
    // stale-release retries again.
    (window as unknown as { __cccClearChunkRetry?: () => void }).__cccClearChunkRetry?.();
  }, []);

  return (
    <Sentry.ErrorBoundary
      fallback={({ error, resetError }) => (
        <ErrorFallback error={error as Error} resetError={resetError} />
      )}
      showDialog={false}
    >
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/auth/:mode" element={<Auth />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/oauth/authorize" element={<OAuthAuthorizePage />} />
              <Route path="/dashboard" element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              } />
              <Route path="/orders/:id" element={
                <ProtectedRoute>
                  <OrderDetail />
                </ProtectedRoute>
              } />
              <Route path="/customer-orders/:id" element={
                <ProtectedRoute>
                  <CustomerOrderDetail />
                </ProtectedRoute>
              } />
              <Route path="/create-order" element={
                <ProtectedRoute>
                  <CreateOrder />
                </ProtectedRoute>
              } />
              <Route path="/profile" element={
                <ProtectedRoute>
                  <UserProfile />
                </ProtectedRoute>
              } />
              <Route path="/analytics" element={
                <ProtectedRoute adminOnly={true}>
                  <AnalyticsPage />
                </ProtectedRoute>
              } />
              <Route path="/scheduling" element={
                <ProtectedRoute>
                  <JobScheduling />
                </ProtectedRoute>
              } />
              <Route path="/expiring-dates" element={
                <ProtectedRoute>
                  <ExpiringDatesPage />
                </ProtectedRoute>
              } />
              <Route path="/account-approvals" element={
                <ProtectedRoute>
                  <AccountApprovals />
                </ProtectedRoute>
              } />
              <Route path="/api-keys" element={
                <ProtectedRoute adminOnly={true}>
                  <ApiKeysPage />
                </ProtectedRoute>
              } />
              <Route path="/admin/partner-apps" element={
                <ProtectedRoute adminOnly={true}>
                  <PartnerAppsPage />
                </ProtectedRoute>
              } />
              <Route path="/webhooks" element={
                <ProtectedRoute adminOnly={true}>
                  <WebhookConfigPage />
                </ProtectedRoute>
              } />
              <Route path="/driver-app-rollout" element={
                <ProtectedRoute adminOnly={true}>
                  <DriverAppRollout />
                </ProtectedRoute>
              } />
              <Route path="/users" element={
                <ProtectedRoute>
                  <UserManagement />
                </ProtectedRoute>
              } />
              <Route path="/quickbooks-products" element={
                <ProtectedRoute>
                  <QuickBooksProducts />
                </ProtectedRoute>
              } />
              <Route path="/invoices" element={
                <ProtectedRoute>
                  <InvoicesPage />
                </ProtectedRoute>
              } />
              <Route path="/scan" element={<ProtectedRoute><ScanPage /></ProtectedRoute>} />
              <Route path="/loading" element={
                <ProtectedRoute>
                  <LoadingUnloadingPage />
                </ProtectedRoute>
              } />
              <Route path="/sender-availability/:id" element={<SenderAvailability />} />
              <Route path="/receiver-availability/:id" element={<ReceiverAvailability />} />
              <Route path="/repair-offer/:id" element={<RepairOffer />} />
              <Route path="/inspection-approval/:id" element={<InspectionApproval />} />
              <Route path="/inspection-offer/:token" element={<InspectionOffer />} />
              <Route path="/rate/:token" element={<DeliveryRating />} />
              <Route path="/driver-photos" element={<DriverPhotos />} />
              <Route path="/ni-partner/:orderId" element={<NiPartnerUpload />} />

              <Route path="/bulk-availability" element={
                <ProtectedRoute>
                  <BulkAvailabilityPage />
                </ProtectedRoute>
              } />
              <Route path="/driver-timeslips" element={<Navigate to="/timeslips" replace />} />
              <Route path="/timeslips" element={
                <ProtectedRoute>
                  <DriverTimeslips />
                </ProtectedRoute>
              } />
              <Route path="/demand-forecast" element={
                <ProtectedRoute>
                  <DemandForecastPage />
                </ProtectedRoute>
              } />
              <Route path="/drivers-rota" element={
                <ProtectedRoute>
                  <DriversRota />
                </ProtectedRoute>
              } />
              <Route path="/driver/today" element={
                <ProtectedRoute>
                  <DriverToday />
                </ProtectedRoute>
              } />
              <Route path="/loader/van-check" element={
                <ProtectedRoute>
                  <LoaderVanCheck />
                </ProtectedRoute>
              } />
              <Route path="/my-holidays" element={
                <ProtectedRoute>
                  <DriverHolidayRequests />
                </ProtectedRoute>
              } />
              <Route path="/mechanic-clock" element={
                <ProtectedRoute>
                  <MechanicClock />
                </ProtectedRoute>
              } />
              <Route path="/route-profitability" element={
                <ProtectedRoute adminOnly={true}>
                  <RouteProfitabilityPage />
                </ProtectedRoute>
              } />
              <Route path="/mechanic-profitability" element={
                <ProtectedRoute adminOnly={true}>
                  <MechanicProfitabilityPage />
                </ProtectedRoute>
              } />
              <Route path="/customer-profitability" element={
                <ProtectedRoute adminOnly={true}>
                  <CustomerProfitabilityPage />
                </ProtectedRoute>
              } />
              <Route path="/delivery-ratings" element={
                <ProtectedRoute adminOnly={true}>
                  <DeliveryRatingsPage />
                </ProtectedRoute>
              } />

              <Route path="/bicycle-inspections" element={
                <ProtectedRoute>
                  <BicycleInspections />
                </ProtectedRoute>
              } />
              <Route path="/bicycle-inspections/:id" element={
                <ProtectedRoute>
                  <BicycleInspections />
                </ProtectedRoute>
              } />
              <Route path="/bicycle-inspections/:id/invoice" element={
                <ProtectedRoute>
                  <BicycleInspections />
                </ProtectedRoute>
              } />
              <Route path="/clean-air-zones" element={
                <ProtectedRoute>
                  <CleanAirZonesPage />
                </ProtectedRoute>
              } />
              <Route path="/ireland" element={
                <ProtectedRoute>
                  <IrelandPage />
                </ProtectedRoute>
              } />
              <Route path="/box-my-bike" element={
                <ProtectedRoute>
                  <BoxMyBikePage />
                </ProtectedRoute>
              } />
              <Route path="/build-my-bike" element={
                <ProtectedRoute>
                  <BuildMyBikePage />
                </ProtectedRoute>
              } />
              <Route path="/inbox" element={
                <ProtectedRoute>
                  <CustomerServiceInbox />
                </ProtectedRoute>
              } />
              <Route path="/inbox/queues" element={
                <ProtectedRoute>
                  <CustomerServiceQueues />
                </ProtectedRoute>
              } />
              <Route path="/inbox/:conversationId" element={
                <ProtectedRoute>
                  <CustomerServiceInbox />
                </ProtectedRoute>
              } />
              <Route path="/project-management" element={
                <ProtectedRoute>
                  <ProjectManagement />
                </ProtectedRoute>
              } />
              <Route path="/tasks" element={
                <ProtectedRoute>
                  <Tasks />
                </ProtectedRoute>
              } />
              <Route path="/knowledge" element={
                <ProtectedRoute noB2CAccess={true}>
                  <KnowledgeBase />
                </ProtectedRoute>
              } />
              <Route path="/reviews" element={
                <ProtectedRoute noB2CAccess={true}>
                  <ReviewsPage />
                </ProtectedRoute>
              } />
              <Route path="/reviews/:id" element={
                <ProtectedRoute noB2CAccess={true}>
                  <ReviewDetailPage />
                </ProtectedRoute>
              } />
              <Route path="/my-reviews" element={
                <ProtectedRoute noB2CAccess={true}>
                  <MyReviewsPage />
                </ProtectedRoute>
              } />
              <Route path="/knowledge/:slug" element={
                <ProtectedRoute noB2CAccess={true}>
                  <KnowledgeBase />
                </ProtectedRoute>
              } />

              <Route path="/holidays" element={
                <ProtectedRoute adminOnly={true}>
                  <HolidaysPage />
                </ProtectedRoute>
              } />
              <Route path="/pricing" element={
                <ProtectedRoute>
                  <PricingPage />
                </ProtectedRoute>
              } />
              <Route path="/notices" element={
                <ProtectedRoute adminOnly={true}>
                  <NoticeBarManagement />
                </ProtectedRoute>
              } />
              <Route path="/emails" element={
                <ProtectedRoute noB2CAccess={true}>
                  <AnnouncementEmailsPage />
                </ProtectedRoute>
              } />
              <Route path="/bulk-upload" element={
                <ProtectedRoute>
                  <BulkOrderUpload />
                </ProtectedRoute>
              } />
              <Route path="/warehouse-stock" element={
                <ProtectedRoute adminOnly={true}>
                  <WarehouseStockPage />
                </ProtectedRoute>
              } />
              <Route path="/storage-bays" element={
                <ProtectedRoute adminOnly={true}>
                  <StorageBaysPage />
                </ProtectedRoute>
              } />
              <Route path="/trunk-runs" element={
                <ProtectedRoute adminOnly={true}>
                  <TrunkRunsPage />
                </ProtectedRoute>
              } />
              <Route path="/my-stock" element={
                <ProtectedRoute>
                  <MyStockPage />
                </ProtectedRoute>
              } />
              <Route path="/shopify-integration" element={
                <ProtectedRoute>
                  <ShopifyIntegrationPage />
                </ProtectedRoute>
              } />
              <Route path="/fuel-finder" element={
                <ProtectedRoute>
                  <FuelFinderPage />
                </ProtectedRoute>
              } />
              <Route path="/equipment" element={
                <ProtectedRoute>
                  <EquipmentPage />
                </ProtectedRoute>
              } />
              <Route path="/fleet" element={<ProtectedRoute><FleetDashboard /></ProtectedRoute>} />
              <Route path="/fleet/vehicles/:id" element={<ProtectedRoute><VehicleProfile /></ProtectedRoute>} />
              <Route path="/fleet/inspections/:id" element={<ProtectedRoute><InspectionForm /></ProtectedRoute>} />
              <Route path="/fleet/checklists" element={<ProtectedRoute><InspectionChecklists /></ProtectedRoute>} />
              <Route path="/fleet/garages" element={<ProtectedRoute><FleetGarages /></ProtectedRoute>} />
              <Route path="/fleet/repairs" element={<ProtectedRoute><FleetRepairs /></ProtectedRoute>} />
              <Route path="/fleet/parts" element={<ProtectedRoute><VanPartsStock /></ProtectedRoute>} />
              <Route path="/parts-stock" element={<ProtectedRoute><BikePartsStock /></ProtectedRoute>} />
              <Route path="/parts-suppliers" element={<ProtectedRoute><SupplierPriceLists /></ProtectedRoute>} />
              <Route path="/fleet/compliance" element={<ProtectedRoute><FleetCompliance /></ProtectedRoute>} />
              <Route path="/fleet/live" element={<ProtectedRoute><FleetLiveMap /></ProtectedRoute>} />
              <Route path="/fleet/route-report" element={<ProtectedRoute><FleetRouteReport /></ProtectedRoute>} />
              <Route path="/vehicles" element={<Navigate to="/fleet" replace />} />
              <Route path="/claims" element={
                <ProtectedRoute adminOnly={true}>
                  <ClaimsList />
                </ProtectedRoute>
              } />
              <Route path="/lost-and-found" element={<ProtectedRoute><LostAndFound /></ProtectedRoute>} />
              <Route path="/claims/new" element={
                <ProtectedRoute adminOnly={true}>
                  <NewClaim />
                </ProtectedRoute>
              } />
              <Route path="/claims/:id" element={
                <ProtectedRoute adminOnly={true}>
                  <ClaimDetail />
                </ProtectedRoute>
              } />
              <Route path="/admin/labour-times" element={
                <ProtectedRoute>
                  <LabourTimesAdmin />
                </ProtectedRoute>
              } />
              <Route path="/admin/email-centre" element={
                <ProtectedRoute adminOnly>
                  <EmailCentre />
                </ProtectedRoute>
              } />
              <Route path="/admin/whatsapp-centre" element={
                <ProtectedRoute adminOnly>
                  <WhatsAppCentre />
                </ProtectedRoute>
              } />
              <Route path="/admin/route-permissions" element={
                <ProtectedRoute adminOnly>
                  <RoutePermissionsPage />
                </ProtectedRoute>
              } />
              <Route path="/eta/:token" element={<EtaPage />} />
              <Route path="/report-lost-item" element={<ReportLostItem />} />
              <Route path="/tracking" element={<TrackingPage />} />
              <Route path="/tracking/:id" element={<TrackingPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/api-docs" element={<ApiDocumentationPage />} />
              <Route path="/tmp-fail-check" element={<TmpFailCheck />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
            <Toaster
              position="top-right"
              closeButton
              richColors
              expand={false}
              visibleToasts={5}
              pauseWhenPageIsHidden
              toastOptions={{ duration: 4000 }}
            />
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </Sentry.ErrorBoundary>
  );
}

export default App;
