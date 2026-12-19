import { lazy } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import { Empty } from '../../components/admin/ui.jsx';

// Each admin section is its own chunk, so a phone only downloads and runs the code for the page that is open
// (the charts library, for example, is only loaded on the Payments page).
const pick = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })));
const patients = () => import('./Patients.jsx');
const appointments = () => import('./Appointments.jsx');
const billing = () => import('./Billing.jsx');
const Dashboard = lazy(() => import('./Dashboard.jsx'));
const PatientsList = pick(patients, 'PatientsList');
const PatientForm = pick(patients, 'PatientForm');
const PatientProfile = pick(patients, 'PatientProfile');
const PatientHistory = pick(patients, 'PatientHistory');
const Appointments = lazy(appointments);
const CalendarView = pick(appointments, 'CalendarView');
const Treatments = lazy(() => import('./Treatments.jsx'));
const InvoicesList = pick(billing, 'InvoicesList');
const InvoiceForm = pick(billing, 'InvoiceForm');
const InvoiceView = pick(billing, 'InvoiceView');
const Outstanding = pick(billing, 'Outstanding');
const Payments = lazy(() => import('./Payments.jsx'));
const Reports = lazy(() => import('./Reports.jsx'));
const Notifications = lazy(() => import('./Notifications.jsx'));
const Enquiries = lazy(() => import('./Enquiries.jsx'));
const Settings = lazy(() => import('./Settings.jsx'));

export default function AdminApp() {
  return (
    <Routes>
        <Route element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="patients" element={<PatientsList />} />
          <Route path="patients/new" element={<PatientForm />} />
          <Route path="patients/:id" element={<PatientProfile />} />
          <Route path="patients/:id/edit" element={<PatientForm />} />
          <Route path="patient-history" element={<PatientHistory />} />
          <Route path="appointments" element={<Appointments />} />
          <Route path="calendar" element={<CalendarView />} />
          <Route path="follow-ups" element={<Appointments forcedView="followups" />} />
          <Route path="treatments" element={<Treatments />} />
          <Route path="billing" element={<InvoicesList />} />
          <Route path="billing/new" element={<InvoiceForm />} />
          <Route path="billing/:id" element={<InvoiceView />} />
          <Route path="billing/:id/edit" element={<InvoiceForm />} />
          <Route path="payments" element={<Payments />} />
          <Route path="outstanding" element={<Outstanding />} />
          <Route path="reports" element={<Reports />} />
          <Route path="enquiries" element={<Enquiries />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found" action={<Link to="/admin" className="btn-primary">Back to dashboard</Link>} />} />
        </Route>
    </Routes>
  );
}
