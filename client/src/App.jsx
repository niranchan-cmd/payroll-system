import LandingPage from './pages/LandingPage';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { FeatureProvider } from './context/FeatureContext';
import AppLayout from './components/AppLayout';
import AdminRoute from './components/AdminRoute';
import FeatureGuard from './components/FeatureGuard';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ClientsPage from './pages/ClientsPage';
import ClientDetailPage from './pages/ClientDetailPage';
import CTCStructurePage from './pages/CTCStructurePage';
import CTCStructureFormPage from './pages/CTCStructureFormPage';
import EmployeesPage from './pages/EmployeesPage';
import AddEmployeePage from './pages/AddEmployeePage';
import EmployeeProfilePage from './pages/EmployeeProfilePage';
import ReviseCTCPage from './pages/ReviseCTCPage';
import PayrollPage from './pages/PayrollPage';
import RunPayrollPage from './pages/RunPayrollPage';
import PayrollRunDetailPage from './pages/PayrollRunDetailPage';
import BulkImportPage from './pages/BulkImportPage';
import ReportsPage from './pages/ReportsPage';
import AdminPage from './pages/AdminPage';
import HRCommandCenterPage from './pages/HRCommandCenterPage';
import RazorpayXOpsPage from './pages/RazorpayXOpsPage';
import EmployeeSelfServicePage from './pages/EmployeeSelfServicePage';
import GlobalEmployeesPage from './pages/GlobalEmployeesPage';
import PayrollHubPage from './pages/PayrollHubPage';
import UserSettingsPage from './pages/UserSettingsPage';
import PublicOnboardingPage from './pages/PublicOnboardingPage';

function PrivateRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return (
    <div className="loading-page">
      <div className="spinner" style={{ width: 32, height: 32 }} />
      <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading...</p>
    </div>
  );
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const { user } = useAuth();

  return (
    <FeatureProvider>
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
    </FeatureProvider>
  );
}
