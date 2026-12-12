import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { AuditHistoryPage } from './pages/AuditHistoryPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentViewerPage } from './pages/DocumentViewerPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyDocumentsPage } from './pages/MyDocumentsPage';
import { RegisterPage } from './pages/RegisterPage';
import { ShareDocumentPage } from './pages/ShareDocumentPage';
import { SharedWithMePage } from './pages/SharedWithMePage';
import { UploadDocumentPage } from './pages/UploadDocumentPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/documents" element={<MyDocumentsPage />} />
              <Route path="/shared" element={<SharedWithMePage />} />
              <Route path="/upload" element={<UploadDocumentPage />} />
              <Route path="/documents/:id/share" element={<ShareDocumentPage />} />
              <Route path="/documents/:id/view" element={<DocumentViewerPage />} />
              <Route path="/audit" element={<AuditHistoryPage />} />
              <Route path="/settings" element={<AccountSettingsPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
