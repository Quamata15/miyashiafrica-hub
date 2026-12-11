import { lazy, Suspense } from "react";
import { MotionConfig } from "framer-motion";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RealtimeSync from "@/components/RealtimeSync";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { CartProvider } from "@/hooks/useCart";
import { FavoritesProvider } from "@/hooks/useFavorites";
import ErrorBoundary from "@/components/ErrorBoundary";
import { AppFrame, RouteFallback } from "@/components/layout/AppFrame";
import ProtectedRoute from "@/components/ProtectedRoute";
import { SpacesProvider } from "@/hooks/useSpaces";
import { RequireSpace } from "@/components/spaces/SpaceAccess";
import { PrefsProvider } from "@/lib/prefs";
import { I18nProvider } from "@/lib/i18n";
import CookieConsent from "@/components/layout/CookieConsent";
import RouteTracker from "@/components/layout/RouteTracker";
import RouteMeta from "@/components/RouteMeta";
import MobileBottomNav from "@/components/layout/MobileBottomNav";
import NetworkStatus from "@/components/layout/NetworkStatus";
import { MfaGate } from "@/components/security/Mfa";

// Lazy-loaded pages
// Pointer effects, scroll reveal and "back to top": not needed for the first paint.
const Interactions = lazy(() => import("@/components/Interactions"));
const AnnouncementBar = lazy(() => import("@/components/home/AnnouncementBar"));
const AccountPrompt = lazy(() => import("@/components/auth/AccountPrompt"));
const Index = lazy(() => import("./pages/Index"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Auth = lazy(() => import("./pages/Auth"));
const Marketplace = lazy(() => import("./pages/Marketplace"));
const Market = lazy(() => import("./pages/Market"));
const Landing = lazy(() => import("./pages/Landing"));
const Services = lazy(() => import("./pages/Services"));
const Freelance = lazy(() => import("./pages/Freelance"));
const InterviewRoom = lazy(() => import("./pages/InterviewRoom"));
const AiInterview = lazy(() => import("./pages/AiInterview"));
const ProviderInvoicePage = lazy(() => import("./pages/ProviderInvoicePage"));
const Profile = lazy(() => import("./pages/Profile"));
const Create = lazy(() => import("./pages/Create"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Messages = lazy(() => import("./pages/Messages"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const ServiceDetail = lazy(() => import("./pages/ServiceDetail"));
const Favorites = lazy(() => import("./pages/Favorites"));
const SearchAlerts = lazy(() => import("./pages/SearchAlerts"));
const DriverRegistration = lazy(() => import("./pages/DriverRegistration"));
const DriverDashboard = lazy(() => import("./pages/DriverDashboard"));
const DriverSelection = lazy(() => import("./pages/DriverSelection"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Support = lazy(() => import("./pages/Support"));
const FAQ = lazy(() => import("./pages/FAQ"));
const Contact = lazy(() => import("./pages/Contact"));
const Terms = lazy(() => import("./pages/Terms"));
const Newsletter = lazy(() => import("./pages/Newsletter"));
const Plans = lazy(() => import("./pages/Plans"));
const Till = lazy(() => import("./pages/Till"));
const Receipt = lazy(() => import("./pages/Receipt"));
const Tickets = lazy(() => import("./pages/Tickets"));
const TicketTrack = lazy(() => import("./pages/TicketTrack"));
const Parcel = lazy(() => import("./pages/Parcel"));
const Ship = lazy(() => import("./pages/Ship"));
const MyParcels = lazy(() => import("./pages/MyParcels"));
const TrackParcel = lazy(() => import("./pages/TrackParcel"));
const TrackTrip = lazy(() => import("./pages/TrackTrip"));
const Transport = lazy(() => import("./pages/Transport"));
const Company = lazy(() => import("./pages/Company"));
const GlobalSearch = lazy(() => import("./pages/GlobalSearch"));
const Statements = lazy(() => import("./pages/Statements"));
const Security = lazy(() => import("./pages/Security"));
const VulnReport = lazy(() => import("./pages/VulnReport"));
const ProcessingRegister = lazy(() => import("./pages/ProcessingRegister"));
const Returns = lazy(() => import("./pages/Returns"));
const Lives = lazy(() => import("./pages/Lives"));
const Academy = lazy(() => import("./pages/Academy"));
const ProductSubscriptions = lazy(() => import("./pages/ProductSubscriptions"));
const Trust = lazy(() => import("./pages/Trust"));
const PayMerchant = lazy(() => import("./pages/PayMerchant"));
const MyTrips = lazy(() => import("./pages/MyTrips"));
const Drive = lazy(() => import("./pages/Drive"));
const TransportDriver = lazy(() => import("./pages/TransportDriver"));
const TransportRider = lazy(() => import("./pages/TransportRider"));
const TransportAgency = lazy(() => import("./pages/TransportAgency"));
const TransportAgencyPublic = lazy(() => import("./pages/TransportAgencyPublic"));
const RealEstate = lazy(() => import("./pages/RealEstate"));
const RealEstateListing = lazy(() => import("./pages/RealEstateListing"));
const RealEstatePublish = lazy(() => import("./pages/RealEstatePublish"));
const RealEstateSeeker = lazy(() => import("./pages/RealEstateSeeker"));
const RealEstateManage = lazy(() => import("./pages/RealEstateManage"));
const RealEstateAgencyPublic = lazy(() => import("./pages/RealEstateAgencyPublic"));
const Restaurants = lazy(() => import("./pages/Restaurants"));
const RestaurantPage = lazy(() => import("./pages/RestaurantPage"));
const FoodOrders = lazy(() => import("./pages/FoodOrders"));
const FoodManage = lazy(() => import("./pages/FoodManage"));
const FoodKitchen = lazy(() => import("./pages/FoodKitchen"));
const CourierTeam = lazy(() => import("./pages/CourierTeam"));
const DriverCheck = lazy(() => import("./pages/DriverCheck"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Agent = lazy(() => import("./pages/Agent"));
const JoinInvite = lazy(() => import("./pages/JoinInvite"));
const Bills = lazy(() => import("./pages/Bills"));
const Groceries = lazy(() => import("./pages/Groceries"));
const MyBrand = lazy(() => import("./pages/MyBrand"));
const QuotePrint = lazy(() => import("./pages/QuotePrint"));
const HelpCenter = lazy(() => import("./pages/HelpCenter"));
const ProviderSpace = lazy(() => import("./pages/ProviderSpace"));
const Boost = lazy(() => import("./pages/Boost"));
const Wallet = lazy(() => import("./pages/Wallet"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const Disputes = lazy(() => import("./pages/Disputes"));
const Install = lazy(() => import("./pages/Install"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const VerifyPhone = lazy(() => import("./pages/VerifyPhone"));
const PublicProfile = lazy(() => import("./pages/PublicProfile"));
const UserFollows = lazy(() => import("./pages/UserFollows"));
const Feed = lazy(() => import("./pages/Feed"));
const HelpGuide = lazy(() => import("./pages/HelpGuide"));
const Campaigns = lazy(() => import("./pages/Campaigns"));
const OrderSuccess = lazy(() => import("./pages/OrderSuccess"));
const OAuthConsent = lazy(() => import("./pages/OAuthConsent"));
const CheckoutReturn = lazy(() => import("./pages/CheckoutReturn"));
const Invoice = lazy(() => import("./pages/Invoice"));
const Savings = lazy(() => import("./pages/Savings"));
const Offers = lazy(() => import("./pages/Offers"));
const Addresses = lazy(() => import("./pages/Addresses"));
const Compare = lazy(() => import("./pages/Compare"));
const Shop = lazy(() => import("./pages/Shop"));
const ShopManage = lazy(() => import("./pages/ShopManage"));
const Assistants = lazy(() => import("./pages/Assistants"));
const AssistantLauncher = lazy(() => import("./components/assistant/AssistantLauncher"));
const Bookings = lazy(() => import("./pages/Bookings"));
const Quotes = lazy(() => import("./pages/Quotes"));
const Status = lazy(() => import("./pages/Status"));
const PickupPartner = lazy(() => import("./pages/PickupPartner"));
const Settings = lazy(() => import("./pages/Settings"));
const BecomePickupPoint = lazy(() => import("./pages/BecomePickupPoint"));

// Retries with backoff and offline-first behaviour for slow mobile networks (#13).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 2, retryDelay: (n) => Math.min(1000 * 2 ** n, 8000), staleTime: 30_000, refetchOnWindowFocus: false, networkMode: "offlineFirst" },
    mutations: { networkMode: "offlineFirst" },
  },
});

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SpacesProvider>
        <PrefsProvider>
        <I18nProvider>
        <CartProvider>
          <FavoritesProvider>
            <TooltipProvider>
              <Toaster />
              <RealtimeSync />
              <Sonner />
              <MotionConfig reducedMotion="user"><BrowserRouter>
                <Suspense fallback={null}><AnnouncementBar /></Suspense>
                <CookieConsent />
                <RouteTracker />
                <Suspense fallback={null}><Interactions /></Suspense>
                <Suspense fallback={null}><AccountPrompt /></Suspense>
                <RouteMeta />
                <MobileBottomNav />
                <NetworkStatus />
                <MfaGate />
                <AppFrame>
                <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    {/* Public routes */}
                    <Route path="/" element={<Index />} />
                    <Route path="/auth" element={<Auth />} />
                    <Route path="/oauth/consent" element={<OAuthConsent />} />
                    <Route path="/marketplace" element={<Marketplace />} />
                    <Route path="/marche" element={<Market />} />
                    <Route path="/marche/:place" element={<Landing />} />
                    <Route path="/marche/:place/:cat" element={<Landing />} />
                    <Route path="/product/:id" element={<ProductDetail />} />
                    <Route path="/services" element={<Services />} />
                    <Route path="/service/:id" element={<ServiceDetail />} />
                    <Route path="/freelance" element={<Freelance />} />
                    <Route path="/faq" element={<FAQ />} />
                    <Route path="/contact" element={<Contact />} />
                    <Route path="/terms" element={<Terms />} />
                    <Route path="/newsletter" element={<Newsletter />} />
                    <Route path="/b/:slug" element={<Shop />} />
                    <Route path="/formules" element={<Plans />} />
                    <Route path="/assistants" element={<Assistants />} />
                    <Route path="/caisse" element={<ProtectedRoute><Till /></ProtectedRoute>} />
                    <Route path="/recu/:code" element={<Receipt />} />
                    <Route path="/tickets" element={<ProtectedRoute><Tickets /></ProtectedRoute>} />
                    <Route path="/ticket/:code" element={<TicketTrack />} />
                    <Route path="/colis/:token" element={<Parcel />} />
                    <Route path="/suivi/:token" element={<TrackParcel />} />
                    <Route path="/suivi-trajet/:token" element={<TrackTrip />} />
                    <Route path="/livreur/:code" element={<DriverCheck />} />
                    <Route path="/expedier" element={<Ship />} />
                    <Route path="/transport" element={<Transport />} />
                    <Route path="/transport/mes-trajets" element={<ProtectedRoute><MyTrips /></ProtectedRoute>} />
                    <Route path="/transport/conduire" element={<Drive />} />
                    <Route path="/transport/chauffeur" element={<ProtectedRoute><RequireSpace feature="drive"><TransportDriver /></RequireSpace></ProtectedRoute>} />
                    <Route path="/transport/particulier" element={<ProtectedRoute><TransportRider /></ProtectedRoute>} />
                    <Route path="/transport/entreprise" element={<ProtectedRoute><TransportAgency /></ProtectedRoute>} />
                    <Route path="/transport/agence/:slug" element={<TransportAgencyPublic />} />
                    <Route path="/immobilier" element={<RealEstate />} />
                    <Route path="/immobilier/annonce/:ref" element={<RealEstateListing />} />
                    <Route path="/immobilier/publier" element={<ProtectedRoute><RequireSpace feature="realestate"><RealEstatePublish /></RequireSpace></ProtectedRoute>} />
                    <Route path="/immobilier/mon-espace" element={<ProtectedRoute><RealEstateSeeker /></ProtectedRoute>} />
                    <Route path="/immobilier/gestion" element={<ProtectedRoute><RealEstateManage /></ProtectedRoute>} />
                    <Route path="/immobilier/agence/:slug" element={<RealEstateAgencyPublic />} />
                    <Route path="/real-estate" element={<Navigate to="/immobilier" replace />} />
                    <Route path="/restaurants" element={<Restaurants />} />
                    <Route path="/restaurant/:slug" element={<RestaurantPage />} />
                    <Route path="/restaurants/commandes" element={<ProtectedRoute><FoodOrders /></ProtectedRoute>} />
                    <Route path="/restaurants/gestion" element={<ProtectedRoute><FoodManage /></ProtectedRoute>} />
                    <Route path="/restaurants/cuisine" element={<ProtectedRoute><FoodKitchen /></ProtectedRoute>} />
                    <Route path="/mes-livreurs" element={<ProtectedRoute><CourierTeam /></ProtectedRoute>} />
                    <Route path="/restauration" element={<Navigate to="/restaurants" replace />} />
                    <Route path="/entreprise" element={<Company />} />
                    <Route path="/entreprise/rejoindre" element={<Company />} />
                    <Route path="/recherche" element={<GlobalSearch />} />
                    <Route path="/releves" element={<ProtectedRoute><Statements /></ProtectedRoute>} />
                    <Route path="/securite" element={<ProtectedRoute><Security /></ProtectedRoute>} />
                    <Route path="/securite/signaler" element={<VulnReport />} />
                    <Route path="/donnees/registre" element={<ProcessingRegister />} />
                    <Route path="/confiance" element={<Trust />} />
                    <Route path="/payer" element={<PayMerchant />} />
                    <Route path="/expeditions" element={<ProtectedRoute><MyParcels /></ProtectedRoute>} />
                    <Route path="/confidentialite" element={<Privacy />} />
                    <Route path="/privacy" element={<Privacy />} />
                    <Route path="/agent" element={<ProtectedRoute><Agent /></ProtectedRoute>} />
                    <Route path="/rejoindre/:code" element={<JoinInvite />} />
                    <Route path="/paiements" element={<ProtectedRoute><Bills /></ProtectedRoute>} />
                    <Route path="/courses" element={<Groceries />} />
                    <Route path="/ma-marque" element={<ProtectedRoute><MyBrand /></ProtectedRoute>} />
                    <Route path="/devis/:id" element={<ProtectedRoute><QuotePrint /></ProtectedRoute>} />
                    <Route path="/help" element={<HelpCenter />} />
                    <Route path="/help/:slug" element={<HelpGuide />} />
                    <Route path="/support" element={<Support />} />
                    <Route path="/install" element={<Install />} />
                    <Route path="/reset-password" element={<ResetPassword />} />
                    <Route path="/verifier" element={<VerifyPhone />} />
                    <Route path="/user/:userId" element={<PublicProfile />} />
                    <Route path="/user/:userId/follows" element={<UserFollows />} />
                    <Route path="/driver-registration" element={<DriverRegistration />} />
                    <Route path="/boutique/:slug" element={<Shop />} />
                    <Route path="/compare" element={<Compare />} />
                    <Route path="/status" element={<Status />} />
                    <Route path="/devenir-point-relais" element={<BecomePickupPoint />} />

                    {/* Protected routes */}
                    <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                    <Route path="/create" element={<ProtectedRoute><Create /></ProtectedRoute>} />
                    <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                    <Route path="/messages" element={<ProtectedRoute><Messages /></ProtectedRoute>} />
                    <Route path="/favorites" element={<ProtectedRoute><Favorites /></ProtectedRoute>} />
                    <Route path="/alerts" element={<ProtectedRoute><SearchAlerts /></ProtectedRoute>} />
                    <Route path="/driver-dashboard" element={<ProtectedRoute><DriverDashboard /></ProtectedRoute>} />
                    <Route path="/select-driver" element={<ProtectedRoute><DriverSelection /></ProtectedRoute>} />
                    <Route path="/checkout" element={<Checkout />} />
                    <Route path="/provider-space" element={<ProtectedRoute><ProviderSpace /></ProtectedRoute>} />
                    <Route path="/boost" element={<ProtectedRoute><RequireSpace feature="boost"><Boost /></RequireSpace></ProtectedRoute>} />
                    <Route path="/campaigns" element={<ProtectedRoute><RequireSpace feature="boost"><Campaigns /></RequireSpace></ProtectedRoute>} />
                    <Route path="/wallet" element={<ProtectedRoute><Wallet /></ProtectedRoute>} />
                    <Route path="/order-success" element={<ProtectedRoute><OrderSuccess /></ProtectedRoute>} />
                    <Route path="/admin" element={<AdminDashboard />} />
                    <Route path="/disputes" element={<ProtectedRoute><Disputes /></ProtectedRoute>} />
                    <Route path="/feed" element={<Feed />} />
                    <Route path="/checkout/return" element={<ProtectedRoute><CheckoutReturn /></ProtectedRoute>} />
                    <Route path="/invoice/:orderId" element={<ProtectedRoute><Invoice /></ProtectedRoute>} />
                    <Route path="/savings" element={<ProtectedRoute><Savings /></ProtectedRoute>} />
                    <Route path="/retours" element={<ProtectedRoute><Returns /></ProtectedRoute>} />
                    <Route path="/abonnements" element={<ProtectedRoute><ProductSubscriptions /></ProtectedRoute>} />
                    <Route path="/direct" element={<Lives />} />
                    <Route path="/academie" element={<Academy />} />
                    <Route path="/offers" element={<ProtectedRoute><Offers /></ProtectedRoute>} />
                    <Route path="/addresses" element={<ProtectedRoute><Addresses /></ProtectedRoute>} />
                    <Route path="/shop/manage" element={<ProtectedRoute><ShopManage /></ProtectedRoute>} />
                    <Route path="/bookings" element={<ProtectedRoute><Bookings /></ProtectedRoute>} />
                    <Route path="/quotes" element={<ProtectedRoute><Quotes /></ProtectedRoute>} />
                    <Route path="/entretien/:id" element={<ProtectedRoute><InterviewRoom /></ProtectedRoute>} />
                    <Route path="/entretien-ia/:id" element={<ProtectedRoute><AiInterview /></ProtectedRoute>} />
                    <Route path="/facture/:id" element={<ProtectedRoute><ProviderInvoicePage /></ProtectedRoute>} />
                    <Route path="/pickup-partner" element={<ProtectedRoute><PickupPartner /></ProtectedRoute>} />
                    <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />

                    {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
                </AppFrame>
                <Suspense fallback={null}><AssistantLauncher /></Suspense>
              </BrowserRouter></MotionConfig>
            </TooltipProvider>
          </FavoritesProvider>
        </CartProvider>
        </I18nProvider>
        </PrefsProvider>
        </SpacesProvider>
      </AuthProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
