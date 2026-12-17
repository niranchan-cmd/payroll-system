import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { FeatureProvider } from './context/FeatureContext';
import AppLayout from './components/AppLayout';
import AdminRoute from './components/AdminRoute';
import FeatureGuard from './components/FeatureGuard';

const LandingPage = lazy(() => import('./pages/LandingPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ClientsPage = lazy(() => import('./pages/ClientsPage'));
const ClientDetailPage = lazy(() => import('./pages/ClientDetailPage'));
const CTCStructurePage = lazy(() => import('./pages/CTCStructurePage'));
const CTCStructureFormPage = lazy(() => import('./pages/CTCStructureFormPage'));
const EmployeesPage = lazy(() => import('./pages/EmployeesPage'));
const AddEmployeePage = lazy(() => import('./pages/AddEmployeePage'));
const EmployeeProfilePage = lazy(() => import('./pages/EmployeeProfilePage'));
const ReviseCTCPage = lazy(() => import('./pages/ReviseCTCPage'));
const PayrollPage = lazy(() => import('./pages/PayrollPage'));
const RunPayrollPage = lazy(() => import('./pages/RunPayrollPage'));
const PayrollRunDetailPage = lazy(() => import('./pages/PayrollRunDetailPage'));
const BulkImportPage = lazy(() => import('./pages/BulkImportPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const HRCommandCenterPage = lazy(() => import('./pages/HRCommandCenterPage'));
const RazorpayXOpsPage = lazy(() => import('./pages/RazorpayXOpsPage'));
const EmployeeSelfServicePage = lazy(() => import('./pages/EmployeeSelfServicePage'));
const GlobalEmployeesPage = lazy(() => import('./pages/GlobalEmployeesPage'));
const PayrollHubPage = lazy(() => import('./pages/PayrollHubPage'));
const UserSettingsPage = lazy(() => import('./pages/UserSettingsPage'));
const PublicOnboardingPage = lazy(() => import('./pages/PublicOnboardingPage'));

function PageLoader() {
  return (
    <div className="loading-page">
      <div className="spinner" style={{ width: 32, height: 32 }} />
      <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading...</p>
    </div>
  );
}

function PrivateRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const { user } = useAuth();

  return (
    <FeatureProvider>
      <Suspense fallback={<PageLoader />}>
        <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/onboard/:token" element={<PublicOnboardingPage />} />
        <Route
          path="/login"
          element={user ? <Navigate to={user.role === 'EMPLOYEE' ? '/ess' : '/dashboard'} replace /> : <LoginPage />}
        />
        <Route
          element={
            <PrivateRoute>
              <AppLayout />
            </PrivateRoute>
          }
        >
          <Route
            path="ess"
            element={
              <FeatureGuard feature="ess_portal">
                <EmployeeSelfServicePage />
              </FeatureGuard>
            }
          />
          <Route path="dashboard" element={user?.role === 'EMPLOYEE' ? <Navigate to="/ess" replace /> : <DashboardPage />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="employees" element={<GlobalEmployeesPage />} />
          <Route path="payroll" element={<PayrollHubPage />} />
          <Route
            path="reports"
            element={
              <FeatureGuard feature="compliance_reports">
                <ReportsPage />
              </FeatureGuard>
            }
          />
          <Route path="settings" element={<UserSettingsPage />} />
          <Route
            path="admin"
            element={
              <AdminRoute>
                <AdminPage />
              </AdminRoute>
            }
          />
          <Route path="clients/:id" element={<ClientDetailPage />} />
          <Route path="clients/:id/structure" element={<CTCStructurePage />} />
          <Route path="clients/:id/structure/new" element={<CTCStructureFormPage />} />
          <Route path="clients/:id/employees" element={<EmployeesPage />} />
          <Route path="clients/:id/employees/new" element={<AddEmployeePage />} />
          <Route
            path="clients/:id/hr"
            element={
              <FeatureGuard feature={['hr_operations', 'onboarding_kyc']}>
                <HRCommandCenterPage />
              </FeatureGuard>
            }
          />
          <Route
            path="clients/:id/operations"
            element={
              <FeatureGuard feature="tax_claims_bank">
                <RazorpayXOpsPage />
              </FeatureGuard>
            }
          />
          <Route
            path="clients/:id/employees/import"
            element={
              <FeatureGuard feature="bulk_import">
                <BulkImportPage />
              </FeatureGuard>
            }
          />
          <Route path="clients/:id/payroll" element={<PayrollPage />} />
          <Route path="clients/:id/payroll/run" element={<RunPayrollPage />} />
          <Route path="clients/:id/payroll/:runId" element={<PayrollRunDetailPage />} />
          <Route path="employees/:id" element={<EmployeeProfilePage />} />
          <Route path="employees/:id/revise" element={<ReviseCTCPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </FeatureProvider>
  );
}
