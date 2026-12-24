import { lazy, Suspense, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { normalizeLatinDigits } from "@/lib/digits";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { AuthProvider } from "@/auth/AuthProvider";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { CartProvider } from "@/cart/CartContext";
import { CartDrawer } from "@/components/site/CartDrawer";
import { AppShell } from "@/components/site/AppShell";
import { ChunkErrorBoundary } from "@/components/ChunkErrorBoundary";

import SiteLayout from "@/components/site/SiteLayout";
import { SelectionProvider } from "@/catalog/SelectionContext";
import Home from "./pages/site/Home";

// Lazy-load non-critical routes to shrink initial JS bundle and reduce main-thread work (improves FID/TBT)
const ProductsPage = lazy(() => import("./pages/site/ProductsPage"));
const ProductDetail = lazy(() => import("./pages/site/ProductDetail"));
const Energy = lazy(() => import("./pages/site/Energy"));
const Hikvision = lazy(() => import("./pages/site/Hikvision"));
const Ruijie = lazy(() => import("./pages/site/Ruijie"));
const Onv = lazy(() => import("./pages/site/Onv"));
const FiberOptic = lazy(() => import("./pages/site/FiberOptic"));
const MikroTik = lazy(() => import("./pages/site/MikroTik"));
const Huawei = lazy(() => import("./pages/site/Huawei"));
const BlueStormCable = lazy(() => import("./pages/site/BlueStormCable"));
const BlueStormCrimper = lazy(() => import("./pages/site/BlueStormCrimper"));
const QuotePage = lazy(() => import("./pages/site/QuotePage"));
const BlogList = lazy(() => import("./pages/site/BlogList"));
const BlogPost = lazy(() => import("./pages/site/BlogPost"));
const AuthPage = lazy(() => import("./pages/Auth"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPassword"));
const OAuthConsentPage = lazy(() => import("./pages/OAuthConsent"));

const AccountPage = lazy(() => import("./pages/site/Account"));
const BrandsPage = lazy(() => import("@/pages/site/BrandsPage"));
const AboutPage = lazy(() => import("@/pages/site/About"));
const ProjectsPage = lazy(() => import("@/pages/site/ProjectsPage"));
const ProjectDetail = lazy(() => import("@/pages/site/ProjectDetail"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ComparePage = lazy(() => import("./pages/site/ComparePage"));
const TrackOrder = lazy(() => import("./pages/site/TrackOrder"));
const PoliciesPage = lazy(() => import("./pages/site/PoliciesPage"));
const ToolsPage = lazy(() => import("./pages/site/Tools"));

const AdminLayout = lazy(() => import("./components/admin/AdminLayout"));
const DashboardSwitch = lazy(() => import("./pages/admin/DashboardSwitch"));
const Products = lazy(() => import("./pages/admin/Products"));
const Categories = lazy(() => import("./pages/admin/Categories"));
const Orders = lazy(() => import("./pages/admin/Orders"));
const Users = lazy(() => import("./pages/admin/Users"));
const SalesTools = lazy(() => import("./pages/admin/SalesTools"));
const Settings = lazy(() => import("./pages/admin/Settings"));
const Preferences = lazy(() => import("./pages/admin/Preferences"));
const Security = lazy(() => import("./pages/admin/Security"));
const Quotes = lazy(() => import("./pages/admin/Quotes"));
const AdminBlog = lazy(() => import("./pages/admin/Blog"));
const AdminBrands = lazy(() => import("./pages/admin/Brands"));
const AdminAbout = lazy(() => import("./pages/admin/About"));
const AdminProjects = lazy(() => import("./pages/admin/Projects"));
const Accounts = lazy(() => import("./pages/admin/Accounts"));
const AdminBackup = lazy(() => import("./pages/admin/Backup"));
const CustomerBalances = lazy(() => import("./pages/admin/CustomerBalances"));
const Maintenance = lazy(() => import("./pages/admin/Maintenance"));
const MaintenanceChanges = lazy(() => import("./pages/admin/MaintenanceChanges"));

const queryClient = new QueryClient();

const App = () => {
  useEffect(() => {
    const handleBeforeInput = (event: InputEvent) => {
      if (!event.data) return;
      const normalized = normalizeLatinDigits(event.data);
      if (normalized === event.data) return;

      const target = event.target as HTMLElement | null;
      if (!target) return;

      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        event.preventDefault();
        target.setRangeText(normalized, target.selectionStart ?? 0, target.selectionEnd ?? 0, "end");
        target.dispatchEvent(new Event("input", { bubbles: true }));
        return;
      }

      if (target.isContentEditable) {
        event.preventDefault();
        document.execCommand("insertText", false, normalized);
      }
    };

    document.addEventListener("beforeinput", handleBeforeInput as EventListener);
    return () => document.removeEventListener("beforeinput", handleBeforeInput as EventListener);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <BrowserRouter>
          <AuthProvider>
            <CartProvider>
            <SelectionProvider>
              <TooltipProvider>
                <Toaster />
                <Sonner />
                <CartDrawer />
                <AppShell>
                  <ChunkErrorBoundary>
                  <Suspense fallback={null}>

                    <Routes>
                      <Route element={<SiteLayout />}>
                        <Route path="/" element={<Home />} />
                        <Route path="/products" element={<ProductsPage />} />
                        <Route path="/products/:id" element={<ProductDetail />} />
                        <Route path="/energy" element={<Energy />} />
                        <Route path="/hikvision" element={<Hikvision />} />
                        <Route path="/ruijie" element={<Ruijie />} />
                        <Route path="/onv" element={<Onv />} />
                        <Route path="/fiber-optic" element={<FiberOptic />} />
                        <Route path="/mikrotik" element={<MikroTik />} />
                        <Route path="/huawei" element={<Huawei />} />
                        <Route path="/bluestorm/cat6-sftp-outdoor" element={<BlueStormCable />} />
                        <Route path="/bluestorm/pass-through-crimper" element={<BlueStormCrimper />} />
                        <Route path="/bluestorm/professional-pass-through-crimper" element={<BlueStormCrimper professional />} />
                        <Route path="/quote" element={<QuotePage />} />
                        <Route path="/blog" element={<BlogList />} />
                        <Route path="/blog/:slug" element={<BlogPost />} />
                        <Route path="/account" element={<ProtectedRoute><AccountPage /></ProtectedRoute>} />
                        <Route path="/brands" element={<BrandsPage />} />
                        <Route path="/about" element={<AboutPage />} />
                        <Route path="/projects" element={<ProjectsPage />} />
                        <Route path="/projects/:slug" element={<ProjectDetail />} />
                        <Route path="/compare" element={<ComparePage />} />
                        <Route path="/track-order" element={<TrackOrder />} />
                        <Route path="/policies" element={<PoliciesPage />} />
                        <Route path="/tools" element={<ToolsPage />} />
                      </Route>
                      <Route path="/auth" element={<AuthPage />} />
                      <Route path="/auth/reset" element={<ResetPasswordPage />} />
                      <Route path="/.lovable/oauth/consent" element={<OAuthConsentPage />} />

                      <Route
                        path="/admin"
                        element={
                          <ProtectedRoute requireStaff>
                            <AdminLayout />
                          </ProtectedRoute>
                        }
                      >
                        <Route index element={<DashboardSwitch />} />
                        <Route path="products" element={<ProtectedRoute requirePerm="can_manage_products"><Products /></ProtectedRoute>} />
                        <Route path="categories" element={<ProtectedRoute requirePerm="can_manage_categories"><Categories /></ProtectedRoute>} />
                        <Route path="brands" element={<ProtectedRoute requirePerm="can_manage_brands"><AdminBrands /></ProtectedRoute>} />
                        <Route path="blog" element={<ProtectedRoute requirePerm="can_manage_blog"><AdminBlog /></ProtectedRoute>} />
                        <Route path="projects" element={<ProtectedRoute requirePerm="can_manage_projects"><AdminProjects /></ProtectedRoute>} />
                        <Route path="about" element={<ProtectedRoute requireAdmin><AdminAbout /></ProtectedRoute>} />
                        <Route path="orders" element={<ProtectedRoute requirePerm="can_manage_orders"><Orders /></ProtectedRoute>} />
                        <Route path="users" element={<ProtectedRoute requireAdmin><Users /></ProtectedRoute>} />
                        <Route path="quotes" element={<ProtectedRoute requirePerm="can_manage_quotes"><Quotes /></ProtectedRoute>} />
                        <Route path="customer-balances" element={<ProtectedRoute requirePerm="can_manage_customer_balances"><CustomerBalances /></ProtectedRoute>} />
                        <Route path="maintenance" element={<ProtectedRoute requirePerm="can_manage_maintenance"><Maintenance /></ProtectedRoute>} />
                        <Route path="maintenance/changes" element={<ProtectedRoute requirePerm="can_manage_maintenance"><MaintenanceChanges /></ProtectedRoute>} />
                        <Route path="security" element={<ProtectedRoute requireAdmin><Security /></ProtectedRoute>} />
                        <Route path="accounts" element={<ProtectedRoute requireAdmin><Accounts /></ProtectedRoute>} />
                        <Route path="backup" element={<ProtectedRoute requireAdmin><AdminBackup /></ProtectedRoute>} />
                        <Route path="sales-tools" element={<ProtectedRoute requireStaff><SalesTools /></ProtectedRoute>} />
                        <Route path="settings" element={<ProtectedRoute requireStaff><Settings /></ProtectedRoute>} />
                        <Route path="preferences" element={<ProtectedRoute requireStaff><Preferences /></ProtectedRoute>} />
                      </Route>
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                  </ChunkErrorBoundary>
                </AppShell>
              </TooltipProvider>
            </SelectionProvider>
            </CartProvider>
          </AuthProvider>
        </BrowserRouter>
      </LanguageProvider>
    </QueryClientProvider>
  );
};

export default App;
