import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import SiteLayout from './components/site/Layout.jsx';
import Home from './pages/site/Home.jsx';
// Inner pages are split into their own chunk: the home page (the usual landing page) loads only what it needs.
const page = (name) => lazy(() => import('./pages/site/Pages.jsx').then((m) => ({ default: m[name] })));
const About = page('About');
const Appointment = page('Appointment');
const Contact = page('Contact');
const Doctor = page('Doctor');
const Gallery = page('Gallery');
const NotFound = page('NotFound');
const TestimonialsPage = page('TestimonialsPage');
const TreatmentDetail = page('TreatmentDetail');
const Treatments = page('Treatments');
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
        <Route path="admin/forgot-password" element={<ForgotPassword portal="admin" />} />
        <Route path="admin/reset-password" element={<ResetPassword portal="admin" />} />
        <Route path="staff/forgot-password" element={<ForgotPassword portal="staff" />} />
        <Route path="staff/reset-password" element={<ResetPassword portal="staff" />} />
        <Route path="admin/*" element={<AdminApp />} />
      </Routes>
    </Suspense>
  );
}
