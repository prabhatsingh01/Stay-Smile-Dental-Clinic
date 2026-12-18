import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import SiteLayout from './components/site/Layout.jsx';
import Home from './pages/site/Home.jsx';
import { About, Appointment, Contact, Doctor, Gallery, NotFound, TestimonialsPage, TreatmentDetail, Treatments } from './pages/site/Pages.jsx';
import { Loading } from './components/admin/ui.jsx';

// The clinic dashboard is loaded only when someone opens it, keeping the public site fast.
const Login = lazy(() => import('./pages/admin/Login.jsx'));
const AdminApp = lazy(() => import('./pages/admin/AdminApp.jsx'));
const ForgotPassword = lazy(() => import('./pages/admin/PasswordReset.jsx').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/admin/PasswordReset.jsx').then((m) => ({ default: m.ResetPassword })));

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<SiteLayout />}>
          <Route index element={<Home />} />
          <Route path="about" element={<About />} />
          <Route path="treatments" element={<Treatments />} />
          <Route path="treatments/:slug" element={<TreatmentDetail />} />
          <Route path="doctor" element={<Doctor />} />
          <Route path="gallery" element={<Gallery />} />
          <Route path="testimonials" element={<TestimonialsPage />} />
          <Route path="contact" element={<Contact />} />
          <Route path="appointment" element={<Appointment />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="admin/login" element={<Login portal="admin" />} />
        <Route path="staff/login" element={<Login portal="staff" />} />
        <Route path="admin/forgot-password" element={<ForgotPassword />} />
        <Route path="admin/reset-password" element={<ResetPassword />} />
        <Route path="admin/*" element={<AdminApp />} />
      </Routes>
    </Suspense>
  );
}
